import { describe, expect, it } from "vitest";

import { firstLink, linkOnly } from "./link-only";

describe("linkOnly", () => {
  it("takes a web address on its own, with its query, in brackets or quotes, around spaces", () => {
    expect(linkOnly("https://careers.example.com/o/sql-developer?utm_source=x&source=y")).toBe("https://careers.example.com/o/sql-developer?utm_source=x&source=y");
    expect(linkOnly("  <https://jobs.example.com/42>\n")).toBe("https://jobs.example.com/42");
    expect(linkOnly("“https://jobs.example.com/42”")).toBe("https://jobs.example.com/42");
    expect(linkOnly("http://jobs.example.com/42.")).toBe("http://jobs.example.com/42");
  });

  it("leaves anything that is more than an address, or isn't one", () => {
    for (const text of ["", "Senior designer at Acme", "Apply at https://jobs.example.com/42", "https://jobs.example.com/42 and more", "jobs.example.com/42", "mailto:a@b.example", "javascript:alert(1)", "https://localhost/x", "ftp://files.example.com/a"]) {
      expect(linkOnly(text), text).toBe("");
    }
  });
});

describe("firstLink", () => {
  it("finds the address in what a Share sends", () => {
    expect(firstLink("SQL Developer at Bromcom https://careers.example.com/o/sql\nSent from my phone")).toBe("https://careers.example.com/o/sql");
    expect(firstLink("no address here")).toBe("");
  });
});
