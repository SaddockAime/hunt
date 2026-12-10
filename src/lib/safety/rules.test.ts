import { describe, expect, it } from "vitest";

import { checkPosting, safetyReasons, type SafetyInput } from "./rules";

const LONG =
  "We are looking for a programme officer to join our team in Kigali. You will plan and deliver field activities with district partners, " +
  "write reports for donors, manage a small budget and supervise two field assistants. You have a degree in a related field and three years " +
  "of experience in project management, speak English and Kinyarwanda, and are comfortable with spreadsheets.";

const posting = (over: Partial<SafetyInput>): SafetyInput => ({ title: "Programme Officer", company: "Acme Relief", description: LONG, url: "https://acmerelief.org/jobs/12", ...over });
const codes = (input: SafetyInput) => checkPosting(input).flags.map((flag) => flag.code);

describe("checkPosting: danger signs", () => {
  it.each([
    ["Shortlisted candidates must pay a registration fee of 15,000 RWF before the interview.", "asks-fee"],
    ["A refundable deposit is required to secure your position.", "asks-fee"],
    ["Pay the processing fee to confirm your application.", "asks-fee"],
    ["You will need to buy the starter kit from us before you begin.", "asks-fee"],
    ["Les candidats retenus doivent payer des frais de dossier de 10 000 FCFA.", "asks-fee"],
    ["Des frais d'inscription sont exigés avant l'entretien.", "asks-fee"],
    ["Send your bank account details and the OTP you receive to complete registration.", "asks-secrets"],
    ["Veuillez envoyer vos coordonnées bancaires pour finaliser.", "asks-secrets"],
    ["Send the amount by Mobile Money to 0788 000 000 to be shortlisted.", "pay-method"],
    ["Transfer the money through Western Union to our agent.", "pay-method"],
  ])("flags %j as %s", (line, code) => {
    const check = checkPosting(posting({ description: `${LONG}\n${line}` }));
    expect(check.flags.find((flag) => flag.code === code)).toMatchObject({ level: "danger", quote: line });
    expect(check.verdict).toBe("scam");
  });

  it.each([
    "UNICEF does not charge a fee at any stage of the recruitment process.",
    "No application fee, processing fee or training fee is ever requested.",
    "Beware of fraud: we never ask candidates to pay a registration fee.",
    "Aucun frais de dossier n'est demandé aux candidats.",
    "Visa fees and medical fees are covered by the employer.",
    "The consultant's fee will be paid in three instalments.",
    "Your salary is paid by Mobile Money at the end of each month.",
    "We will never ask you to send your bank details by email.",
    "Experience with bank account reconciliation is an advantage.",
    "You will receive a daily allowance, paid by M-Pesa.",
  ])("leaves %j alone", (line) => {
    const check = checkPosting(posting({ description: `${LONG}\n${line}` }));
    expect(check.flags.filter((flag) => flag.level === "danger")).toEqual([]);
    expect(check.verdict).toBe("clear");
  });
});

describe("checkPosting: cautions", () => {
  it.each([
    ["To apply, send your CV on WhatsApp +250 788 000 000.", "chat-only"],
    ["Contactez-nous sur Telegram pour postuler.", "chat-only"],
    ["Send your CV to acmerelief.hr@gmail.com.", "free-mail"],
    ["Apply here: https://bit.ly/3abcd", "short-link"],
    ["Fill in the form: https://forms.gle/AbCdEf", "form-link"],
    ["Attach a copy of your national ID to your application.", "id-copy"],
    ["Earn $300 per day from home, no experience needed!", "easy-money"],
    ["No interview needed, you start tomorrow.", "no-interview"],
    ["Guaranteed job in Dubai for all applicants.", "guaranteed"],
    ["Free visa and ticket for selected workers.", "abroad-offer"],
    ["Hurry, limited slots available!", "pressure"],
  ])("flags %j as %s", (line, code) => {
    expect(checkPosting(posting({ description: `${LONG}\n${line}` })).flags.find((flag) => flag.code === code)).toMatchObject({ level: "caution" });
  });

  it("takes one caution as a note and two as a reason to check", () => {
    expect(checkPosting(posting({ description: `${LONG}\nSend your CV to acmerelief.hr@gmail.com.` })).verdict).toBe("clear");
    expect(checkPosting(posting({ description: `${LONG}\nSend your CV to acmerelief.hr@gmail.com.\nHurry, limited slots available!` })).verdict).toBe("check");
  });

  it("notices a posting that names no employer", () => {
    expect(codes(posting({ company: "" }))).toContain("no-employer");
    expect(codes(posting({ company: "Confidential" }))).toContain("no-employer");
    expect(codes(posting({ company: "Confidentiel" }))).toContain("no-employer");
    // A free address says nothing when there's no employer it could belong to.
    expect(codes(posting({ company: "", description: `${LONG}\nSend your CV to someone@gmail.com.` }))).not.toContain("free-mail");
  });

  it("says a whole posting is thin, but not the start of one", () => {
    expect(codes(posting({ description: "Driver needed. Call now." }))).toContain("thin");
    expect(codes(posting({ description: "Driver needed. Call now.", complete: false }))).not.toContain("thin");
    expect(codes(posting({}))).not.toContain("thin");
  });

  it("reads a description that came as HTML", () => {
    expect(codes(posting({ description: `<p>${LONG}</p><p>Pay the <b>registration fee</b> before the interview.</p>` }))).toContain("asks-fee");
  });

  it.each(["Visa sponsorship is available for the right candidate.", "This is an entry-level role: no experience is required.", "Interviews will be held in Kigali in March.", "Only shortlisted candidates will be contacted.", "Senior React Engineer - 6 to 12 months - Immediate Hire", "Companies use us to deploy agents across chat, email, WhatsApp and voice."])(
    "leaves %j alone",
    (line) => {
      expect(checkPosting(posting({ description: `${LONG}\n${line}` })).flags.filter((flag) => flag.level !== "good")).toEqual([]);
    },
  );
});

describe("checkPosting: in its favour", () => {
  it("names a source that checks who posts", () => {
    expect(codes(posting({ source: "RELIEFWEB" }))).toContain("checked-source");
    expect(codes(posting({ source: "WEWORKREMOTELY" }))).toContain("checked-source");
    expect(codes(posting({ source: "JSEARCH" }))).not.toContain("checked-source");
  });

  it("names an applicant system, or an address on the posting's own site", () => {
    expect(checkPosting(posting({ url: "https://boards.greenhouse.io/acme/jobs/1" })).flags.find((flag) => flag.code === "applicant-system")?.text).toContain("Greenhouse");
    expect(codes(posting({ description: `${LONG}\nWrite to jobs@acmerelief.org.` }))).toContain("own-domain");
    expect(codes(posting({ url: "https://www.linkedin.com/jobs/view/1", description: `${LONG}\nWrite to jobs@linkedin.com.` }))).not.toContain("own-domain");
  });

  it("still calls a scam a scam on a checked source, with the danger first", () => {
    const check = checkPosting(posting({ source: "RELIEFWEB", description: `${LONG}\nPay the registration fee before the interview.` }));
    expect(check.verdict).toBe("scam");
    expect(check.flags.map((flag) => flag.level)).toEqual(["danger", "good"]);
    expect(safetyReasons(check).map((reason) => reason.good)).toEqual([false, true]);
  });
});
