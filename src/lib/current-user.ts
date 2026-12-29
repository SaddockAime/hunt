import { AsyncLocalStorage } from "node:async_hooks";

// Who the database is being read and written for (src/lib/scope.ts). A request
// says it with its session; work outside one (a background job, a schedule)
// runs inside runAs(). With neither, there's no one, and queries don't run.

/**
 * Work on the whole copy, across everyone's rows: start-up and schedules. A
 * string no account's id can be, not a symbol: the server's bundles each load
 * this module, and have to agree on it.
 */
export const EVERYONE = "*everyone*";

/** A user's id, or EVERYONE. */
export type Scope = string;

const globalForScope = globalThis as unknown as { scope?: AsyncLocalStorage<Scope> };
// On globalThis, so every copy of this module (dev reloads, server bundles) sees the same.
const store = (globalForScope.scope ??= new AsyncLocalStorage<Scope>());

/** Runs `work` as a user. Queries are awaited inside, as Prisma only sends one once it is. */
export const runAs = <T>(scope: Scope, work: () => Promise<T>): Promise<T> => store.run(scope, async () => await work());

export const runAsEveryone = <T>(work: () => Promise<T>): Promise<T> => runAs(EVERYONE, work);

export async function currentScope(): Promise<Scope> {
  const set = store.getStore();
  if (set !== undefined) return set;
  const { requestUserId } = await import("@/lib/auth/session");
  return requestUserId();
}

/** The signed-in user's id, or the one the work runs as. */
export async function currentUserId(): Promise<string> {
  const scope = await currentScope();
  if (scope === EVERYONE) throw new Error("This work is for one user; run it with runAs().");
  return scope;
}
