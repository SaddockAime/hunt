import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../../prisma/seed/built-ins";
import { seedDemo } from "../../../prisma/seed/demo";

import { GoogleError } from "@/lib/google/errors";
import { saveSettings } from "@/lib/settings-data";

import { loadAutopilotStates, loadAutopilotToday } from "./data";
import { allowAutopilot, queueEligible, recoverInterruptedSends, retrySend, stopAllQueued, stopSend, takeOverFromAutopilot } from "./queue";
import { sendDue } from "./send";
import { loadApplyQueue } from "@/lib/apply-queue";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/time-zone", () => ({ userTimeZone: async () => "Europe/Amsterdam", lastKnownTimeZone: async () => "Europe/Amsterdam" }));
vi.mock("@/lib/google/account", () => ({ googleConnection: async () => ({ status: "not-configured" }) }));
vi.mock("@/lib/mail/route", () => ({ sendingRoute: async () => ({ kind: "imap", address: "jane@example.com" }) }));
const sendApplicationEmail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/google/send", () => ({ PRINTED: [], sendApplicationEmail }));
const emit = vi.hoisted(() => vi.fn(async () => 1));
vi.mock("@/lib/notifications/notify", () => ({ emit }));
vi.mock("./form/desktop", () => ({ formsAvailable: () => false, openForm: vi.fn(), fillForm: vi.fn(), submitForm: vi.fn(), closeForm: vi.fn(), showForm: vi.fn() }));

const prisma = () => db.client!;
const now = new Date(2026, 8, 27, 12);
const minutes = (count: number) => new Date(now.getTime() + count * 60_000);
let id = "";

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await seedDemo(prisma(), { now });
  id = (await loadApplyQueue(now)).ready[0].id;
  // Ledgerly asks for an email, which is written.
  await prisma().application.update({ where: { id }, data: { applyWay: "EMAIL", applyEmail: "hr@ledgerly.example" } });
  await prisma().document.create({
    data: { applicationId: id, kind: "EMAIL", units: [{ id: "to", label: "Recipient", text: "hr@ledgerly.example" }, { id: "subject", label: "Subject", text: "Designer" }, { id: "body", label: "Message", text: "Hello." }] },
  });
  await saveSettings({ autopilotOn: true, autopilotSince: minutes(-60).toISOString(), autopilotAcceptedAt: minutes(-60).toISOString(), autopilotUndoMinutes: 10 });
  sendApplicationEmail.mockReset().mockResolvedValue({ threadId: "t", eventId: null, attachments: ["Jane Doe – Ledgerly – Resume.pdf"] });
  emit.mockClear();
});
afterAll(() => prisma().$disconnect());

const row = () => prisma().autopilotSend.findUnique({ where: { applicationId: id } });

