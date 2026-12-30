import { describe, expect, it } from "vitest";

import { readResumeWithoutAi } from "./profile-import-basic";

const RESUME = `Aline Uwase
Software Engineer
aline.uwase@example.com | +250 788 000 111 | Kigali, Rwanda
linkedin.com/in/aline-uwase | github.com/aline-uwase

PROFESSIONAL SUMMARY
Software Engineer (TypeScript, React, Node.js) with a fintech background.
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
BSc (Hons) Computer Science, 2017 – 2021

SKILLS
Languages: TypeScript, JavaScript, Go
Frameworks: React, Next.js, Node.js
- PostgreSQL

PROJECTS
sprout — github.com/aline-uwase/sprout
- A habit tracker in React Native

CERTIFICATIONS
- Cloud Practitioner, Amazon Web Services (2023)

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
      summary: "Software Engineer (TypeScript, React, Node.js) with a fintech background. I build web applications people enjoy using.",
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
      expect.objectContaining({ degree: "BSc (Hons) Computer Science", school: "University of Rwanda", startYear: 2017, endYear: 2021 }),
    ]);
    expect(profile.skills.map((skill) => skill.name)).toEqual(["TypeScript", "JavaScript", "Go", "React", "Next.js", "Node.js", "PostgreSQL"]);
    expect(profile.projects).toEqual([expect.objectContaining({ name: "sprout", link: "https://github.com/aline-uwase/sprout", bullets: "A habit tracker in React Native" })]);
    expect(profile.certifications).toEqual([expect.objectContaining({ name: "Cloud Practitioner", issuer: "Amazon Web Services", year: 2023 })]);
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

/** As a sidebar resume reads once laid out (resume-pdf-text.ts): the shapes a plainer reading got wrong. */
const LAID_OUT = `Eric Mugabo
I am a developer who enjoys turning slow paperwork into simple screens, and explaining how they work to the people who use them.

WORK EXPERIENCE

Umuganda Pay | software engineer
Rwanda, Kigali (Hybrid) | Mar/2023 - Currently
● Built the merchant app with Next.js and Node.js
Tech Skills: TypeScript, React.js, Next.js and PostgreSQL.

Nyungwe Labs (Intern) | software developer
Kigali, Rwanda (Remote) | Jan/2021 - Dec 2022
Improved page load time across the whole application
Learned to deploy applications with a CI pipeline

EDUCATION

University of Rwanda | April 2016 - 2020

BSC (HONS) in Information and Communication Technology

PROJECTS
Kivu Expo 2024 | Visitor Guide, Software Engineer.
Stand map and ticket sales.
Lake Cruises, Software Engineer.
Booking site. Link: lakecruises.test

CONTACT DETAILS
eric@example.com
+250788000222
Github/eric

TECHNOLOGIES
Backend: Node.js, Nest.js
Frontend: React, Next.js
Others: Docker

CERTIFICATIONS
Code Hills Academy(2022)

LANGUAGES
Kinyarwanda Native
English C1, Advanced

REFEREES
Jeanne Uwimana
Team lead, Umuganda Pay
jeanne@example.com | +250788000333

All links
https://www.linkedin.com/in/eric-mugabo-12ab/
https://github.com/eric-mugabo
https://react.dev/`;

describe("reading a resume laid out from a PDF (hunt)", () => {
  const profile = readResumeWithoutAi(LAID_OUT);

  it("takes the profile links from the link list, and never a framework's", () => {
    expect(profile.basics).toMatchObject({ name: "Eric Mugabo", headline: "Software Engineer", website: "https://github.com/eric-mugabo", linkedin: "linkedin.com/in/eric-mugabo-12ab", phone: "+250788000222" });
    expect(profile.basics.summary).toMatch(/^I am a developer who enjoys/);
  });

  it("tells a role from its employer, with dates, places and what was used", () => {
    expect(profile.experience.map(({ role, company, location, startYear, startMonth, current, skills }) => ({ role, company, location, startYear, startMonth, current, skills }))).toEqual([
      { role: "Software Engineer", company: "Umuganda Pay", location: "Kigali, Rwanda (Hybrid)", startYear: 2023, startMonth: 3, current: true, skills: ["TypeScript", "React", "Next.js", "PostgreSQL"] },
      { role: "Software Developer", company: "Nyungwe Labs (Intern)", location: "Kigali, Rwanda (Remote)", startYear: 2021, startMonth: 1, current: false, skills: [] },
    ]);
    // Lines without a bullet mark are each their own.
    expect(profile.experience[1].bullets.split("\n")).toHaveLength(2);
  });

  it("keeps one degree whole, projects apart, and the skills in their groups", () => {
    expect(profile.education).toEqual([expect.objectContaining({ degree: "BSC (HONS) in Information and Communication Technology", school: "University of Rwanda", startYear: 2016, endYear: 2020 })]);
    expect(profile.projects.map(({ name, link }) => [name, link])).toEqual([
      ["Kivu Expo 2024 | Visitor Guide", ""],
      ["Lake Cruises", ""],
    ]);
    expect(profile.skills.map(({ name, group }) => `${group}:${name}`)).toEqual([
      "Backend:Node.js",
      "Backend:Nest.js",
      "Frontend:React",
      "Frontend:Next.js",
      "Others:Docker",
      "Others:TypeScript",
      "Others:PostgreSQL",
    ]);
    expect(profile.certifications).toEqual([expect.objectContaining({ name: "Code Hills Academy", year: 2022 })]);
    expect(profile.languages.map(({ name, level }) => [name, level])).toEqual([
      ["Kinyarwanda", "NATIVE"],
      ["English", "C1"],
    ]);
    expect(profile.references).toEqual([expect.objectContaining({ name: "Jeanne Uwimana", relation: "Team lead", company: "Umuganda Pay", email: "jeanne@example.com", phone: "+250788000333" })]);
  });
});

