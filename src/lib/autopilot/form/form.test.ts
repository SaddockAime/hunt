import { describe, expect, it } from "vitest";

import type { Basics } from "@/lib/profile";

import { adapterFor } from "./adapters";
import { comboHolds, comboMatches, fillPlan, type Applicant } from "./plan";
import { pageProblem, submittedPage } from "./signals";
import type { FormControl, PageSnapshot } from "./snapshot";

const basics: Basics = {
  name: "Jane Mary Doe",
  headline: "",
  email: "jane@example.com",
  phone: "+250 788 000 000",
  dob: "",
  website: "https://jane.dev",
  address: "",
  city: "Kigali",
  country: "Rwanda",
  linkedin: "https://linkedin.com/in/jane",
  summary: "",
  showAge: false,
};
const applicant: Applicant = { basics, company: "Zipline", answers: [{ id: "a", question: "Notice period", answer: "One month" }], files: { resume: true, letter: true }, letterText: "Dear team,", privacy: false };

const control = (changes: Partial<FormControl>): FormControl => ({
  ref: "r",
  kind: "text",
  name: "",
  id: "",
  autocomplete: "",
  label: "",
  required: false,
  options: [],
  value: "",
  visible: true,
  ...changes,
});
const page = (controls: FormControl[], changes: Partial<PageSnapshot> = {}): PageSnapshot => ({
  url: "https://jobs.lever.co/acme/0f8fad5b-d9cb-469f-a165-70867728950e/apply",
  status: 200,
  text: "",
  controls,
  captcha: false,
  password: false,
  framedForm: false,
  submit: true,
  ...changes,
});
const lever = adapterFor("https://jobs.lever.co/acme/0f8fad5b-d9cb-469f-a165-70867728950e")!;

describe("adapterFor (hunt autopilot)", () => {
  it("knows the four job sites, with the page their form is on", () => {
    expect(lever.applyUrl).toBe("https://jobs.lever.co/acme/0f8fad5b-d9cb-469f-a165-70867728950e/apply");
    expect(adapterFor("https://job-boards.greenhouse.io/acme/jobs/4012345")?.applyUrl).toBe("https://job-boards.greenhouse.io/embed/job_app?for=acme&token=4012345");
    expect(adapterFor("https://jobs.ashbyhq.com/acme/0f8fad5b-d9cb-469f-a165-70867728950e")?.applyUrl).toMatch(/\/application$/);
    expect(adapterFor("https://apply.workable.com/acme/j/A1B2C3D4E5/")?.applyUrl).toBe("https://apply.workable.com/acme/j/A1B2C3D4E5/apply/");
  });

  it("opens Greenhouse's form on its own page, off boards.greenhouse.io's /embed/, which asks programs to keep out", () => {
    const form = "https://job-boards.greenhouse.io/embed/job_app?for=flyzipline&token=7805425003";
    expect(adapterFor("https://boards.greenhouse.io/flyzipline/jobs/7805425003")?.applyUrl).toBe(form);
    expect(adapterFor(form)?.applyUrl).toBe(form);
    expect(adapterFor("https://job-boards.eu.greenhouse.io/acme/jobs/12")?.applyUrl).toBe("https://job-boards.eu.greenhouse.io/embed/job_app?for=acme&token=12");
    expect(adapterFor("https://job-boards.greenhouse.io/embed/job_app?for=acme")).toBeNull();
    expect(adapterFor("https://job-boards.greenhouse.io/embed/job_app?for=a%26b&token=1")).toBeNull();
    // The company's own careers page isn't Greenhouse's, even with Greenhouse's job number on it.
    expect(adapterFor("https://www.zipline.com/open-roles/7805425003?gh_jid=7805425003")).toBeNull();
  });

  it("knows Recruitee and Teamtailor at each company's own name there", () => {
    expect(adapterFor("https://acme.recruitee.com/o/data-analyst")?.applyUrl).toBe("https://acme.recruitee.com/o/data-analyst/c/new");
    expect(adapterFor("https://acme.recruitee.com/o/data-analyst/c/new")?.adapter.name).toBe("Recruitee");
    expect(adapterFor("https://acme.teamtailor.com/jobs/8909987-field-engineer")?.applyUrl).toBe("https://acme.teamtailor.com/jobs/8909987-field-engineer/applications/new");
    expect(adapterFor("https://acme.teamtailor.com/jobs/8909987-field-engineer/applications/new")?.adapter.name).toBe("Teamtailor");
    expect(adapterFor("https://acme.teamtailor.com/jobs")).toBeNull();
    expect(adapterFor("https://recruitee.com/o/data-analyst")).toBeNull();
    // Their jobs on a company's own address aren't known to be theirs until the form is seen.
    expect(adapterFor("https://jobs.acme.example/o/data-analyst/c/new")).toBeNull();
  });

  it("knows no other site, and nothing over plain http", () => {
    expect(adapterFor("https://www.linkedin.com/jobs/view/1")).toBeNull();
    expect(adapterFor("https://careers.example.com/apply")).toBeNull();
    expect(adapterFor("http://jobs.lever.co/acme/0f8fad5b-d9cb-469f-a165-70867728950e")).toBeNull();
    expect(adapterFor("https://jobs.lever.co/acme")).toBeNull();
    expect(adapterFor("not a link")).toBeNull();
  });
});

