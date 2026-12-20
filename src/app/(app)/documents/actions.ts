"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { Tone } from "@/generated/prisma/enums";
import { action, ActionError } from "@/lib/action";
import { createManualApplication } from "@/lib/application-create";
import { createDocumentSet, duplicateDocumentSet, makeSetAnApplication } from "@/lib/document-sets";
import { postingLink } from "@/lib/posting-link";
import { DOCUMENTS_TO_WRITE } from "@/lib/settings";

// The Documents screen's actions: making a set of documents for a kind of
// role, a copy of one, and turning one into an application. Nothing is sent.

const refresh = () => revalidatePath("/", "layout");

/** "Write them": makes the set and starts writing; returns its id, to open it. */
export const startDocumentSet = action(
  z.object({
    profileId: z.string().min(1).optional(),
    role: z.string().trim().max(200),
    company: z.string().trim().max(200),
    description: z.string().trim().max(100_000),
    link: z.string().max(2000),
    tone: z.enum(Tone),
    language: z.string().trim().max(60).default(""),
    note: z.string().trim().max(2000),
    write: z.enum(DOCUMENTS_TO_WRITE).default("both"),
  }),
  async ({ link, ...rest }) => {
    const id = await createDocumentSet({ ...rest, link: postingLink(link) });
    refresh();
    return id;
  },
);

/** "Make without AI": the base resume and the letter template, filled in, with nothing sent to a provider. */
export const startDocumentSetWithoutAi = action(
  z.object({
    profileId: z.string().min(1).optional(),
    role: z.string().trim().max(200),
    company: z.string().trim().max(200),
    description: z.string().trim().max(100_000),
    template: z.string().max(10_000),
  }),
  async ({ description, ...rest }) => {
    if (!rest.role && !rest.company) throw new ActionError("Say what kind of role it's for.");
    const id = await createManualApplication({ ...rest, posting: description, postingUrl: "", documentsOnly: true });
    refresh();
    return id;
  },
);

/** "Duplicate": a copy to aim at another kind of role. */
export const duplicateSet = action(z.object({ id: z.string().min(1) }), async ({ id }) => {
  const copy = await duplicateDocumentSet(id);
  refresh();
  return copy;
});

/** "Use for an application": the set leaves Documents and becomes a Draft application. */
export const turnIntoApplication = action(z.object({ id: z.string().min(1), company: z.string().trim().max(200).default("") }), async ({ id, company }) => {
  await makeSetAnApplication(id, { company });
  refresh();
  return id;
});
