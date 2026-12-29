import type { PrismaClient } from "@/generated/prisma/client";
import { currentScope, EVERYONE } from "@/lib/current-user";

// Every query is held to the current user here, so no screen or action can
// forget to: reads and changes only find their rows, new rows are theirs, and
// nothing can point at someone else's.

/** The models with a userId of their own. */
const OWN = ["Profile", "ProfileField", "Language", "Fact", "Answer", "Setting", "Application", "Posting", "PostingSearch", "BlockedCompany", "Job", "AgentSearch", "AgentCandidate", "EmployerCheck"];

/** The models owned through another row, by the relations that lead to it. */
const THROUGH: Record<string, readonly string[]> = {
  Skill: ["profile"],
  Experience: ["profile"],
  Project: ["profile"],
  Education: ["profile"],
  Certification: ["profile"],
  Publication: ["profile"],
  Reference: ["profile"],
  CustomSection: ["profile"],
  PostingScore: ["profile"],
  CustomItem: ["section", "profile"],
  ExperienceSkill: ["experience", "profile"],
  ProjectSkill: ["project", "profile"],
  ApplicationEvent: ["application"],
  StatusEvent: ["application"],
  Document: ["application"],
  ChatMessage: ["application"],
  Offer: ["application"],
  Interview: ["application"],
  KnownGap: ["application"],
  Note: ["application"],
  DocumentVersion: ["document", "application"],
  PostingFind: ["posting"],
  AgentCandidateSearch: ["candidate"],
};

/** The fields that point at another row, and the models that row may be. */
const REFERENCES: Record<string, readonly string[]> = {
  profileId: ["Profile"],
  applicationId: ["Application"],
  postingId: ["Posting"],
  mergedIntoId: ["Posting"],
  searchId: ["PostingSearch", "AgentSearch"],
  agentSearchId: ["AgentSearch"],
  candidateId: ["AgentCandidate"],
  sectionId: ["CustomSection"],
  experienceId: ["Experience"],
  projectId: ["Project"],
  skillId: ["Skill"],
  documentId: ["Document"],
  themeId: ["Theme"],
};

/** The relations that lead to rows with a userId of their own, which rows made inside another row's create need too. */
const NESTED_OWN = new Set(["facts", "jobs", "posting", "merged", "runs", "agentCandidate", "agentSearches", "applications"]);

type Where = Record<string, unknown>;
type Args = { where?: Where; data?: unknown; create?: unknown; update?: unknown };

const ownedBy = (model: string, userId: string): Where | null => {
  if (OWN.includes(model)) return { userId };
  const path = THROUGH[model];
  return path ? path.reduceRight<Where>((inner, relation) => ({ [relation]: inner }), { userId }) : null;
};

/** A plain object: dates, bytes and Prisma's null markers are values, to be sent as they are. */
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** `row`, the user's. */
const owned = (row: unknown, userId: string): unknown => (Array.isArray(row) ? row.map((entry) => owned(entry, userId)) : isObject(row) ? { ...row, userId } : row);

/** The data with every row made inside it, however deep, given to the user. */
function ownNested(data: unknown, userId: string): unknown {
  if (Array.isArray(data)) return data.map((entry) => ownNested(entry, userId));
  if (!isObject(data)) return data;
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => {
      const next = ownNested(value, userId);
      if (!NESTED_OWN.has(key) || !isObject(next)) return [key, next];
      const nested: Record<string, unknown> = { ...next };
      if (nested.create) nested.create = owned(nested.create, userId);
      if (isObject(nested.createMany)) nested.createMany = { ...nested.createMany, data: owned(nested.createMany.data, userId) };
      for (const how of ["connectOrCreate", "upsert"]) {
        const entries = nested[how];
        const give = (entry: unknown) => (isObject(entry) ? { ...entry, create: owned(entry.create, userId) } : entry);
        if (entries) nested[how] = Array.isArray(entries) ? entries.map(give) : give(entries);
      }
      return [key, nested];
    }),
  );
}

/** `where` narrowed to `scope`, keeping its unique fields where Prisma wants them. */
const narrowed = (where: Where | undefined, scope: Where): Where => ({ ...where, AND: [...[where?.AND ?? []].flat(), scope] });

/** The ids the data points at, by field, however deep it's nested. */
function referencesIn(data: unknown, found = new Map<string, Set<string>>()): Map<string, Set<string>> {
  if (Array.isArray(data)) for (const entry of data) referencesIn(entry, found);
  else if (data && typeof data === "object" && !(data instanceof Date)) {
    for (const [key, value] of Object.entries(data)) {
      if (key in REFERENCES && typeof value === "string") found.set(key, (found.get(key) ?? new Set()).add(value));
      else referencesIn(value, found);
    }
  }
  return found;
}

const delegate = (client: PrismaClient, model: string) =>
  (client as unknown as Record<string, { count: (args: { where: Where }) => Promise<number>; findUnique: (args: { where: Where }) => Promise<unknown> }>)[model[0].toLowerCase() + model.slice(1)];

/**
 * Fails when the data points at another user's row. Rows that aren't found are
 * let through: they're being made in the same transaction, or the database
 * refuses them.
 */
async function refuseOthers(base: PrismaClient, userId: string, data: unknown): Promise<void> {
  for (const [field, ids] of referencesIn(data)) {
    for (const model of REFERENCES[field]) {
      const others = model === "Theme" || OWN.includes(model) ? { userId: { not: userId } } : { NOT: ownedBy(model, userId)! };
      if ((await delegate(base, model).count({ where: { id: { in: [...ids] }, ...others } })) > 0) throw new Error(`That ${model} isn't yours.`);
    }
  }
}

/** `client` held to the current user (src/lib/current-user.ts). */
export function scoped(base: PrismaClient): PrismaClient {
  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const isTheme = model === "Theme";
          if (!isTheme && !OWN.includes(model) && !(model in THROUGH)) return query(args);
          const userId = await currentScope();
          if (userId === EVERYONE) return query(args);

          const next = { ...(args as Args) };
          const creating = operation === "create" || operation === "createMany" || operation === "createManyAndReturn";
          if (operation === "upsert" && !isTheme) {
            // A narrowed upsert is a read and then a write, and two saves at once would both make the row.
            // Its `where` stays as it is, and another's row is refused here instead.
            if (await delegate(base, model).findUnique({ where: narrowed(next.where, { NOT: ownedBy(model, userId)! }) })) throw new Error(`That ${model} isn't yours.`);
          } else if (!creating) {
            // The built-in themes are everyone's to read, and nobody's to change.
            const scope = !isTheme ? ownedBy(model, userId)! : /^(find|count|aggregate|groupBy)/.test(operation) ? { OR: [{ userId: null }, { userId }] } : { userId };
            next.where = narrowed(next.where, scope);
          }
          const own = (row: unknown) => (isTheme || OWN.includes(model) ? { ...(row as object), userId } : row);
          if (creating) next.data = Array.isArray(next.data) ? next.data.map(own) : own(next.data);
          if (operation === "upsert") next.create = own(next.create);
          for (const field of ["data", "create", "update"] as const) if (next[field] !== undefined) next[field] = ownNested(next[field], userId);
          await refuseOthers(base, userId, [next.data, next.create, next.update]);
          return query(next as typeof args);
        },
      },
    },
    // The extension changes what's sent, not what the client can do.
  }) as unknown as PrismaClient;
}