describe("pageProblem and submittedPage (hunt autopilot)", () => {
  it("lets a plain form on the site through", () => {
    expect(pageProblem(page([control({})]), lever.adapter)).toBeNull();
  });

  it("stops when the site turns hunt away, wants a sign-in, moved elsewhere, or shows no form", () => {
    expect(pageProblem(page([control({})], { status: 403 }), lever.adapter)).toMatch(/turned hunt away/);
    expect(pageProblem(page([control({})], { password: true }), lever.adapter)).toMatch(/sign in/);
    expect(pageProblem(page([control({})], { url: "https://login.example.com/" }), lever.adapter)).toMatch(/moved away/);
    expect(pageProblem(page([], { framedForm: true }), lever.adapter)).toMatch(/frame/);
    expect(pageProblem(page([control({})], { submit: false }), lever.adapter)).toMatch(/couldn't find/);
  });

  it("follows Recruitee's and Teamtailor's form to a company's own address only when it's still their form", () => {
    const recruitee = adapterFor("https://acme.recruitee.com/o/data-analyst")!.adapter;
    const moved = { url: "https://jobs.acme.example/o/data-analyst/c/new" };
    expect(pageProblem(page([control({ name: "candidate.email" }), control({ kind: "file", name: "candidate.cv" })], moved), recruitee)).toBeNull();
    expect(pageProblem(page([control({ name: "email" })], moved), recruitee)).toMatch(/moved away/);
    expect(pageProblem(page([control({ name: "candidate.email" })], moved), lever.adapter)).toMatch(/moved away/);
  });

  it("knows the thank-you page", () => {
    expect(submittedPage(page([], { url: "https://jobs.lever.co/acme/0f8fad5b-d9cb-469f-a165-70867728950e/thanks" }), lever.adapter)).toBe(true);
    expect(submittedPage(page([], { text: "Application submitted! We'll be in touch." }), lever.adapter)).toBe(true);
    expect(submittedPage(page([], { text: "Please fix the errors below." }), lever.adapter)).toBe(false);
  });
});

describe("fillPlan (hunt autopilot)", () => {
  it("fills the site's own fields, the browser's hints and the labels from the profile, and attaches the PDFs", () => {
    const plan = fillPlan(
      page([
        control({ ref: "1", name: "name", label: "Full name", required: true }),
        control({ ref: "2", kind: "email", autocomplete: "email", label: "Email", required: true }),
        control({ ref: "3", kind: "tel", label: "Phone number" }),
        control({ ref: "4", label: "LinkedIn profile" }),
        control({ ref: "5", kind: "file", name: "resume", label: "Resume/CV", required: true, visible: false }),
        control({ ref: "6", kind: "textarea", name: "comments", label: "Additional information" }),
      ]),
      lever.adapter,
      applicant,
    );
    expect(plan.missing).toEqual([]);
    expect(plan.fills.map((fill) => [fill.ref, fill.action])).toEqual([
      ["1", { kind: "text", value: "Jane Mary Doe" }],
      ["2", { kind: "text", value: "jane@example.com" }],
      ["3", { kind: "text", value: "+250 788 000 000" }],
      ["4", { kind: "text", value: "https://linkedin.com/in/jane" }],
      ["5", { kind: "file", file: "resume" }],
      ["6", { kind: "text", value: "Dear team," }],
    ]);
  });

  it("splits the name for first and last name boxes, and leaves a preferred name to the user", () => {
    const plan = fillPlan(page([control({ ref: "f", label: "First name" }), control({ ref: "l", label: "Last name *" }), control({ ref: "p", label: "Preferred First Name" })]), lever.adapter, applicant);
    expect(plan.fills.map((fill) => fill.action)).toEqual([
      { kind: "text", value: "Jane Mary" },
      { kind: "text", value: "Doe" },
    ]);
  });

  it("uses a saved answer only for the same question, and an option only when it's there word for word", () => {
    const plan = fillPlan(
      page([
        control({ ref: "n", label: "Notice period:", required: true }),
        control({ ref: "s", label: "What is your notice period, roughly?", required: true }),
        control({ ref: "c", kind: "select", label: "Country", required: true, options: [{ value: "us", label: "United States +1" }] }),
      ]),
      lever.adapter,
      { ...applicant, basics: { ...basics, city: "" } },
    );
    expect(plan.fills.map((fill) => [fill.ref, fill.action])).toEqual([["n", { kind: "text", value: "One month" }]]);
    expect(plan.missing).toEqual(["What is your notice period, roughly?", "Country"]);
  });

  it("declines voluntary questions when it may, and leaves agreements and unknown questions to the user", () => {
    const plan = fillPlan(
      page([
        control({ ref: "g", kind: "select", label: "Gender", options: [{ value: "1", label: "Female" }, { value: "9", label: "Decline to self-identify" }] }),
        control({ ref: "v", kind: "radio", label: "Veteran status", required: true, options: [{ value: "a", label: "Yes" }, { value: "b", label: "No" }] }),
        control({ ref: "t", kind: "checkbox", label: "I agree to the privacy notice", required: true }),
        control({ ref: "q", kind: "textarea", label: "Why do you want to work here?", required: true }),
        control({ ref: "o", kind: "textarea", label: "Anything else?" }),
      ]),
      lever.adapter,
      applicant,
    );
    expect(plan.fills).toEqual([{ ref: "g", label: "Gender", action: { kind: "choose", value: "9" } }]);
    expect(plan.missing).toEqual(["Veteran status", "I agree to the privacy notice", "Why do you want to work here?"]);
  });

  it("picks from a combo's list as from a select, and types the city into one that lists places as they're typed", () => {
    const yesNo = [
      { value: "Yes", label: "Yes" },
      { value: "No", label: "No" },
    ];
    const plan = fillPlan(
      page([
        control({ ref: "c", kind: "combo", id: "country", label: "Country*", required: true, options: [{ value: "Rwanda +250", label: "Rwanda +250" }] }),
        control({ ref: "l", kind: "combo", id: "candidate-location", label: "Location (City)*", required: true }),
        control({ ref: "w", kind: "combo", label: "Are you authorized to work for Zipline in the United States without sponsorship now?*", required: true, options: yesNo }),
        control({ ref: "d", kind: "combo", label: "Voluntary Self-Identification - Disability", options: [{ value: "x", label: "I do not want to answer" }] }),
        control({ ref: "y", kind: "combo", label: "What are your years of industry experience?*", required: true, options: [{ value: "1", label: "0-2" }] }),
      ]),
      adapterFor("https://job-boards.greenhouse.io/flyzipline/jobs/7805425003")!.adapter,
      { ...applicant, answers: [{ id: "w", question: "Are you authorized to work for Acme Robotics in the United States without sponsorship now?", answer: "Yes" }] },
    );
    expect(plan.fills.map((fill) => [fill.ref, fill.action])).toEqual([
      ["c", { kind: "combo", type: "", match: { equals: "Rwanda +250" } }],
      ["l", { kind: "combo", type: "Kigali", match: { startsWith: "Kigali", endsWith: "Rwanda" } }],
      ["w", { kind: "combo", type: "", match: { equals: "Yes" } }],
      ["d", { kind: "combo", type: "", match: { equals: "I do not want to answer" } }],
    ]);
    expect(plan.missing).toEqual(["What are your years of industry experience?"]);
    expect(comboMatches({ startsWith: "Kigali", endsWith: "Rwanda" }, "Kigali, Kigali Province, Rwanda")).toBe(true);
    expect(comboMatches({ startsWith: "Kigali", endsWith: "Rwanda" }, "Kigali Heights, Kenya")).toBe(false);
    expect(comboHolds({ equals: "Rwanda +250" }, "+250")).toBe(true);
    expect(comboHolds({ equals: "Rwanda +250" }, "+25")).toBe(false);
    expect(comboHolds({ equals: "Remote - Outside Bay Area" }, "Bay Area")).toBe(false);
  });

  it("counts a saved answer for another company only where the form names its own", () => {
    const asked = (label: string, company: string) =>
      fillPlan(page([control({ ref: "q", label, required: true })]), lever.adapter, { ...applicant, company, answers: [{ id: "a", question: "Will you relocate to Acme's office?", answer: "Yes" }] }).fills.length;
    expect(asked("Will you relocate to Zipline's office?", "Zipline")).toBe(1);
    expect(asked("Will you relocate to our office?", "Zipline")).toBe(0);
    expect(asked("Will you relocate to Zipline's office?", "Ola")).toBe(0);
    expect(asked("Will you relocate to Kigali, then to Zipline's office?", "Zipline")).toBe(0);
  });

  it("ticks the privacy notice's box only when the user lets it, and no box agreeing to more", () => {
    const boxes = [
      control({ ref: "t", kind: "checkbox", required: true, label: "Required.By submitting this application, I confirm that I have read the Privacy Policy and I understand that Teamtailor will process my personal data as described in it.*" }),
      control({ ref: "r", kind: "checkbox", required: true, label: "We value your privacy. The personal data that you provide will be retained for 90 days to process your application." }),
      control({ ref: "f", kind: "checkbox", required: true, label: "I agree to the privacy policy and to be contacted about future vacancies." }),
      control({ ref: "c", kind: "checkbox", required: true, label: "I accept the Terms and Conditions and the privacy notice." }),
      control({ ref: "o", kind: "checkbox", label: "I have read the privacy notice." }),
    ];
    const ticked = (privacy: boolean) => fillPlan(page(boxes), lever.adapter, { ...applicant, privacy }).fills.map((fill) => [fill.ref, fill.action]);
    expect(ticked(true)).toEqual([
      ["t", { kind: "check" }],
      ["r", { kind: "check" }],
    ]);
    expect(ticked(false)).toEqual([]);
  });

  it("reads a question marked “*Required” as the same question for a saved answer", () => {
    const plan = fillPlan(page([control({ ref: "n", label: "Notice period*Required" })]), lever.adapter, applicant);
    expect(plan.fills).toEqual([{ ref: "n", label: "Notice period", action: { kind: "text", value: "One month" } }]);
  });

  it("leaves what the profile lacks, and boxes the page already filled, as they are", () => {
    const plan = fillPlan(page([control({ ref: "p", kind: "tel", label: "Phone", required: true }), control({ ref: "x", label: "Referral code", required: true, value: "ABC" })]), lever.adapter, {
      ...applicant,
      basics: { ...basics, phone: "" },
      files: { resume: false, letter: false },
    });
    expect(plan.fills).toEqual([]);
    expect(plan.missing).toEqual(["Phone"]);
  });
});
