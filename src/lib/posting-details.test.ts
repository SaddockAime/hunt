import { describe, expect, it } from "vitest";

import { readPostingDetails } from "./posting-details";

describe("a posting's company, role and place without AI (hunt)", () => {
  it("reads labelled lines, on their own line or the next, in English and French", () => {
    expect(readPostingDetails("Job Title: Field Officer\nOrganisation: Green Hills NGO\nDuty Station: Musanze, Rwanda\n\nThe post supports farmers.")).toEqual({
      company: "Green Hills NGO",
      role: "Field Officer",
      location: "Musanze, Rwanda",
    });
    expect(readPostingDetails("**Position:**\nSenior Accountant\n**Employer:**\nKivu Foods Ltd.")).toEqual({ company: "Kivu Foods Ltd", role: "Senior Accountant", location: "" });
    expect(readPostingDetails("Intitulé du poste : Chargé de projet\nSociété : Lac Services\nLieu : Kigali")).toEqual({ company: "Lac Services", role: "Chargé de projet", location: "Kigali" });
  });

  it("reads a first line as Jobs and a fetched page write it", () => {
    expect(readPostingDetails("Laterite: Research Analyst\n\nKigali · Apply by 2027-01-15\n\nWe study things.")).toMatchObject({ company: "Laterite", role: "Research Analyst" });
    expect(readPostingDetails("Frontend Developer at Umurava\n\nBuild our pages.")).toMatchObject({ company: "Umurava", role: "Frontend Developer" });
  });

  it("reads who is hiring from a sentence", () => {
    expect(readPostingDetails("Akagera Motors is looking for a Sales Manager to grow our fleet business.")).toMatchObject({ company: "Akagera Motors", role: "Sales Manager" });
    expect(readPostingDetails("JOB ANNOUNCEMENT\n\nWe are hiring a motivated Driver who knows Kigali well.")).toMatchObject({ company: "", role: "Driver" });
    expect(readPostingDetails("Vacancy: Nurse\n\nOur clinic is busy.")).toMatchObject({ company: "", role: "Nurse" });
  });

  it("says nothing it wasn't told", () => {
    expect(readPostingDetails("We are a fast growing team.\n\nYou will love it here. We offer lunch.")).toEqual({ company: "", role: "", location: "" });
    expect(readPostingDetails("")).toEqual({ company: "", role: "", location: "" });
  });
});
