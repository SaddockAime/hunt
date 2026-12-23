// hunt: the job sites autopilot fills in forms on, and nowhere else. Each is an applicant tracking
// system whose application page is public, needs no account, and has a form of known shape. Any other
// site, and any page of these that asks for a sign-in or shows a robot check, is left to the user.

import type { PageSnapshot } from "./snapshot";

/** A detail of the user's that a form asks for. */
export type FieldKey =
  | "firstName"
  | "lastName"
  | "fullName"
  | "email"
  | "phone"
  | "country"
  | "location"
  | "linkedin"
  | "website"
  | "github"
  | "currentCompany"
  | "resume"
  | "coverLetterFile"
  | "coverLetterText";

export type Adapter = {
  id: "greenhouse" | "lever" | "ashby" | "workable" | "recruitee" | "teamtailor";
  name: string;
  /** Its hosts; "*.recruitee.com" for every company's own name there. */
  hosts: readonly string[];
  /** The page with the form, from the posting's address on the site; null when it isn't one of its postings. */
  applyUrl: (url: URL) => string | null;
  /** The site's own names for its fields (the control's name or id). */
  names: Partial<Record<FieldKey, readonly string[]>>;
  /** Whether the page after Submit is the site's thank-you page. */
  confirmed: (url: URL, text: string) => boolean;
  /** Whether a page on a company's own address, where the site sent the form, is still the site's form: told by its own field names. */
  ownDomain?: (page: PageSnapshot) => boolean;
};

/** Whether the host is one of the adapter's. */
export const onSite = (adapter: Adapter, host: string) =>
  adapter.hosts.some((listed) => listed === host || (listed.startsWith("*.") && host.endsWith(listed.slice(1))));

const hasField = (page: PageSnapshot, name: string) => page.controls.some((control) => control.name === name);

const THANKS = /thank(s| you) for (applying|your (application|interest))|application (has been |was )?(successfully )?(submitted|received)/i;

const segments = (url: URL) => url.pathname.split("/").filter(Boolean);

