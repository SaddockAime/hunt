#!/usr/bin/env node
// Which tests can a change reach? (DEVELOPMENT.md → "Only the tests a change can reach".)
//
//   node scripts/affected.mjs plan <base> [head]     what to run for the commits base..head
//   node scripts/affected.mjs plan --files a b …     the same, for these files
//   node scripts/affected.mjs plan --full            everything
//   node scripts/affected.mjs specs [base]           the browser specs for what differs from base (HEAD)
//   node scripts/affected.mjs routes-write <files>   e2e/routes.json from a recorded run
//   node scripts/affected.mjs routes-check <files>   is e2e/routes.json still true?
//
// It follows imports from each screen (a page or a route under src/app) to
// every file that screen is made of. A changed file reaches the screens made
// of it, and those reach the browser specs that visited them when
// e2e/routes.json was recorded. Whatever it can't place runs everything: the
// answer is "all" unless there's a reason for less.
//
// No packages: it runs before anything is installed.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROUTES_FILE = "e2e/routes.json";
/** More specs than this and a single job is no quicker than the three side by side. */
const MOST_SPECS_IN_ONE_JOB = 15;

/** Changes that can reach any test: what everything is built from, and the tests' own machinery. */
const EVERYTHING = [
  /^package\.json$/,
  /^yarn\.lock$/,
  /^\.yarnrc\.yml$/,
  /^\.yarn\//,
  /^tsconfig\.json$/,
  /^next\.config\.ts$/,
  /^postcss\.config\.mjs$/,
  /^vitest\.config\.mts$/,
  /^prisma\//,
  /^prisma7\.config\.ts$/,
  /^src\/test\//,
  /^\.github\/workflows\/ci\.yml$/,
  /^\.github\/scripts\//,
  /^scripts\/affected\.mjs$/,
];
/** Changes that can reach any browser test, and no unit test. */
const EVERY_BROWSER_TEST = [/^playwright\.config\.ts$/, /^public\//, /^e2e\/(?!.*\.spec\.ts$|routes\.json$)/];
/** Changes no test here covers: the guides, how hunt is installed, and the recorded screens, which choose tests. */
const NOTHING = [
  /^e2e\/routes\.json$/,
  /\.md$/,
  /^docs\//,
  /^docker\//,
  /^Dockerfile/,
  /^compose[^/]*\.yml$/,
  /^hunt\.sh$/,
  /^scripts\//,
  /^\.github\//,
  /^\.env\.example$/,
  /^\.(gitignore|dockerignore|editorconfig|prettierrc|prettierignore|nvmrc)/,
  /^(LICENSE|NOTICE)$/,
  /^knip\.json$/,
  /^eslint\.config\./,
];
const isTest = (file) => /\.test\.(ts|tsx|mts)$/.test(file);
const isCode = (file) => /\.(ts|tsx|mts|mjs|js)$/.test(file);
const matches = (patterns, file) => patterns.some((pattern) => pattern.test(file));

// ── The import graph ─────────────────────────────────────────────────────────

function walk(root, dir, out = []) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "generated") walk(root, path, out);
    } else out.push(path);
  }
  return out;
}

const IMPORTS = [
  /(?:^|[^.\w])(?:import|export)\s+(?:type\s+)?[^'"`;]*?\bfrom\s*["']([^"']+)["']/g,
  /(?:^|[^.\w])import\s*["']([^"']+)["']/g,
  /(?:^|[^.\w])(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g,
];
const ENDINGS = ["", ".ts", ".tsx", ".mts", ".mjs", ".js", ".json", ".css", "/index.ts", "/index.tsx"];

/** Every file under src, with the files of this repository it imports. Reading too much as an import only widens the answer. */
export function importGraph(root) {
  const files = new Set(walk(root, "src"));
  const graph = new Map();
  for (const file of files) {
    const imports = new Set();
    if (isCode(file)) {
      const text = readFileSync(join(root, file), "utf8");
      for (const pattern of IMPORTS) {
        for (const [, name] of text.matchAll(pattern)) {
          const base = name.startsWith("@/") ? posix.join("src", name.slice(2)) : name.startsWith(".") ? posix.join(posix.dirname(file), name) : null;
          if (!base) continue;
          const found = ENDINGS.map((ending) => base + ending).find((candidate) => files.has(candidate));
          if (found) imports.add(found);
        }
      }
    }
    graph.set(file, imports);
  }
  return graph;
}

function closure(graph, entries) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || !graph.has(file)) continue;
    seen.add(file);
    queue.push(...graph.get(file));
  }
  return seen;
}

// ── Screens ──────────────────────────────────────────────────────────────────

