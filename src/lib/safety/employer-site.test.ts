import { describe, expect, it } from "vitest";

import { employerSite, resembles } from "./employer-site";

describe("resembles", () => {
  it.each([
    ["Acme Relief", "acmerelief.org"],
    ["Acme Relief Ltd", "jobs.acmerelief.org"],
    ["UNICEF Rwanda", "unicef.org"],
    ["International Rescue Committee", "irc.org"],
    ["Zipline", "flyzipline.com"],
    ["One Acre Fund", "oneacrefund.org"],
    ["Bank of Kigali", "bk.rw"],
    ["Médecins Sans Frontières", "msf.org"],
  ])("takes %s and %s as the same", (company, domain) => {
    expect(resembles(company, domain)).toBe(true);
  });

  it.each([
    ["Acme Relief", "reliefweb.int"],
    ["Acme Relief", "weworkremotely.com"],
    ["Global Services Group", "globaljobs.com"],
    ["Acme", "bit.ly"],
    ["Blue Sky", "bk.rw"],
    ["Kigali", "k.rw"],
    ["", "acme.org"],
  ])("doesn't take %s and %s as the same", (company, domain) => {
    expect(resembles(company, domain)).toBe(false);
  });
});

describe("employerSite", () => {
  const posting = { company: "Acme Relief", url: "https://reliefweb.int/job/123", description: "We are hiring." };

  it("goes by the address to write to first, free mail aside", () => {
    expect(employerSite({ ...posting, description: "Send your CV to jobs@hr.acmerelief.org or acme@gmail.com." })).toEqual({ site: "https://acmerelief.org", from: "email" });
    expect(employerSite({ ...posting, description: "Send your CV to acme.relief@gmail.com." })).toEqual({ site: "", from: null });
    // A recruiter's address is still who the application goes to.
    expect(employerSite({ ...posting, description: "Write to apply@talentfirm.co.ke." })).toEqual({ site: "https://talentfirm.co.ke", from: "email" });
  });

  it("takes a link only when it looks like the employer's own", () => {
    expect(employerSite({ ...posting, description: "More at https://www.acmerelief.org/about and https://bit.ly/x." })).toEqual({ site: "https://acmerelief.org", from: "link" });
    expect(employerSite({ ...posting, url: "https://careers.acmerelief.org/jobs/7" })).toEqual({ site: "https://acmerelief.org", from: "posting" });
    expect(employerSite(posting)).toEqual({ site: "", from: null });
    expect(employerSite({ ...posting, url: "https://www.linkedin.com/company/acme-relief" })).toEqual({ site: "", from: null });
    expect(employerSite({ ...posting, url: "https://boards.greenhouse.io/acmerelief/jobs/1" })).toEqual({ site: "", from: null });
  });
});