const ADAPTERS: readonly Adapter[] = [
  {
    id: "greenhouse",
    name: "Greenhouse",
    hosts: ["boards.greenhouse.io", "job-boards.greenhouse.io", "job-boards.eu.greenhouse.io"],
    // boards.greenhouse.io/<company>/jobs/<id>, or its form's own page, which is the one opened: a
    // company with a careers site of its own sends the posting's page there, with the form in a frame.
    // boards.greenhouse.io asks programs to keep out of /embed/, so the form opens on job-boards.
    applyUrl: (url) => {
      const [company, jobs, id] = segments(url);
      const embed = company === "embed" && jobs === "job_app";
      const board = embed ? url.searchParams.get("for") : company;
      const job = embed ? url.searchParams.get("token") : jobs === "jobs" ? id : null;
      if (!board || !/^[\w-]+$/.test(board) || !/^\d+$/.test(job ?? "")) return null;
      const host = url.hostname === "job-boards.eu.greenhouse.io" ? url.hostname : "job-boards.greenhouse.io";
      return `https://${host}/embed/job_app?for=${board}&token=${job}`;
    },
    names: {
      firstName: ["first_name", "job_application[first_name]"],
      lastName: ["last_name", "job_application[last_name]"],
      email: ["email", "job_application[email]"],
      phone: ["phone", "job_application[phone]"],
      country: ["country"],
      location: ["candidate-location", "job_application[location]"],
      resume: ["resume", "job_application[resume]"],
      coverLetterFile: ["cover_letter", "job_application[cover_letter]"],
      coverLetterText: ["cover_letter_text", "job_application[cover_letter_text]"],
    },
    confirmed: (url, text) => /\/confirmation\b/.test(url.pathname) || THANKS.test(text),
  },
  {
    id: "lever",
    name: "Lever",
    hosts: ["jobs.lever.co", "jobs.eu.lever.co"],
    // jobs.lever.co/<company>/<id>, whose form is at …/apply.
    applyUrl: (url) => {
      const [company, id] = segments(url);
      return company && /^[0-9a-f-]{36}$/i.test(id ?? "") ? `${url.origin}/${company}/${id}/apply` : null;
    },
    names: {
      fullName: ["name"],
      email: ["email"],
      phone: ["phone"],
      location: ["location"],
      currentCompany: ["org"],
      linkedin: ["urls[LinkedIn]"],
      github: ["urls[GitHub]"],
      website: ["urls[Portfolio]", "urls[Other]"],
      resume: ["resume"],
      coverLetterText: ["comments"],
    },
    confirmed: (url, text) => /\/thanks\/?$/.test(url.pathname) || THANKS.test(text),
  },
  {
    id: "ashby",
    name: "Ashby",
    hosts: ["jobs.ashbyhq.com"],
    // jobs.ashbyhq.com/<company>/<id>, whose form is at …/application.
    applyUrl: (url) => {
      const [company, id] = segments(url);
      return company && /^[0-9a-f-]{36}$/i.test(id ?? "") ? `${url.origin}/${company}/${id}/application` : null;
    },
    names: {
      fullName: ["_systemfield_name"],
      email: ["_systemfield_email"],
      phone: ["_systemfield_phone"],
      location: ["_systemfield_location"],
      resume: ["_systemfield_resume"],
      coverLetterFile: ["_systemfield_cover_letter"],
    },
    confirmed: (_url, text) => THANKS.test(text),
  },
  {
    id: "workable",
    name: "Workable",
    hosts: ["apply.workable.com"],
    // apply.workable.com/<company>/j/<id>, whose form is at …/apply/.
    applyUrl: (url) => {
      const [company, j, id] = segments(url);
      return company && j === "j" && /^[0-9A-F]{6,12}$/i.test(id ?? "") ? `${url.origin}/${company}/j/${id}/apply/` : null;
    },
    names: {
      firstName: ["firstname"],
      lastName: ["lastname"],
      email: ["email"],
      phone: ["phone"],
      location: ["address"],
      resume: ["resume"],
      coverLetterText: ["cover_letter"],
    },
    confirmed: (_url, text) => THANKS.test(text),
  },
  {
    id: "recruitee",
    name: "Recruitee",
    hosts: ["*.recruitee.com"],
    // <company>.recruitee.com/o/<offer>, whose form is at …/c/new; a company with an address of its own is sent there.
    applyUrl: (url) => {
      const [o, offer] = segments(url);
      return o === "o" && /^[\w-]+$/.test(offer ?? "") ? `${url.origin}/o/${offer}/c/new` : null;
    },
    names: {
      fullName: ["candidate.name"],
      email: ["candidate.email"],
      phone: ["candidate.phone"],
      resume: ["candidate.cv"],
      coverLetterFile: ["candidate.coverLetterFile"],
    },
    confirmed: (_url, text) => THANKS.test(text),
    ownDomain: (page) => hasField(page, "candidate.email") && hasField(page, "candidate.cv"),
  },
  {
    id: "teamtailor",
    name: "Teamtailor",
    hosts: ["*.teamtailor.com"],
    // <company>.teamtailor.com/jobs/<id>-<title>, whose form is at …/applications/new; a company with an address of its own is sent there.
    applyUrl: (url) => {
      const [jobs, job, applications] = segments(url);
      if (jobs !== "jobs" || !/^\d+(-[^/]*)?$/.test(job ?? "") || (applications && applications !== "applications")) return null;
      return `${url.origin}/jobs/${job}/applications/new`;
    },
    names: {
      firstName: ["candidate[first_name]"],
      lastName: ["candidate[last_name]"],
      email: ["candidate[email]"],
      phone: ["candidate[phone]"],
      resume: ["candidate_resume_remote_url"],
    },
    confirmed: (_url, text) => THANKS.test(text),
    ownDomain: (page) => hasField(page, "candidate[email]") && page.controls.some((control) => control.id === "candidate_resume_remote_url"),
  },
];

/** The site names, for "Autopilot only fills in forms on Greenhouse, Lever, …". */
export const ADAPTER_NAMES = ADAPTERS.map((adapter) => adapter.name);

/** The adapter for a page's address, with its form's address; null for any other site. */
export function adapterFor(address: string): { adapter: Adapter; applyUrl: string } | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const adapter = ADAPTERS.find((entry) => onSite(entry, url.hostname.toLowerCase()));
  const applyUrl = adapter?.applyUrl(url);
  return adapter && applyUrl ? { adapter, applyUrl } : null;
}