describe("autopilot's queue (hunt)", () => {
  it("queues nothing while it's off, or for a draft the user hasn't let it send", async () => {
    expect(await queueEligible(now)).toBe(0);
    expect((await loadAutopilotStates(await loadApplyQueue(now), now)).states[id]).toMatchObject({ state: "skipped", ask: true });
    await saveSettings({ autopilotOn: false });
    await allowAutopilot(id);
    expect(await queueEligible(now)).toBe(0);
    expect(await row()).toBeNull();
  });

  it("counts an approval only from when it was turned on", async () => {
    await prisma().applicationEvent.create({ data: { applicationId: id, kind: "APPROVED", at: minutes(-120) } });
    expect(await queueEligible(now)).toBe(0);
    await prisma().applicationEvent.create({ data: { applicationId: id, kind: "APPROVED", at: minutes(-1) } });
    expect(await queueEligible(now)).toBe(1);
  });

  it("queues what the user let it send, after the wait, once, within the day's cap", async () => {
    await allowAutopilot(id);
    expect(await queueEligible(now)).toBe(1);
    expect(await row()).toMatchObject({ status: "QUEUED", way: "EMAIL", sendAt: minutes(10) });
    expect(await queueEligible(now)).toBe(0);
    expect((await loadAutopilotStates(await loadApplyQueue(now), now)).states[id]).toEqual({ state: "queued", sendAt: minutes(10).toISOString() });

    // A day's cap that's used up holds the next one back.
    await prisma().autopilotSend.delete({ where: { applicationId: id } });
    await saveSettings({ autopilotDailyCap: 1 });
    const other = await prisma().application.create({ data: { company: "Other", role: "Designer" } });
    await prisma().autopilotSend.create({ data: { applicationId: other.id, way: "EMAIL", status: "SENT", sendAt: now, createdAt: now } });
    expect(await queueEligible(now)).toBe(0);
  });

  it("sends when the wait is over, by email, as autopilot, and says so", async () => {
    await allowAutopilot(id);
    await queueEligible(now);
    expect(await sendDue(minutes(5))).toBe(0);
    expect(sendApplicationEmail).not.toHaveBeenCalled();
    expect(await sendDue(minutes(11))).toBe(1);
    expect(sendApplicationEmail).toHaveBeenCalledWith(id, { by: "autopilot" });
    expect(await row()).toMatchObject({ status: "SENT", reason: "", report: { attachments: ["Jane Doe – Ledgerly – Resume.pdf"] } });
    expect(emit).toHaveBeenCalledWith("autopilot.sent", expect.objectContaining({ applicationId: id, company: "Ledgerly", via: "email" }));
  });

  it("sends each once, even when two checks run at the same time", async () => {
    await allowAutopilot(id);
    await queueEligible(now);
    await Promise.all([sendDue(minutes(11)), sendDue(minutes(11))]);
    expect(sendApplicationEmail).toHaveBeenCalledTimes(1);
  });

  it("doesn't send what the user stopped, or what they sent themselves, and turning it off stops the rest", async () => {
    await allowAutopilot(id);
    await queueEligible(now);
    expect(await stopSend(id)).toBe("stopped");
    expect(await sendDue(minutes(11))).toBe(0);
    expect(await row()).toMatchObject({ status: "STOPPED", reason: "You stopped it." });

    await prisma().autopilotSend.update({ where: { applicationId: id }, data: { status: "QUEUED" } });
    await takeOverFromAutopilot(id);
    expect(await row()).toMatchObject({ status: "STOPPED", reason: "You took it over yourself." });

    await prisma().autopilotSend.update({ where: { applicationId: id }, data: { status: "QUEUED" } });
    expect(await stopAllQueued()).toBe(1);
    expect(sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("won't let the user send it while autopilot is sending it", async () => {
    await prisma().autopilotSend.create({ data: { applicationId: id, way: "EMAIL", status: "SENDING", sendAt: now } });
    await expect(takeOverFromAutopilot(id)).rejects.toThrow("Autopilot is sending this one right now");
    expect(await stopSend(id)).toBe("sending");
  });

  it("checks again before sending: what can't go any more waits for the user", async () => {
    await allowAutopilot(id);
    await queueEligible(now);
    await prisma().application.update({ where: { id }, data: { postingText: "Pay a registration fee of $50 by Western Union to secure your interview." } });
    await sendDue(minutes(11));
    expect(sendApplicationEmail).not.toHaveBeenCalled();
    expect(await row()).toMatchObject({ status: "NEEDS_YOU" });
    expect(emit).toHaveBeenCalledWith("autopilot.needs-you", expect.objectContaining({ applicationId: id }));
  });

  it("says what Gmail or the mailbox said when sending fails, and never tries again after it may have gone", async () => {
    await allowAutopilot(id);
    await queueEligible(now);
    sendApplicationEmail.mockRejectedValueOnce(new GoogleError("unavailable", "Your mailbox didn't accept the password."));
    await sendDue(minutes(11));
    expect(await row()).toMatchObject({ status: "NEEDS_YOU", reason: "Your mailbox didn't accept the password.", report: { maybeSent: false } });

    // After the user fixed it, it may try again: queued afresh at the next check.
    await retrySend(id);
    expect(await row()).toBeNull();
    expect(await queueEligible(now)).toBe(1);

    sendApplicationEmail.mockRejectedValueOnce(new Error("socket hang up"));
    await sendDue(minutes(11));
    expect(await row()).toMatchObject({ status: "NEEDS_YOU", report: { maybeSent: true } });
    await expect(retrySend(id)).rejects.toThrow("It may have gone out already");
  });

  it("after a restart, a send that was going out waits for the user, and the dashboard says so", async () => {
    await prisma().autopilotSend.create({ data: { applicationId: id, way: "EMAIL", status: "SENDING", sendAt: now } });
    expect(await recoverInterruptedSends()).toBe(1);
    expect(await row()).toMatchObject({ status: "NEEDS_YOU", report: { maybeSent: true } });
    const today = await loadAutopilotToday(now);
    expect(today?.needsYou.map((entry) => entry.company)).toEqual(["Ledgerly"]);
  });
});
