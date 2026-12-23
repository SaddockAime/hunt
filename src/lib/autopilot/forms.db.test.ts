import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../../prisma/seed/built-ins";
import { seedDemo } from "../../../prisma/seed/demo";

import { loadApplyQueue } from "@/lib/apply-queue";
import { saveSettings } from "@/lib/settings-data";

import type { PageSnapshot } from "./form/snapshot";
import { allowAutopilot, queueEligible } from "./queue";
import { sendDue } from "./send";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/time-zone", () => ({ userTimeZone: async () => "Europe/Amsterdam", lastKnownTimeZone: async () => "Europe/Amsterdam" }));
vi.mock("@/lib/google/account", () => ({ googleConnection: async () => ({ status: "not-configured" }) }));
vi.mock("@/lib/mail/route", () => ({ sendingRoute: async () => null }));
vi.mock("@/lib/notifications/notify", () => ({ emit: vi.fn(async () => 1) }));
vi.mock("@/lib/pdf/render", () => ({ renderPdf: vi.fn(async () => new Uint8Array([37, 80, 68, 70])) }));
const robotsAllowed = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/startups/robots", () => ({ robotsAllowed }));
const desktop = vi.hoisted(() => ({ openForm: vi.fn(), fillForm: vi.fn(), submitForm: vi.fn(), closeForm: vi.fn(async () => undefined), showForm: vi.fn() }));
vi.mock("./form/desktop", () => ({ formsAvailable: () => true, ...desktop }));

const prisma = () => db.client!;
const now = new Date(2026, 8, 27, 12);
const later = new Date(now.getTime() + 11 * 60_000);
const POSTING = "https://jobs.lever.co/ledgerly/0f8fad5b-d9cb-469f-a165-70867728950e";
const FORM = `${POSTING}/apply`;
let id = "";

const form = (values: Record<string, string> = {}, changes: Partial<PageSnapshot> = {}): PageSnapshot => ({
  url: FORM,
  status: 200,
  text: "Apply for this job",
  controls: [
    { ref: "1", kind: "text", name: "name", id: "", autocomplete: "", label: "Full name", required: true, options: [], value: values["1"] ?? "", visible: true },
    { ref: "2", kind: "email", name: "email", id: "", autocomplete: "", label: "Email", required: true, options: [], value: values["2"] ?? "", visible: true },
    { ref: "3", kind: "file", name: "resume", id: "", autocomplete: "", label: "Resume/CV", required: true, options: [], value: values["3"] ?? "", visible: false },
  ],
  captcha: false,
  password: false,
  framedForm: false,
  submit: true,
  ...changes,
});
const filled = () => form({ "1": "Jane Doe", "2": "jane.doe@example.com", "3": "Jane Doe – Ledgerly – Resume.pdf" });

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await seedDemo(prisma(), { now });
  id = (await loadApplyQueue(now)).ready[0].id;
  await prisma().application.update({ where: { id }, data: { applyWay: "SITE", applyUrl: POSTING } });
  await saveSettings({ autopilotOn: true, autopilotSites: true, autopilotSince: now.toISOString(), autopilotAcceptedAt: now.toISOString() });
  for (const mock of Object.values(desktop)) mock.mockClear();
  desktop.openForm.mockResolvedValue(form());
  desktop.fillForm.mockResolvedValue(filled());
  desktop.submitForm.mockResolvedValue(form({}, { url: `${POSTING}/thanks`, text: "Application submitted!" }));
  robotsAllowed.mockResolvedValue(true);
  await allowAutopilot(id);
  await queueEligible(now);
});
afterAll(() => prisma().$disconnect());

const row = () => prisma().autopilotSend.findUniqueOrThrow({ where: { applicationId: id } });

describe("autopilot on a job site's form (hunt)", () => {
  it("fills in the form from the profile, attaches the resume, submits it, and records it as sent on their site", async () => {
    expect(await sendDue(later)).toBe(1);
    expect(desktop.openForm).toHaveBeenCalledWith(expect.any(String), FORM);
    const [, fills, files] = desktop.fillForm.mock.calls[0];
    expect(fills.map((fill: { ref: string }) => fill.ref)).toEqual(["1", "2", "3"]);
    expect(files.resume).toEqual({ name: "Jane Doe – Ledgerly – Resume.pdf", data: "JVBERg==" });
    expect(desktop.submitForm).toHaveBeenCalledTimes(1);
    expect(await row()).toMatchObject({ status: "SENT", report: { site: "Lever", filled: ["Full name", "Email", "Resume/CV"], kept: false } });
    const application = await prisma().application.findUniqueOrThrow({ where: { id }, include: { record: true } });
    expect(application).toMatchObject({ status: "SENT", sentVia: "PORTAL" });
    expect(application.record.find((event) => event.kind === "SENT_CONFIRMED")?.detail).toEqual({ via: "PORTAL", by: "autopilot" });
  });

  it("leaves a form with a robot check filled in, never submitted", async () => {
    desktop.openForm.mockResolvedValue(form({}, { captcha: true }));
    await sendDue(later);
    expect(desktop.fillForm).toHaveBeenCalled();
    expect(desktop.submitForm).not.toHaveBeenCalled();
    expect(await row()).toMatchObject({ status: "NEEDS_YOU", reason: expect.stringMatching(/not a robot/), report: { kept: true } });
  });

  it("leaves a form with a question it can't answer, or a box that didn't take what it typed, to the user", async () => {
    desktop.openForm.mockResolvedValue(
      form({}, { controls: [...form().controls, { ref: "4", kind: "textarea", name: "q", id: "", autocomplete: "", label: "Why us?", required: true, options: [], value: "", visible: true }] }),
    );
    desktop.fillForm.mockResolvedValue(form({ "1": "Jane Doe", "2": "", "3": "Resume.pdf" }));
    await sendDue(later);
    expect(desktop.submitForm).not.toHaveBeenCalled();
    expect(await row()).toMatchObject({ status: "NEEDS_YOU", reason: "2 questions need you: Why us?; Email. The rest is filled in.", report: { missing: ["Why us?", "Email"], kept: true } });
  });

  it("stops before opening a page the site asks programs not to use, or one that wants a sign-in", async () => {
    robotsAllowed.mockResolvedValueOnce(false);
    await sendDue(later);
    expect(desktop.openForm).not.toHaveBeenCalled();
    expect(await row()).toMatchObject({ status: "NEEDS_YOU", reason: expect.stringMatching(/asks programs not to use/) });

    await prisma().autopilotSend.update({ where: { applicationId: id }, data: { status: "QUEUED" } });
    desktop.openForm.mockResolvedValue(form({}, { password: true }));
    await sendDue(later);
    expect(desktop.fillForm).not.toHaveBeenCalled();
    expect(desktop.closeForm).toHaveBeenCalled();
    expect(await row()).toMatchObject({ status: "NEEDS_YOU", reason: expect.stringMatching(/sign in/) });
  });

  it("says it may have gone when Submit led nowhere it knows, and never submits again", async () => {
    desktop.submitForm.mockResolvedValue(filled());
    await sendDue(later);
    expect(await row()).toMatchObject({ status: "NEEDS_YOU", report: { maybeSent: true, kept: true } });
    expect((await prisma().application.findUniqueOrThrow({ where: { id } })).status).toBe("DRAFT");
  });
});
