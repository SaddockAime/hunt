import { describe, expect, it } from "vitest";

import { readResumeWithoutAi } from "./profile-import-basic";

const RESUME = `Aline Uwase
Software Engineer
aline.uwase@example.com | +250 788 000 111 | Kigali, Rwanda
linkedin.com/in/aline-uwase | github.com/aline-uwase

PROFESSIONAL SUMMARY
Software Engineer (TypeScript, React, Node.js) with a telecom background.
I build web applications people enjoy using.

EXPERIENCE
Software Engineer — Ikaze Labs
Sept 2025 – Present | Kigali, Rwanda
- Built a payments dashboard in React and TypeScript
- Cut page load time by 40%
Frontend Developer at Umuganda Pay
Feb 2024 - Aug 2025
- Shipped the merchant app with Next.js

EDUCATION
University of Rwanda
BSc (Hons) Electronics and Telecommunication Engineering, 2021 – 2025

SKILLS
Languages: TypeScript, JavaScript, Go
Frameworks: React, Next.js, Node.js
- PostgreSQL

PROJECTS
pulse — github.com/aline-uwase/pulse
- A habit tracker in React Native

CERTIFICATIONS
- Technical Leadership Program, Andela (2024)

LANGUAGES
Kinyarwanda (Native), English (Fluent), French – basic
`;

describe("reading a resume without AI (hunt, #25)", () => {
  const profile = readResumeWithoutAi(RESUME);

  it("reads the contact details by their shape", () => {
    expect(profile.basics).toEqual({
      name: "Aline Uwase",
      headline: "Software Engineer",
      email: "aline.uwase@example.com",
      phone: "+250 788 000 111",
      city: "Kigali",
      country: "Rwanda",
      linkedin: "linkedin.com/in/aline-uwase",
      website: "https://github.com/aline-uwase",
      summary: "Software Engineer (TypeScript, React, Node.js) with a telecom background. I build web applications people enjoy using.",
    });
  });

  it("reads each role by its dates, with its bullets", () => {
    expect(profile.experience.map(({ role, company, location, startYear, startMonth, endYear, endMonth, current, bullets }) => ({ role, company, location, startYear, startMonth, endYear, endMonth, current, bullets }))).toEqual([
      {
        role: "Software Engineer",
        company: "Ikaze Labs",
        location: "Kigali, Rwanda",
        startYear: 2025,
        startMonth: 9,
        endYear: null,
        endMonth: null,
        current: true,
        bullets: "Built a payments dashboard in React and TypeScript\nCut page load time by 40%",
      },
      { role: "Frontend Developer", company: "Umuganda Pay", location: "", startYear: 2024, startMonth: 2, endYear: 2025, endMonth: 8, current: false, bullets: "Shipped the merchant app with Next.js" },
    ]);
  });

  it("reads education, skills, projects, certifications and languages", () => {
    expect(profile.education).toEqual([
      expect.objectContaining({ degree: "BSc (Hons) Electronics and Telecommunication Engineering", school: "University of Rwanda", startYear: 2021, endYear: 2025 }),
    ]);
    expect(profile.skills.map((skill) => skill.name)).toEqual(["TypeScript", "JavaScript", "Go", "React", "Next.js", "Node.js", "PostgreSQL"]);
    expect(profile.projects).toEqual([expect.objectContaining({ name: "pulse", link: "https://github.com/aline-uwase/pulse", bullets: "A habit tracker in React Native" })]);
    expect(profile.certifications).toEqual([expect.objectContaining({ name: "Technical Leadership Program", issuer: "Andela", year: 2024 })]);
    expect(profile.languages).toEqual([
      { name: "Kinyarwanda", level: "NATIVE", levelGiven: true },
      { name: "English", level: "C1", levelGiven: true },
      { name: "French", level: "A2", levelGiven: true },
    ]);
  });

  it("reads Markdown headings, and gives an empty profile for text with no shape", () => {
    const markdown = readResumeWithoutAi("# Jean Mugisha\n\n## Experience\n\n### Data Analyst, Laterite\n2022 - 2024\n- Cleaned survey data\n\n## Skills\n- Stata\n- R");
    expect(markdown.basics.name).toBe("Jean Mugisha");
    expect(markdown.experience).toEqual([expect.objectContaining({ role: "Data Analyst", company: "Laterite", startYear: 2022, endYear: 2024 })]);
    expect(markdown.skills.map((skill) => skill.name)).toEqual(["Stata", "R"]);
    expect(readResumeWithoutAi("just some words")).toMatchObject({ experience: [], education: [], skills: [] });
  });
});
