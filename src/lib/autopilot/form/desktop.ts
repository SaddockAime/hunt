import "server-only";

import { DESKTOP_TOKEN_HEADER, isDesktopApp } from "@/lib/desktop";
import { env } from "@/lib/env";

import type { Fill } from "./plan";
import { snapshotSchema, type PageSnapshot } from "./snapshot";

// hunt: the desktop app's form service (desktop/src/form-service.ts), beside its print service on
// this computer: it opens an employer's page in a hidden window that keeps no cookies, reads the form,
// fills it in and clicks Submit when told to. Only the desktop app running hunt on this computer has
// it; anywhere else autopilot leaves job sites' forms to the user.

const TIMEOUT_MS = 90_000;

/** Whether this hunt can fill in forms: the desktop app, on this computer. */
export const formsAvailable = () => isDesktopApp() && Boolean(env.DOSSIER_DESKTOP_PRINT_URL);

/** A PDF to attach, as the form will name it. */
export type FormFile = { name: string; data: string };

async function ask(path: string, body: unknown): Promise<unknown> {
  const base = env.DOSSIER_DESKTOP_PRINT_URL;
  if (!formsAvailable() || !base) throw new Error("Only the desktop app on this computer fills in job sites' forms.");
  const response = await fetch(new URL(`/form/${path}`, base), {
    method: "POST",
    headers: { "content-type": "application/json", [DESKTOP_TOKEN_HEADER]: env.DOSSIER_DESKTOP_TOKEN ?? "" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error((await response.text()) || `The desktop app answered ${response.status}.`);
  return response.json();
}

const page = async (path: string, body: unknown): Promise<PageSnapshot> => snapshotSchema.parse(await ask(path, body));

/** Opens the form's page in a window of its own and reads it. */
export const openForm = (session: string, url: string) => page("open", { session, url });

/** Fills the form in as planned, attaches the PDFs, and reads it again. */
export const fillForm = (session: string, fills: readonly Fill[], files: { resume?: FormFile; letter?: FormFile }) => page("fill", { session, fills, files });

/** Presses the form's Submit button and reads the page it leads to. */
export const submitForm = (session: string) => page("submit", { session });

/** Shows the filled-in window for the user to finish; false once it was closed. */
export async function showForm(session: string): Promise<boolean> {
  const answer = (await ask("show", { session })) as { shown?: unknown };
  return answer.shown === true;
}

/** Closes the window and deletes its files. */
export async function closeForm(session: string): Promise<void> {
  await ask("close", { session }).catch(() => undefined);
}
