// hunt: an application's email without AI: a short note that says what it's
// for and what's attached, to the address the posting says to send to. It's
// only ever drafted: the user reads it, changes it and sends it themselves.

import type { Tone } from "@/generated/prisma/enums";
import type { Unit } from "@/lib/application-data";
import { emailUnits } from "@/lib/application-email";
import { signOffFor, stylePack } from "@/lib/writing/packs";

/** What an email made from the template says it was written with. */
export const EMAIL_TEMPLATE_VERSION = "hunt-email-template@1";

export type EmailValues = { to: string; company: string; role: string; name: string };

/** The email's units, in French for French documents and in English otherwise. */
export function templateEmail({ to, ...values }: EmailValues, language: string | null | undefined, tone: Tone): Unit[] {
  const company = values.company.trim();
  const role = values.role.trim();
  const name = values.name.trim();
  const french = stylePack(language).tag === "fr";
  const where = company ? (french ? ` chez ${company}` : ` at ${company}`) : "";
  const subject = [french ? `Candidature${role ? `\u00a0: ${role}` : ""}` : `Application${role ? `: ${role}` : ""}`, name].filter(Boolean).join(", ");
  const paragraphs = french
    ? [
        "Madame, Monsieur,",
        `Veuillez trouver ci-joint mon CV et ma lettre de motivation pour le ${role ? `poste de ${role}` : "poste proposé"}${where}.`,
        "Je me tiens à votre disposition pour un entretien.",
      ]
    : [
        company ? `Dear ${company.replace(/\.$/, "")} team,` : "Dear hiring team,",
        `I'm applying for the ${role ? `${role} role` : "advertised role"}${where.replace(/\.$/, "")}. My CV and cover letter are attached.`,
        "I'd be glad to talk about the role whenever it suits you. Thank you for reading.",
      ];
  const signOff = signOffFor(french ? "French" : "English", tone);
  const body = [...paragraphs, [signOff, name].filter(Boolean).join("\n")].join("\n\n");
  return emailUnits({ to, subject, body });
}