describe("the levels a resume read without AI points to (hunt)", () => {
  const levels = (role: string, dates: string) => readResumeWithoutAi(`Aline Uwase\n\nExperience\n\n${role}\nKivu Data Ltd\n${dates}\n- Kept the books.`).levels;

  it("goes by the latest job's title, else by the years worked", () => {
    expect(levels("Accountant", "Jan 2015 - Dec 2018")).toEqual({ from: "mid", to: "senior" });
    expect(levels("Accountant", "Jan 2010 - Dec 2019")).toEqual({ from: "senior", to: "lead" });
    expect(levels("Accountant", "Jan 2020 - Dec 2021")).toEqual({ from: "junior", to: "mid" });
    expect(levels("Senior Accountant", "Jan 2020 - Dec 2021")).toEqual({ from: "senior", to: "senior" });
    expect(levels("Accounting Intern", "Jan 2024 - Mar 2024")).toEqual({ from: "intern", to: "junior" });
  });

  it("doesn't guess without a job", () => {
    expect(readResumeWithoutAi("Aline Uwase\n\nSkills\nExcel").levels).toBeNull();
  });
});

/** Made-up resumes in the other layouts people use. */
describe("reading other resume layouts without AI (hunt)", () => {
  const read = (text: string) => readResumeWithoutAi(text);
  const jobs = (text: string) => read(text).experience.map(({ role, company, location, current }) => ({ role, company, location, current }));

  it("takes labelled personal details and jobs, without the labels", () => {
    const profile = read(`CURRICULUM VITAE

PERSONAL DETAILS
Names: Claudine Ingabire
Telephone: +250 788 111 222
E-mail: claudine@kivu.test
Address: Kicukiro, Kigali

WORK EXPERIENCE
Position: Teller
Employer: Hill Savings Bank
Duration: January 2021 up to now
Duties:
- Served customers at the counter
- Balanced the cash drawer every day

EDUCATION BACKGROUND
Qualification: Bachelor's degree in Finance
Institution: University of Rwanda
Year: 2016 - 2019

REFEREES
1. Mr. Paul Habimana, Branch Manager, Hill Savings Bank, Tel: +250788333444
`);
    expect(profile.basics).toMatchObject({ name: "Claudine Ingabire", city: "Kigali", country: "Rwanda", phone: "+250 788 111 222", email: "claudine@kivu.test" });
    expect(profile.experience).toEqual([
      expect.objectContaining({ role: "Teller", company: "Hill Savings Bank", current: true, bullets: "Served customers at the counter\nBalanced the cash drawer every day" }),
    ]);
    expect(profile.education).toEqual([expect.objectContaining({ degree: "Bachelor's degree in Finance", school: "University of Rwanda", startYear: 2016, endYear: 2019 })]);
    expect(profile.references).toEqual([expect.objectContaining({ name: "Mr. Paul Habimana", relation: "Branch Manager", company: "Hill Savings Bank", phone: "+250788333444" })]);
  });

  it("reads a French resume", () => {
    const profile = read(`Jean Bosco Niyonzima

EXPÉRIENCE PROFESSIONNELLE
Comptable chez Lac Services
De janvier 2020 à ce jour
- Tenue des comptes

FORMATION ACADÉMIQUE
Licence en comptabilité, Université du Rwanda, 2015 - 2019

LANGUES
Français (courant), Kinyarwanda (langue maternelle)
`);
    expect(profile.experience).toEqual([expect.objectContaining({ role: "Comptable", company: "Lac Services", current: true })]);
    expect(profile.education).toHaveLength(1);
    expect(profile.languages.map(({ name }) => name)).toEqual(["Français", "Kinyarwanda"]);
  });

  it("reads jobs written as table rows or dates first, and languages listed among skills", () => {
    expect(jobs("Aline Uwase\n\nEXPERIENCE\nPeriod | Position | Employer\n2020 - 2022 | Cashier | Hill Market\n")).toEqual([
      { role: "Cashier", company: "Hill Market", location: "", current: false },
    ]);
    expect(jobs("Aline Uwase\n\nEmployment History\n03/2022 - Present: Nurse, Lake Clinic, Musanze\n")).toEqual([
      { role: "Nurse", company: "Lake Clinic", location: "Musanze, Rwanda", current: true },
    ]);
    const profile = read("Aline Uwase\n\nSKILLS\nExcel, Customer care, English and French\n");
    expect(profile.skills.map((skill) => skill.name)).toEqual(["Excel", "Customer care"]);
    expect(profile.languages.map(({ name }) => name)).toEqual(["English", "French"]);
  });
});
