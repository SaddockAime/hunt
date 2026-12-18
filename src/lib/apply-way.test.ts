import { describe, expect, it } from "vitest";

import { applicationEmailIn, applyHow } from "./apply-way";

const base = { postingText: "", postingUrl: "https://jobs.example.org/p/1" };

describe("applicationEmailIn (hunt)", () => {
  it("finds the address applications are sent to, by the words around it", () => {
    expect(applicationEmailIn("How to apply: send your CV and cover letter to Hiring@Acme.org before 30 June.")).toBe("hiring@acme.org");
    expect(applicationEmailIn("Applications should be emailed to recruitment@ngo.rw.")).toBe("recruitment@ngo.rw");
  });

  it("leaves out an address that's only mentioned, or that's nobody to write to", () => {
    expect(applicationEmailIn("Our offices: Kigali. Contact info@acme.org for the building.")).toBe("");
    expect(applicationEmailIn("Questions about this site: support@acme.org. Apply by email: noreply@acme.org")).toBe("");
    expect(applicationEmailIn("Nothing to see.")).toBe("");
  });
});

describe("applyHow (hunt)", () => {
  it("is EMAIL when the posting says to send applications to an address", () => {
    const how = applyHow({ ...base, postingText: "Interested? Send your CV to jobs@acme.org." });
    expect(how).toEqual({ way: "EMAIL", email: "jobs@acme.org", url: "https://jobs.example.org/p/1", said: false });
  });

  it("is SITE when a job source gave the employer's page and the text has no address", () => {
    const how = applyHow({ ...base, postingText: "Great job.", applyUrl: "https://acme.org/careers/7" });
    expect(how).toEqual({ way: "SITE", email: "", url: "https://acme.org/careers/7", said: true });
  });

  it("is SITE when the text says to apply online and there's a posting link", () => {
    expect(applyHow({ ...base, postingText: "Please apply online through our careers page." })).toMatchObject({ way: "SITE", said: false });
    expect(applyHow({ postingText: "Apply online here.", postingUrl: "" })).toMatchObject({ way: "UNKNOWN" });
  });

  it("doesn't guess between an address and a source's link: both are shown", () => {
    const how = applyHow({ ...base, postingText: "Email your application to jobs@acme.org", applyUrl: "https://acme.org/apply" });
    expect(how).toMatchObject({ way: "UNKNOWN", email: "jobs@acme.org", url: "https://acme.org/apply" });
  });

  it("is UNKNOWN when nothing says", () => {
    expect(applyHow(base)).toEqual({ way: "UNKNOWN", email: "", url: "https://jobs.example.org/p/1", said: false });
  });

  it("follows what the user chose, and the address they typed", () => {
    const text = "Send your CV to jobs@acme.org. Or apply online.";
    expect(applyHow({ ...base, postingText: text, applyWay: "SITE" })).toMatchObject({ way: "SITE", email: "", said: true });
    expect(applyHow({ ...base, postingText: text, applyWay: "EMAIL", applyEmail: " me@mine.org " })).toMatchObject({ way: "EMAIL", email: "me@mine.org", said: true });
    expect(applyHow({ ...base, applyEmail: "me@mine.org" })).toMatchObject({ way: "EMAIL", email: "me@mine.org", said: true });
  });

  it("ignores a link that isn't a web address", () => {
    expect(applyHow({ postingText: "", postingUrl: "javascript:alert(1)", applyUrl: "ftp://x" }).url).toBe("");
  });
});
