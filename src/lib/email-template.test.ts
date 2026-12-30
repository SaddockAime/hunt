import { describe, expect, it } from "vitest";

import { emailParts } from "./application-email";
import { templateEmail } from "./email-template";

const values = { to: "jobs@example.org", company: "Kivu Foods Ltd.", role: "Accountant", name: "Aline Uwase" };

describe("the application email without AI (hunt)", () => {
  it("says what it's for and what's attached", () => {
    expect(emailParts(templateEmail(values, "English", "FORMAL"))).toEqual({
      to: "jobs@example.org",
      subject: "Application: Accountant, Aline Uwase",
      body: "Dear Kivu Foods Ltd team,\n\nI'm applying for the Accountant role at Kivu Foods Ltd. My CV and cover letter are attached.\n\nI'd be glad to talk about the role whenever it suits you. Thank you for reading.\n\nKind regards,\nAline Uwase",
    });
  });

  it("reads well without a company or role, and in French", () => {
    const bare = emailParts(templateEmail({ to: "", company: "", role: "", name: "Aline Uwase" }, "English", "FORMAL"));
    expect(bare.subject).toBe("Application, Aline Uwase");
    expect(bare.body).toContain("Dear hiring team,\n\nI'm applying for the advertised role. My CV");
    const french = emailParts(templateEmail(values, "French", "FORMAL"));
    expect(french.subject).toBe("Candidature\u00a0: Accountant, Aline Uwase");
    expect(french.body).toContain("pour le poste de Accountant chez Kivu Foods Ltd.");
  });
});
