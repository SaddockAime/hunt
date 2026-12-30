import { describe, expect, it } from "vitest";

import { DEMO_POSTING, demoProfile } from "@/lib/demo-profile";
import { DEFAULT_WORKPLACE } from "@/lib/profile-workplace";

import { basicAnswers, plainText, skillMatcher, skillSpellings } from "./basic";
import { addUp } from "./factors";
import type { ScoringPosting, ScoringProfile } from "./questions";

const today = new Date("2026-12-10");
const data = demoProfile();
const profile: ScoringProfile = { data, levels: { from: "senior", to: "lead" }, workplace: DEFAULT_WORKPLACE };
const posting = (overrides: Partial<ScoringPosting> = {}): ScoringPosting => ({
  title: "Senior Product Designer",
  company: "Ledgerly",
  place: "Rotterdam, Netherlands",
  remote: null,
  salary: "",
  description: DEMO_POSTING,
  ...overrides,
});
const score = (p: ScoringPosting, of: ScoringProfile = profile) => addUp(basicAnswers(p, of, today));
const lines = (...items: string[]) => items.map((item) => `- ${item}`).join("\n");

describe("skillMatcher", () => {
  it("counts a skill spelled like a word only where it's written as a name", () => {
    const go = skillMatcher("Go");
    for (const line of ["Python, Go and SQL", "Experience in Go.", "Go developer wanted", "- Go", "We need Golang"]) expect(go(line), line).toBe(true);
    for (const line of ["Materials go through approval.", "Go through the list each week", "Ready to go?"]) expect(go(line), line).toBe(false);
    expect(skillMatcher("Excel")("Advanced Excel skills")).toBe(true);
    expect(skillMatcher("Excel")("You excel at teamwork")).toBe(false);
    expect(skillMatcher("R")("Stata or R.")).toBe(true);
    expect(skillMatcher("R")("Work in R&D")).toBe(false);
    expect(skillMatcher("React")("we build with react")).toBe(true);
  });
});

describe("plainText and skillSpellings", () => {
  it("keeps what tells skills apart and drops accents", () => {
    expect(plainText("  Expérience en C++, C# & CI/CD! ")).toBe("experience en c++ c# ci/cd");
  });
  it("gives a skill every spelling the synonyms know", () => {
    expect(skillSpellings("AWS")).toEqual(expect.arrayContaining(["aws", "amazon web services"]));
    expect(skillSpellings("React.js")).toEqual(expect.arrayContaining(["react", "reactjs", "react js"]));
  });
});

