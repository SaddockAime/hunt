import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import { removeAccount } from "@/lib/auth/remove-account";
import { runAs, runAsEveryone } from "@/lib/current-user";
import { buildExport } from "@/lib/data-export";
import { importExport, parseExport } from "@/lib/data-import";
import { cancelJob } from "@/lib/jobs/runner";
import { createTestClient, resetDatabase } from "@/test/db";

import { deleteEverything } from "../app/(app)/settings/actions";
import { GET as getJobState } from "../app/api/jobs/[id]/route";
import { GET as getJobEvents } from "../app/api/jobs/[id]/events/route";

// One person can't read, change, delete or point at another's rows.

// Without the default user the other tests run as, so a request is whoever its session says.
vi.hoisted(() => {
  (globalThis as { scope?: unknown }).scope = undefined;
});

const state = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined, signedIn: null as string | null, dataDir: "" }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  state.client = createTestClient();
  return { prisma: state.client };
});
vi.mock("@/lib/auth/session", async () => {
  const { redirect } = await import("next/navigation");
  const session = () =>
    state.signedIn && { userId: state.signedIn, email: `${state.signedIn}@example.org`, admin: false, persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) };
  // As the app's own: with no one signed in, a request goes to sign in.
  return { getSession: async () => session(), requestUserId: async () => state.signedIn ?? redirect("/login") };
});
vi.mock("@/lib/env", () => ({ env: { get DOSSIER_DATA_DIR() { return state.dataDir; }, DOSSIER_SECRET: "s".repeat(32) } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const db = createTestClient();
const as = <T>(userId: string, work: () => Promise<T>) => runAs(userId, work);

type Row = Record<string, unknown>;
type Delegate = {
  findMany: (args?: { where?: Row }) => Promise<Row[]>;
  count: () => Promise<number>;
  create: (args: { data: Row }) => Promise<Row>;
  updateMany: (args: { where?: Row; data: Row }) => Promise<{ count: number }>;
  deleteMany: (args?: { where?: Row }) => Promise<{ count: number }>;
};
const table = (model: string) => (db as unknown as Record<string, Delegate>)[model[0].toLowerCase() + model.slice(1)];

/** The models that are the whole copy's, not a person's. */
const SHARED: string[] = ["User", "Invite", "PasswordReset", "InstallSetting", "LoginThrottle"];

const query = { keywords: "designer", place: "", country: "de", radiusKm: 25, remoteOnly: false, postedWithin: "any" };

/**
 * One row of every model a person has, and a change to try on it, in the order
 * they can be made. Both people's rows share every name and key they can.
 */
function rowsFor(user: string): [model: string, data: Row, change: Row | null][] {
  const id = (name: string) => `${user}-${name}`;
  const profileId = id("profile");
  const applicationId = id("application");
  return [
    ["Profile", { id: profileId, name: id("profile-name") }, { name: "Taken" }],
    ["ProfileField", { key: "name", value: id("name") }, { value: "Taken" }],
    ["Language", { id: id("language"), name: "French", level: "NATIVE" }, { name: "Taken" }],
    ["Answer", { id: id("answer"), question: "Notice period", answer: id("answer-text") }, { answer: "Taken" }],
    ["Setting", { key: "paper", value: "A4" }, { value: "LETTER" }],
    ["Theme", { id: id("theme"), name: id("theme-name"), headFont: "GEIST", bodyFont: "GEIST", accent: "#224466" }, { name: "Taken" }],
    ["Skill", { id: id("skill"), profileId, name: "Go" }, { name: "Taken" }],
    ["Experience", { id: id("experience"), profileId, role: "Driver" }, { role: "Taken" }],
    ["ExperienceSkill", { experienceId: id("experience"), skillId: id("skill") }, null],
    ["Project", { id: id("project"), profileId, name: "Site" }, { name: "Taken" }],
    ["ProjectSkill", { projectId: id("project"), skillId: id("skill") }, null],
    ["Education", { id: id("education"), profileId }, { school: "Taken" }],
    ["Certification", { id: id("certification"), profileId }, { name: "Taken" }],
    ["Publication", { id: id("publication"), profileId }, { citation: "Taken" }],
    ["Reference", { id: id("reference"), profileId }, { name: "Taken" }],
    ["CustomSection", { id: id("section"), profileId, title: "Awards" }, { title: "Taken" }],
    ["CustomItem", { id: id("item"), sectionId: id("section"), title: "Prize" }, { title: "Taken" }],
    ["Application", { id: applicationId, profileId, company: "Acme", role: "Driver" }, { company: "Taken" }],
    ["Fact", { id: id("fact"), applicationId, text: "Has a licence" }, { text: "Taken" }],
    ["ApplicationEvent", { id: id("record"), applicationId, kind: "APPROVED" }, { kind: "TAKEN" }],
    ["StatusEvent", { id: id("status"), applicationId, from: "DRAFT", to: "SENT" }, { to: "REJECTED" }],
    ["Document", { id: id("document"), applicationId, kind: "RESUME", units: [] }, { writtenWith: "Taken" }],
    ["DocumentVersion", { id: id("version"), documentId: id("document"), units: [], cause: "WRITTEN" }, { detail: "Taken" }],
    ["ChatMessage", { id: id("message"), applicationId, role: "AI", text: "Hi" }, { text: "Taken" }],
    ["Offer", { id: id("offer"), applicationId, salary: "1" }, { salary: "Taken" }],
    ["Interview", { id: id("interview"), applicationId, round: 1 }, { place: "Taken" }],
    ["KnownGap", { id: id("gap"), applicationId, requirement: "Go" }, { requirement: "Taken" }],
    ["Note", { id: id("note"), applicationId, body: "Called" }, { body: "Taken" }],
    ["Posting", { id: id("posting"), source: "JSEARCH", externalId: "job-1", title: "Designer" }, { title: "Taken" }],
    ["PostingSearch", { id: id("search"), query: {} }, { found: 9 }],
    ["PostingFind", { id: id("find"), postingId: id("posting"), searchId: id("search"), portal: "JSEARCH" }, { portal: "ADZUNA" }],
    ["AgentSearch", { id: id("agent-search"), name: "Designers", query, profileId }, { name: "Taken" }],
    ["AgentCandidate", { id: id("candidate"), source: "JSEARCH", externalId: "job-1", dedupeKey: "designer" }, { title: "Taken" }],
    ["AgentCandidateSearch", { id: id("candidate-search"), candidateId: id("candidate"), searchId: id("agent-search"), searchName: "Designers" }, { searchName: "Taken" }],
    ["PostingScore", { source: "JSEARCH", externalId: "job-1", profileId, score: 80, reasons: [], redFlags: [], scoredWith: "score-posting@1" }, { score: 1 }],
    ["BlockedCompany", { companyKey: "shady", name: "Shady" }, { name: "Taken" }],
    ["EmployerCheck", { companyKey: "acme", findings: {}, checkedWith: "hunt-employer@1" }, { checkedWith: "Taken" }],
    ["Job", { id: id("job"), type: "refine", input: {}, status: "DONE", result: { said: id("result") } }, { error: "Taken" }],
  ];
}

const MODELS = rowsFor("ann").map(([model]) => model);
const rowOf = (user: string, model: string) => rowsFor(user).find(([name]) => name === model)!;

/** What picks out the row: its id, or the fields of its key. */
function identity(row: Row): Row {
  if (row.id) return { id: row.id };
  const keys = ["userId", "key", "experienceId", "projectId", "skillId", "source", "externalId", "profileId", "companyKey"];
  return Object.fromEntries(Object.entries(row).filter(([key]) => keys.includes(key)));
}

/** A person's rows of every model, as they see them. The built-in themes aren't anyone's. */
const everything = (user: string) =>
  as(user, async () => {
    const found: Record<string, Row[]> = {};
    for (const model of MODELS) found[model] = await table(model).findMany(model === "Theme" ? { where: { builtIn: false } } : undefined);
    return found;
  });
const counts = async (user: string) => Object.fromEntries(Object.entries(await everything(user)).map(([model, rows]) => [model, rows.length]));
const each = (count: number) => Object.fromEntries(MODELS.map((model) => [model, count]));

beforeEach(async () => {
  state.signedIn = null;
  state.dataDir = await mkdtemp(path.join(tmpdir(), "hunt-scope-"));
  await runAsEveryone(() => resetDatabase(db));
  for (const user of ["ann", "ben"]) {
    await db.user.create({ data: { id: user, email: `${user}@example.org`, passwordHash: "x" } });
    await as(user, async () => {
      for (const [model, data] of rowsFor(user)) await table(model).create({ data });
    });
  }
});

afterAll(async () => {
  await rm(state.dataDir, { recursive: true, force: true });
  await db.$disconnect();
});

describe("every model a person has", () => {
  it("is covered here", () => {
    expect([...MODELS].sort()).toEqual(Object.values(Prisma.ModelName).filter((model) => !SHARED.includes(model)).sort());
  });

  it.each(MODELS)("%s: each person finds only their own", async (model) => {
    for (const [user, other] of [["ann", "ben"], ["ben", "ann"]]) {
      const rows = (await everything(user))[model];
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(rows)).not.toContain(`"${other}`);
    }
    const annRow = (await everything("ann"))[model][0];
    await as("ben", async () => expect(await table(model).findMany({ where: identity(annRow) })).toEqual([]));
  });

  it.each(MODELS)("%s: another person's can't be changed or deleted", async (model) => {
    const before = (await everything("ann"))[model];
    const where = identity(before[0]);
    const change = rowOf("ann", model)[2];
    await as("ben", async () => {
      if (change) expect((await table(model).updateMany({ where, data: change })).count).toBe(0);
      expect((await table(model).deleteMany({ where })).count).toBe(0);
      // Without saying which, only their own goes.
      expect((await table(model).deleteMany(model === "Theme" ? { where: { builtIn: false } } : undefined)).count).toBe(1);
    });
    expect((await everything("ann"))[model]).toEqual(before);
  });

  const ann = (name: string) => `ann-${name}`;
  it.each([
    ["profileId", "Experience", { profileId: ann("profile") }],
    ["profileId of an application", "Application", { profileId: ann("profile") }],
    ["applicationId", "Note", { applicationId: ann("application"), body: "x" }],
    ["documentId", "DocumentVersion", { documentId: ann("document"), units: [], cause: "WRITTEN" }],
    ["sectionId", "CustomItem", { sectionId: ann("section") }],
    ["experienceId", "ExperienceSkill", { experienceId: ann("experience"), skillId: "ben-skill" }],
    ["projectId", "ProjectSkill", { projectId: ann("project"), skillId: "ben-skill" }],
    ["skillId", "ExperienceSkill", { experienceId: "ben-experience", skillId: ann("skill") }],
    ["postingId", "PostingFind", { postingId: ann("posting"), searchId: "ben-search", portal: "ADZUNA" }],
    ["searchId", "PostingFind", { postingId: "ben-posting", searchId: ann("search"), portal: "ADZUNA" }],
    ["mergedIntoId", "Posting", { source: "ADZUNA", externalId: "x", mergedIntoId: ann("posting") }],
    ["agentSearchId", "PostingSearch", { query: {}, agentSearchId: ann("agent-search") }],
    ["candidateId", "AgentCandidateSearch", { candidateId: ann("candidate"), searchName: "x" }],
    ["themeId", "Document", { applicationId: "ben-application", kind: "COVER_LETTER", units: [], themeId: ann("theme") }],
  ])("can't be pointed at by %s", async (_, model, data) => {
    await as("ben", async () => {
      await expect(table(model).create({ data })).rejects.toThrow("isn't yours");
    });
  });

  it("gives a row made inside another's create to the same person", async () => {
    await as("ann", async () => {
      const made = await db.application.create({ data: { facts: { create: [{ text: "New" }] } }, include: { facts: true } });
      expect(made.facts).toMatchObject([{ userId: "ann" }]);
    });
  });

  it("can't be reached with no one signed in", async () => {
    await expect(db.application.findMany()).rejects.toThrow("NEXT_REDIRECT");
  });
});

describe("export and import", () => {
  const exported = (user: string) => as(user, async () => JSON.stringify(await buildExport(db)));
  const imported = (user: string, json: string) =>
    as(user, async () => {
      const parsed = parseExport(json);
      if (!parsed.ok) throw new Error(parsed.error);
      await importExport(db, parsed.data);
    });

  it("exports only the person's own rows", async () => {
    const file = await exported("ben");
    expect(file).toContain("ben-name");
    expect(file).not.toContain("ann-");
  });

  it("imports another person's file as the importer's own, leaving theirs alone", async () => {
    const before = await everything("ann");
    await imported("ben", await exported("ann"));
    expect(await everything("ann")).toEqual(before);
    const bens = await everything("ben");
    expect(bens.ProfileField).toMatchObject([{ userId: "ben", value: "ann-name" }]);
    expect(bens.Application).toHaveLength(1);
    expect(bens.Application[0].id).not.toBe("ann-application");
  });

  it("drops what a doctored file points at in another person's rows", async () => {
    const before = await everything("ann");
    const file = JSON.parse(await exported("ben"));
    file.applications[0].profileId = "ann-profile";
    file.applications[0].documents[0].themeId = "ann-theme";
    file.postings[0].applicationId = "ann-application";
    file.postings[0].mergedIntoId = "ann-posting";
    file.postingFinds.push({ ...file.postingFinds[0], id: "extra", postingId: "ann-posting" });
    file.agentCandidates[0].applicationId = "ann-application";
    file.agentSearches[0].profileId = "ann-profile";
    await imported("ben", JSON.stringify(file));

    expect(await everything("ann")).toEqual(before);
    expect(JSON.stringify(await everything("ben"))).not.toContain("ann-");
  });

  it("refuses a file that links another person's skill, and changes nothing", async () => {
    const [annBefore, benBefore] = [await everything("ann"), await everything("ben")];
    const file = JSON.parse(await exported("ben"));
    file.profile.experience[0].skillIds = ["ann-skill"];
    await expect(imported("ben", JSON.stringify(file))).rejects.toThrow();
    expect(await everything("ann")).toEqual(annBefore);
    expect(await everything("ben")).toEqual(benBefore);
  });
});

describe("deleting", () => {
  it("everything leaves the other person's rows", async () => {
    const before = await everything("ann");
    state.signedIn = "ben";
    await expect(deleteEverything({ confirm: "DELETE" })).rejects.toThrow("NEXT_REDIRECT");
    expect(await everything("ann")).toEqual(before);
    // A new, empty profile is all that's left.
    expect(await counts("ben")).toEqual({ ...each(0), Profile: 1 });
  });

  it("an account takes its rows along, and no one else's", async () => {
    const before = await everything("ann");
    await removeAccount("ben");
    expect(await everything("ann")).toEqual(before);
    for (const model of MODELS) {
      const left = await runAsEveryone(async () => table(model).findMany());
      expect(JSON.stringify(left), model).not.toContain('"ben');
    }
  });
});

describe("another person's job", () => {
  const context = (id: string) => ({ params: Promise.resolve({ id }) });
  const request = (url: string) => new NextRequest(`http://localhost:3000${url}`);
  const events = () => getJobEvents(request("/api/jobs/ann-job/events"), context("ann-job"));

  it("streams its events to its owner only", async () => {
    state.signedIn = "ann";
    const own = await events();
    expect(own.status).toBe(200);
    expect(await own.text()).toContain("ann-result");

    state.signedIn = "ben";
    const theirs = await events();
    expect(theirs.status).toBe(404);
    expect(await theirs.text()).not.toContain("ann-result");
    expect((await getJobState(request("/api/jobs/ann-job"), context("ann-job"))).status).toBe(404);

    state.signedIn = null;
    expect((await events()).status).toBe(401);
  });

  it("can't be cancelled", async () => {
    await as("ann", () => db.job.update({ where: { id: "ann-job" }, data: { status: "QUEUED" } }));
    await as("ben", () => cancelJob("ann-job"));
    await as("ann", async () => expect(await db.job.findUniqueOrThrow({ where: { id: "ann-job" } })).toMatchObject({ status: "QUEUED", error: null }));
  });
});

describe("saves that arrive together (hunt)", () => {
  it("makes the row once, and every save succeeds", async () => {
    await as("ben", () =>
      Promise.all(
        Array.from({ length: 12 }, (_, at) =>
          db.setting.upsert({ where: { userId_key: { userId: "ben", key: "theme" } }, create: { key: "theme", value: String(at) }, update: { value: String(at) } }),
        ),
      ),
    );
    await as("ben", async () => expect(await db.setting.count({ where: { key: "theme" } })).toBe(1));
  });

  it("still refuses to save over another's row", async () => {
    await expect(as("ben", () => db.fact.upsert({ where: { id: "ann-fact" }, create: { id: "ann-fact", text: "Taken" }, update: { text: "Taken" } }))).rejects.toThrow("That Fact isn't yours.");
    await as("ann", async () => expect(await db.fact.findUniqueOrThrow({ where: { id: "ann-fact" } })).toMatchObject({ text: "Has a licence" }));
  });
});

