import { describe, expect, it } from "vitest";

import { defaultLetterTemplate, DEFAULT_LETTER_TEMPLATE, fillLetterTemplate, isDefaultLetterTemplate, letterParagraphs, skillsForPosting, summaryForLetter } from "./letter-template";

const values = { company: "Laterite", role: "Research Analyst", name: "Aline Uwase", summary: "I analyse survey data.", skills: ["Stata", "Python", "R", "Excel", "SQL", "Tableau"] };

describe("the cover letter template (hunt)", () => {
  it("fills in its blanks, naming at most five skills", () => {
    expect(fillLetterTemplate("{name} for {role} at {company}: {skills}.", values)).toBe("Aline Uwase for Research Analyst at Laterite: Stata, Python, R, Excel and SQL.");
  });

  it("leaves unknown braces alone and stands in for a missing company or role", () => {
    expect(fillLetterTemplate("{salary} at {company} as {role}", { ...values, company: " ", role: "" })).toBe("{salary} at your company as advertised");
  });

  it("splits paragraphs at blank lines, joins their lines, and drops ones left empty", () => {
    expect(letterParagraphs("One\nline.\n\n\n{summary}\n\n  .  \n\nTwo.")).toEqual(["One line.", "{summary}", "Two."]);
    expect(letterParagraphs(fillLetterTemplate("Hi.\n\n{summary}\n\nBye.", { ...values, summary: "" }))).toEqual(["Hi.", "Bye."]);
  });

  it("has a default that fills in to four paragraphs", () => {
    const paragraphs = letterParagraphs(fillLetterTemplate(DEFAULT_LETTER_TEMPLATE, values));
    expect(paragraphs).toHaveLength(4);
    // Without the stock opening a reader skips (hunt).
    expect(paragraphs[0]).toBe("I'm applying for the Research Analyst role at Laterite.");
    expect(paragraphs[2]).toBe("My main skills are Stata, Python, R, Excel and SQL. My CV, attached, shows where I've used them.");
  });

  it("puts a resume summary in the first person (hunt)", () => {
    expect(summaryForLetter("Software Engineer (TypeScript, React, Node.js) with an Electronics and Telecom background. 4+ years of experience in building web applications")).toBe(
      "I am a software engineer (TypeScript, React, Node.js) with an Electronics and Telecom background. I have 4+ years of experience in building web applications.",
    );
    expect(summaryForLetter("Experienced analyst of survey data.")).toBe("I am an experienced analyst of survey data.");
    expect(summaryForLetter("I analyse survey data.")).toBe("I analyse survey data.");
    expect(summaryForLetter("Built data pipelines for NGOs.")).toBe("Built data pipelines for NGOs.");
    expect(summaryForLetter("  ")).toBe("");
  });

  it("names the skills the posting asks for first (hunt)", () => {
    expect(skillsForPosting(values.skills, "We need SQL and Tableau, with some R.")).toEqual(["R", "SQL", "Tableau", "Stata", "Python", "Excel"]);
    expect(skillsForPosting(values.skills)).toEqual(values.skills);
    const one = fillLetterTemplate("{skills}", { ...values, posting: "Strong Excel and Tableau skills." });
    const two = fillLetterTemplate("{skills}", { ...values, posting: "Python and SQL every day." });
    expect(one).toBe("Excel, Tableau, Stata, Python and R");
    expect(two).toBe("Python, SQL, Stata, R and Excel");
  });
});

describe("the template in the documents' language (hunt)", () => {
  it("has a French default, filled in with French words, the summary as written", () => {
    const template = defaultLetterTemplate("French");
    expect(defaultLetterTemplate("fr")).toBe(template);
    const paragraphs = letterParagraphs(fillLetterTemplate(template, { ...values, summary: "J'analyse des données d'enquête" }, "French"));
    expect(paragraphs).toEqual([
      "Je vous adresse ma candidature au poste de Research Analyst chez Laterite.",
      "J'analyse des données d'enquête.",
      "Mes principales compétences sont Stata, Python, R, Excel et SQL. Mon CV, ci-joint, montre où je les ai mises en pratique.",
      "Je me tiens à votre disposition pour un entretien.",
    ]);
    expect(fillLetterTemplate("{company}, {role}", { ...values, company: "", role: "" }, "French")).toBe("votre entreprise, proposé");
    expect(fillLetterTemplate("Ma candidature au poste de {role} chez {company}.", { ...values, company: "", role: "" }, "French")).toBe("Ma candidature au poste proposé chez votre entreprise.");
  });

  it("falls back to English for a language without its own, and knows its defaults", () => {
    expect(defaultLetterTemplate("Kinyarwanda")).toBe(DEFAULT_LETTER_TEMPLATE);
    expect(defaultLetterTemplate(null)).toBe(DEFAULT_LETTER_TEMPLATE);
    expect(isDefaultLetterTemplate(`${defaultLetterTemplate("French")}\n`)).toBe(true);
    expect(isDefaultLetterTemplate("My own letter.")).toBe(false);
  });
});
