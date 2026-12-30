import { describe, expect, it } from "vitest";

import { DocumentKind } from "@/generated/prisma/enums";
import { ENGLISH_LABELS } from "@/lib/document-labels";
import { addressParts } from "@/lib/letter-frame";

import { applicationTitle, renameJob } from "./job-details";

const before = { company: "Ledger", role: "Teller", location: "" };
const after = { company: "Bank of Kigali", role: "Senior Teller", location: "Kigali" };

const documents = () => ({
  [DocumentKind.COVER_LETTER]: [
    { id: "recipient", label: "Recipient", text: addressParts("Ledger", "").recipient },
    { id: "greeting", label: "Greeting", text: addressParts("Ledger", "").greeting },
    { id: "paragraph:1", label: "Paragraph 1", text: "I'm applying for the Teller role at Ledger. I kept Ledgerly's books." },
  ],
  [DocumentKind.EMAIL]: [
    { id: "to", label: "To", text: "jobs@ledger.test" },
    { id: "subject", label: "Subject", text: "Application for Teller" },
  ],
});

const texts = (units: { text: string }[]) => units.map((unit) => unit.text);

describe("correcting a job's details (hunt)", () => {
  it("renames the company and role in the letter and email, as whole words", () => {
    const changed = documents();
    renameJob(changed, before, after, { labels: ENGLISH_LABELS, own: [] });
    expect(texts(changed[DocumentKind.COVER_LETTER])).toEqual([
      addressParts("Bank of Kigali", "Kigali").recipient,
      addressParts("Bank of Kigali", "Kigali").greeting,
      "I'm applying for the Senior Teller role at Bank of Kigali. I kept Ledgerly's books.",
    ]);
    expect(texts(changed[DocumentKind.EMAIL])).toEqual(["jobs@ledger.test", "Application for Senior Teller"]);
  });

  it("never renames a job title or employer from the person's own history", () => {
    const changed = documents();
    renameJob(changed, before, after, { labels: ENGLISH_LABELS, own: ["teller"] });
    expect(changed[DocumentKind.COVER_LETTER][2]!.text).toBe("I'm applying for the Teller role at Bank of Kigali. I kept Ledgerly's books.");
    expect(changed[DocumentKind.EMAIL][1]!.text).toBe("Application for Teller");
  });

  it("titles an application from what there is", () => {
    expect(applicationTitle(after)).toBe("Senior Teller · Bank of Kigali");
    expect(applicationTitle({ company: "", role: "" })).toBe("Untitled application");
  });
});