/** Next.js's files that wrap or stand in for a page: part of every screen at or below their folder. */
const AROUND_A_PAGE = /^(layout|template|loading|error|not-found|default|global-error|forbidden|unauthorized)\.(ts|tsx)$/;
const A_SCREEN = /^(page\.tsx|route\.ts|route\.tsx)$/;

/** "src/app/(app)/applications/[id]/page.tsx" → "/applications/[id]". */
function routeOf(file) {
  const parts = posix
    .dirname(file)
    .split("/")
    .slice(2)
    .filter((part) => !/^\(.*\)$/.test(part) && !part.startsWith("@"));
  return `/${parts.join("/")}`;
}

/**
 * Each screen with the files it's made of. Files under src/app that are
 * neither a screen nor imported by one (the manifest, icons, robots) are
 * served on their own and go to `loose`, as do the two files that run for
 * every request or at start-up.
 */
export function screens(graph) {
  const appFiles = [...graph.keys()].filter((file) => file.startsWith("src/app/") && !isTest(file));
  const around = appFiles.filter((file) => AROUND_A_PAGE.test(posix.basename(file)));
  const made = new Map();
  for (const file of appFiles.filter((candidate) => A_SCREEN.test(posix.basename(candidate)))) {
    const dir = posix.dirname(file);
    const wrappers = around.filter((wrapper) => dir === posix.dirname(wrapper) || dir.startsWith(`${posix.dirname(wrapper)}/`));
    const route = routeOf(file);
    made.set(route, new Set([...(made.get(route) ?? []), ...closure(graph, [file, ...wrappers])]));
  }
  const placed = new Set([...made.values()].flatMap((files) => [...files]));
  const loose = new Set(appFiles.filter((file) => !placed.has(file)));
  for (const file of ["src/proxy.ts", "src/middleware.ts", "src/instrumentation.ts"]) if (graph.has(file)) loose.add(file);
  // What only the request filter imports runs on every request too.
  for (const file of closure(graph, ["src/proxy.ts", "src/middleware.ts"])) if (!placed.has(file)) loose.add(file);
  return { made, loose };
}

