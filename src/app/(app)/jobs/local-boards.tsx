import { buttonClassName } from "@/components/ui/button";

// Job sites hunt may not search for people without their written permission.
// hunt only links to them: nothing is asked of these sites until the person
// follows a link.

/** By country code. `site` is searched with a web search limited to it; `page` is opened as it is. */
const BOARDS: Record<string, readonly ({ name: string } & ({ site: string } | { page: string }))[]> = {
  rw: [
    { name: "JobInRwanda", site: "jobinrwanda.com" },
    { name: "Great Rwanda Jobs", site: "greatrwandajobs.com" },
    { name: "Public service (MIFOTRA)", page: "https://recruitment.mifotra.gov.rw" },
  ],
};

export function LocalBoards({ country, keywords }: { country: string; keywords: string }) {
  const boards = BOARDS[country];
  if (!boards) return null;
  const words = keywords.trim();
  return (
    <section aria-labelledby="local-boards" className="flex flex-col gap-2">
      <h2 id="local-boards" className="text-field font-medium">
        {words ? `More “${words}” jobs on local sites` : "Local job sites"}
      </h2>
      <ul className="flex flex-wrap gap-2">
        {boards.map((board) => (
          <li key={board.name}>
            <a
              href={"page" in board ? board.page : `https://www.google.com/search?q=${encodeURIComponent(`site:${board.site} ${words || "jobs"}`)}`}
              target="_blank"
              rel="noreferrer"
              className={buttonClassName("secondary", "sm")}
            >
              {board.name}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="text-meta text-muted">These open outside hunt, some through a Google search of that site. Found one? Use “Paste a job” to tailor your CV for it.</p>
    </section>
  );
}