describe("basicAnswers (hunt, B5)", () => {
  it("scores the demo profile well against the demo posting, with reasons", () => {
    const { score: value, breakdown } = score(posting());
    expect(value).toBeGreaterThanOrEqual(75);
    expect(breakdown.requirements.find((requirement) => requirement.skill === "User research")).toMatchObject({ covered: true });
    expect(breakdown.factors.find((line) => line.factor === "work")?.reason).toContain("Senior Product Designer");
  });

  it("finds a skill under another spelling, as a whole word", () => {
    const withAws = { ...profile, data: { ...data, skills: [...data.skills, { id: "aws", name: "Amazon Web Services", group: "" }] } };
    const answers = basicAnswers(posting({ description: lines("Experience with AWS is required", "Knowledge of awsome tools") }), withAws, today);
    expect(answers.requirements[0]).toMatchObject({ covered: true, mustHave: true, skill: "Amazon Web Services" });
    expect(answers.requirements[1]).not.toHaveProperty("skill");
  });

  it("caps the score when must-haves are missing", () => {
    const description = lines("Kubernetes and Terraform are required", "Must have 3 years of Rust in production", "You run user research independently");
    const { score: value, breakdown } = score(posting({ title: "Platform Engineer", description: `${description}\n\n${DEMO_POSTING}` }));
    expect(value).toBeLessThanOrEqual(49);
    expect(breakdown.cap?.at).toBe(49);
  });

  it("reads nice-to-haves as such, and skips what the employer offers", () => {
    const answers = basicAnswers(posting({ description: lines("Fintech experience is a plus but not required", "We offer a strong pension and great benefits") }), profile, today);
    expect(answers.requirements).toEqual([expect.objectContaining({ mustHave: false })]);
  });

  it("skips perks, how to apply, headings and soft skills, and never makes a duty a must-have (hunt)", () => {
    const description = [
      "*Required Skills & Experience*",
      lines(
        "Freedom to choose when and where to work",
        "We cover training and certifications",
        "Professional coaching to grow your skills",
        "Please send your updated CV and certificates",
        "Opportunity to learn new skills every day",
        "Knowledge-hungry and curious",
        "Effective communication skills",
        "Help ensure our knowledge base remains up to date with minimum downtime",
        "Kubernetes is required",
      ),
    ].join("\n");
    const answers = basicAnswers(posting({ description }), profile, today);
    expect(answers.requirements.map((requirement) => [requirement.text, requirement.mustHave])).toEqual([
      ["Help ensure our knowledge base remains up to date with minimum downtime", false],
      ["Kubernetes is required", true],
    ]);
  });

  it("judges years asked for against the years worked", () => {
    const junior = { ...profile, data: { ...data, experience: data.experience.slice(0, 1).map((entry) => ({ ...entry, startYear: 2025, startMonth: 1 })) } };
    const answers = basicAnswers(posting({ description: lines("At least 10 years of product design is required") }), junior, today);
    expect(answers.requirements[0]).toMatchObject({ covered: false, mustHave: true });
    expect(answers.seniority.fit).toBe("far-above");
  });

  it("reads the level from the title", () => {
    expect(basicAnswers(posting({ title: "Design Intern" }), profile, today).seniority.fit).toBe("far-below");
    expect(basicAnswers(posting({ title: "Head of Design" }), profile, today).seniority.fit).toBe("fits");
    expect(basicAnswers(posting({ title: "Product Designer", description: "Design things." }), profile, today).seniority.reason).toContain("doesn't say");
  });

  it("judges where the job is", () => {
    expect(basicAnswers(posting({ place: "Remote", remote: true }), profile, today).location.fit).toBe("fits");
    expect(basicAnswers(posting({ place: "Rotterdam" }), profile, today).location.fit).toBe("fits");
    expect(basicAnswers(posting({ place: "Nairobi, Kenya", remote: false }), profile, today).location.fit).toBe("cannot");
    expect(basicAnswers(posting({ place: "Nairobi, Kenya" }), profile, today).location.fit).toBe("stretch");
    const remoteOnly = { ...profile, workplace: { ...DEFAULT_WORKPLACE, modes: ["REMOTE" as const] } };
    expect(basicAnswers(posting({ place: "Rotterdam", remote: false }), remoteOnly, today).location.fit).toBe("stretch");
  });

  it("judges education the posting asks for", () => {
    const description = lines("A master's degree in design is required");
    expect(basicAnswers(posting({ description }), profile, today).education.value).toBe(1);
    const bachelorOnly = { ...profile, data: { ...data, education: data.education.slice(1) } };
    expect(basicAnswers(posting({ description }), bachelorOnly, today).education.value).toBe(0.5);
    expect(basicAnswers(posting({ description }), { ...profile, data: { ...data, education: [] } }, today).education.value).toBe(0);
  });

  it("calls a short posting thin", () => {
    expect(basicAnswers(posting({ description: "Designer wanted." }), profile, today).thin).toBe(true);
    expect(basicAnswers(posting(), profile, today).thin).toBe(false);
  });

  it("reads a few French words", () => {
    const answers = basicAnswers(posting({ description: lines("Une expérience en recherche utilisateur est exigée", "La maîtrise de Figma est un atout") }), profile, today);
    expect(answers.requirements.map((requirement) => requirement.mustHave)).toEqual([true, false]);
    expect(answers.requirements[1]).toMatchObject({ covered: true, skill: "Figma" });
  });
});