/** "/applications/abc123" → "/applications/[id]", or null when no screen answers to it. */
export function routeFor(path, routes) {
  const clean = path.replace(/\/+$/, "") || "/";
  if (routes.includes(clean)) return clean;
  const candidates = routes
    .filter((route) => route.includes("["))
    .map((route) => {
      const pattern = route
        .split("/")
        .map((part) => (/^\[\[\.\.\..*\]\]$/.test(part) ? "?.*" : /^\[\.\.\..*\]$/.test(part) ? ".+" : /^\[.*\]$/.test(part) ? "[^/]+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
        .join("/");
      return { route, pattern: new RegExp(`^${pattern}$`) };
    })
    .filter(({ pattern }) => pattern.test(clean));
  // The most exact one: the fewest blanks, then the longest.
  candidates.sort((a, b) => a.route.split("[").length - b.route.split("[").length || b.route.length - a.route.length);
  return candidates[0]?.route ?? null;
}

// ── The plan ─────────────────────────────────────────────────────────────────

/**
 * What to run for these changed files.
 *
 *   unit   "all" (with coverage) | "related" (unitFiles' tests) | "none"
 *   e2e    "all" | "some" (specs, and the smoke set of the rest) | "none"
 *
 * `versionOnly`: package.json changed in nothing but its version.
 */
export function plan({ root, changed, full = false, versionOnly = false, exists = (file) => existsSync(join(root, file)) }) {
  const reasons = [];
  const specsThere = readdirSync(join(root, "e2e"))
    .filter((name) => name.endsWith(".spec.ts"))
    .map((name) => `e2e/${name}`)
    .sort();
  const everything = (why) => ({ unit: "all", unitFiles: [], e2e: "all", specs: [], reasons: [why] });
  if (full) return everything("A full run was asked for.");
  if (!changed.length) return everything("No list of changed files: everything, to be safe.");

  const graph = importGraph(root);
  const { made, loose } = screens(graph);
  const recorded = existsSync(join(root, ROUTES_FILE)) ? JSON.parse(readFileSync(join(root, ROUTES_FILE), "utf8")).specs : {};

  let unit = "none";
  let e2e = "none";
  const unitFiles = new Set();
  const specs = new Set();
  const routes = new Set();
  const all = (kind, why) => {
    if (kind !== "unit" && e2e !== "all") reasons.push(`Every browser test: ${why}`);
    if (kind !== "e2e" && unit !== "all") reasons.push(`Every unit test: ${why}`);
    if (kind !== "unit") e2e = "all";
    if (kind !== "e2e") unit = "all";
  };

  for (const file of changed) {
    if (file === "package.json" && versionOnly) continue;
    if (matches(EVERYTHING, file)) all("both", `${file} is part of what every test is built on.`);
    else if (matches(EVERY_BROWSER_TEST, file)) all("e2e", `${file} is shared by all of them.`);
    else if (/^e2e\/.*\.spec\.ts$/.test(file)) {
      if (exists(file)) specs.add(file);
    } else if (file.startsWith("src/")) {
      if (isTest(file)) {
        if (exists(file)) unitFiles.add(file);
        continue;
      }
      // Styles and other files that aren't code: the unit tests' graph doesn't follow them all.
      if (!isCode(file)) all("unit", `${file} isn't code the test runner can follow.`);
      else if (exists(file)) unitFiles.add(file);

      if (loose.has(file)) all("e2e", `${file} runs for every request, at start-up, or is served on its own.`);
      else if (!graph.has(file)) {
        // Deleted. What imported it changed too, and is placed on its own; a deleted screen is covered by its specs' smoke set.
        continue;
      } else {
        const reached = [...made].filter(([, files]) => files.has(file)).map(([route]) => route);
        if (!reached.length) all("e2e", `no screen is known to use ${file}.`);
        else for (const route of reached) routes.add(route);
      }
    } else if (matches(NOTHING, file)) continue;
    else all("both", `${file} isn't a kind of file this script knows.`);
  }
  if (unit !== "all" && unitFiles.size) unit = "related";

  if (e2e !== "all") {
    if (routes.size === made.size) all("e2e", "the change is part of every screen.");
    // A screen no spec visits from the browser, such as the pages hunt prints to PDF itself: nobody knows which specs cover it.
    const seen = new Set(Object.values(recorded).flat());
    const unseen = [...routes].filter((route) => !seen.has(route)).sort();
    if (routes.size !== made.size && unseen.length) all("e2e", `no spec is recorded as visiting ${unseen.slice(0, 4).join(", ")}${unseen.length > 4 ? ", …" : ""}.`);
    for (const spec of specsThere) {
      if (e2e === "all") break;
      if (specs.has(spec) || !routes.size) continue;
      const visited = recorded[spec];
      if (!visited) all("e2e", `${spec} has no recorded screens in ${ROUTES_FILE} (scripts/e2e.sh --record).`);
      else if (visited.some((route) => routes.has(route))) specs.add(spec);
    }
    if (e2e !== "all" && specs.size > MOST_SPECS_IN_ONE_JOB) all("e2e", `${specs.size} of ${specsThere.length} spec files are reached.`);
    if (e2e !== "all" && (specs.size || routes.size)) {
      e2e = "some";
      reasons.push(
        routes.size
          ? `Browser tests: ${specs.size} spec file${specs.size === 1 ? "" : "s"} for ${routes.size} of ${made.size} screens (${[...routes].sort().slice(0, 8).join(", ")}${routes.size > 8 ? ", …" : ""}), and the smoke set of the rest.`
          : `Browser tests: the ${specs.size} changed spec file${specs.size === 1 ? "" : "s"}, and the smoke set of the rest.`,
      );
    }
  }
  if (unit === "related") reasons.push(`Unit tests: those that ${unitFiles.size} changed file${unitFiles.size === 1 ? "" : "s"} reach, without the coverage thresholds.`);
  if (unit === "none") reasons.push("Unit tests: none; nothing they cover changed.");
  if (e2e === "none") reasons.push("Browser tests: none; nothing they cover changed.");

  const chosen = e2e === "some" ? [...specs].sort() : [];
  return {
    unit,
    unitFiles: unit === "related" ? [...unitFiles].sort() : [],
    e2e,
    specs: chosen,
    // The smoke set runs on the spec files that aren't run whole.
    rest: e2e === "some" ? specsThere.filter((spec) => !specs.has(spec)) : [],
    reasons,
  };
}

// ── What each spec visited ───────────────────────────────────────────────────

/** Paths a spec names itself ("/api/export" in a request, a goto): the recorder can't see requests made outside a page. */
function namedPaths(root, spec) {
  const text = readFileSync(join(root, spec), "utf8");
  return [...text.matchAll(/["'`](\/[A-Za-z0-9_\-./[\]]*)/g)].map(([, path]) => path);
}

function visited(root, files) {
  const graph = importGraph(root);
  const routes = [...screens(graph).made.keys()];
  const bySpec = new Map();
  for (const file of files) {
    for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
      const { spec, paths } = JSON.parse(line);
      const seen = bySpec.get(spec) ?? new Set();
      for (const path of [...paths, ...namedPaths(root, spec)]) {
        const route = routeFor(path, routes);
        if (route) seen.add(route);
      }
      bySpec.set(spec, seen);
    }
  }
  return bySpec;
}

function routesWrite(root, files) {
  const bySpec = visited(root, files);
  // A recording is of every spec. One that wrote nothing was skipped whole (the screenshots, taken on request): it visits nothing.
  for (const name of readdirSync(join(root, "e2e"))) if (name.endsWith(".spec.ts") && !bySpec.has(`e2e/${name}`)) bySpec.set(`e2e/${name}`, new Set());
  const specs = Object.fromEntries([...bySpec].sort(([a], [b]) => a.localeCompare(b)).map(([spec, routes]) => [spec, [...routes].sort()]));
  const note = "Which screens each browser spec visits, recorded by `scripts/e2e.sh --record`. scripts/affected.mjs reads it to run only the specs a change can reach. Don't edit by hand.";
  writeFileSync(join(root, ROUTES_FILE), `${JSON.stringify({ note, specs }, null, 2)}\n`);
  console.log(`${ROUTES_FILE}: ${Object.keys(specs).length} spec files.`);
}

/** A spec that visits a screen the file doesn't list would be skipped when that screen changes. */
function routesCheck(root, files) {
  const recorded = existsSync(join(root, ROUTES_FILE)) ? JSON.parse(readFileSync(join(root, ROUTES_FILE), "utf8")).specs : {};
  const missing = [];
  for (const [spec, routes] of visited(root, files)) {
    const unlisted = [...routes].filter((route) => !(recorded[spec] ?? []).includes(route)).sort();
    if (unlisted.length) missing.push(`${spec}: ${unlisted.join(", ")}`);
  }
  if (!missing.length) return console.log(`${ROUTES_FILE} lists every screen these specs visited.`);
  console.error(`${ROUTES_FILE} is out of date. These specs visited screens it doesn't list:\n  ${missing.join("\n  ")}\nRecord it again: scripts/e2e.sh --record`);
  process.exitCode = 1;
}

// ── From the command line ────────────────────────────────────────────────────

/** The files that differ between two commits; without `head`, between `base` and the files as they are now, new ones included. */
function changedBetween(root, base, head) {
  if (!base || /^0+$/.test(base)) return [];
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  try {
    if (head) return git("diff", "--name-only", "--no-renames", base, head);
    return [...new Set([...git("diff", "--name-only", "--no-renames", base), ...git("ls-files", "--others", "--exclude-standard")])];
  } catch {
    // The commit before isn't here (a rewritten branch): no list, so everything.
    return [];
  }
}

/** Whether package.json differs in its version alone, as for a release: no test can tell. */
function onlyVersionChanged(root, base, head) {
  const rest = (text) => JSON.stringify({ ...JSON.parse(text), version: undefined });
  const at = (commit) => rest(execFileSync("git", ["show", `${commit}:package.json`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  try {
    return at(base) === (head ? at(head) : rest(readFileSync(join(root, "package.json"), "utf8")));
  } catch {
    return false;
  }
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const [command, ...rest] = process.argv.slice(2);
  if (command === "routes-write") return routesWrite(root, rest);
  if (command === "routes-check") return routesCheck(root, rest);
  if (command === "specs") {
    // For scripts/e2e.sh --affected: "all", "none", or the spec files and the rest, on two lines.
    const base = rest[0] ?? "HEAD";
    const result = plan({ root, changed: changedBetween(root, base), versionOnly: onlyVersionChanged(root, base) });
    for (const reason of result.reasons) console.error(reason);
    console.log(result.e2e === "some" ? `${result.specs.join(" ")}\n${result.rest.join(" ")}` : result.e2e);
    return;
  }
  if (command !== "plan") {
    console.error("Usage: node scripts/affected.mjs plan <base> [head] | plan --files … | plan --full | specs [base] | routes-write <files> | routes-check <files>");
    process.exitCode = 2;
    return;
  }
  const full = rest[0] === "--full";
  const changed = full ? [] : rest[0] === "--files" ? rest.slice(1).map((file) => relative(root, resolve(file)).split("\\").join("/")) : changedBetween(root, rest[0], rest[1]);
  const versionOnly = !full && rest[0] !== "--files" && onlyVersionChanged(root, rest[0], rest[1]);
  const result = plan({ root, changed, full, versionOnly });
  console.log(JSON.stringify({ changed: changed.length, ...result }, null, 2));
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      [`unit=${result.unit}`, `unit_files=${result.unitFiles.join(" ")}`, `e2e=${result.e2e}`, `specs=${result.specs.join(" ")}`, `rest=${(result.rest ?? []).join(" ")}`].join("\n") + "\n",
    );
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### What this run tests\n\n${result.reasons.map((reason) => `- ${reason}`).join("\n")}\n`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
