import { headingOf } from "./resume-headings";

// A PDF resume's text in the order a person reads it (hunt). A PDF holds
// pieces of text at places on a page, not lines or paragraphs, so read in the
// file's order a two-column resume comes out shuffled. Here the pieces are put
// back together by where they are: a sidebar is read after the main column,
// pieces on one line are joined ("|" where there's a wide gap, as between a
// company and its dates), wrapped lines become one again, and a blank line
// marks a new block. Pure, for the tests and the server.

/** One piece of text on a page, from the bottom-left corner. */
export type Piece = { text: string; x: number; y: number; width: number; size: number };
/** A link over part of a page: where it points and the box it covers. */
type PageLink = { url: string; box: [number, number, number, number] };
export type Page = { width: number; pieces: Piece[]; links: PageLink[] };

type Line = { text: string; x: number; right: number; y: number; size: number; page: number; textX: number; link: string };

const BULLET = /^\s*(?:[-*•·▪◦●‣–✓✔→➢❖■◆]|\d{1,2}[.)])\s+/u;
/** "Tech Skills: …", "Backend: …": a new thing, never the rest of the line before. */
const LABELLED = /^\p{Lu}[\p{L} &/]{1,30}:\s/u;
/** Lines that stand by themselves: an address to write or go to. */
const CONTACT = /@|https?:\/\/|www\.|linkedin|github|\+\d{7,}/i;

/** The pieces of one column as lines, top to bottom. */
function linesOf(pieces: readonly Piece[], links: readonly PageLink[], page: number): Line[] {
  const sorted = [...pieces].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Piece[][] = [];
  for (const piece of sorted) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - piece.y) <= Math.max(row[0].size, piece.size) * 0.45) row.push(piece);
    else rows.push([piece]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let text = row[0].text;
    let right = row[0].x + row[0].width;
    let link = "";
    for (const [index, piece] of row.entries()) {
      if (index > 0) {
        const gap = piece.x - right;
        const separator = gap > piece.size * 2.2 ? " | " : gap > piece.size * 0.12 && !text.endsWith(" ") && !piece.text.startsWith(" ") ? " " : "";
        text += separator + piece.text;
        right = Math.max(right, piece.x + piece.width);
      }
      const centre = piece.x + piece.width / 2;
      link ||= links.find(({ box }) => centre >= box[0] - 1 && centre <= box[2] + 1 && piece.y >= box[1] - piece.size / 2 && piece.y <= box[3])?.url ?? "";
    }
    // Where the words start, past a bullet mark drawn as its own piece.
    const textX = BULLET.test(`${row[0].text} `) && row.length > 1 ? row[1].x : row[0].x;
    return { text: text.replace(/[\s​]+/g, " ").trim(), x: row[0].x, right, y: row[0].y, size: Math.max(...row.map((piece) => piece.size)), page, textX, link };
  }).filter((line) => line.text);
}

/**
 * Where a page splits into two columns, or null. A column counts as one only
 * when it has its own headings or contact details: dates set to the right of
 * each job aren't a column.
 */
export function gutterOf(page: Page): number | null {
  const lineCount = (pieces: readonly Piece[]) => new Set(pieces.map((piece) => Math.round(piece.y / 3))).size;
  let best: { at: number; crossing: number; width: number } | null = null;
  let run: { from: number; crossing: number } | null = null;
  for (let x = page.width * 0.22; x <= page.width * 0.78; x += 2) {
    const crossing = page.pieces.filter((piece) => piece.x < x && piece.x + piece.width > x);
    const right = page.pieces.filter((piece) => piece.x >= x);
    // Only a header above the whole second column may cross the gap.
    const top = right.reduce((highest, piece) => Math.max(highest, piece.y), 0);
    const clear = crossing.every((piece) => piece.y > top) && lineCount(right) >= 4 && lineCount(page.pieces.filter((piece) => piece.x + piece.width <= x)) >= 4;
    if (!clear) {
      run = null;
      continue;
    }
    if (!run || run.crossing !== crossing.length) run = { from: x, crossing: crossing.length };
    const width = x - run.from;
    if (!best || crossing.length < best.crossing || (crossing.length === best.crossing && width > best.width)) best = { at: run.from + width / 2, crossing: crossing.length, width };
  }
  if (!best || best.width < 6) return null;
  const at = best.at;
  const headed = (pieces: readonly Piece[]) => linesOf(pieces, [], 0).some((line) => headingOf(line.text) !== null || CONTACT.test(line.text));
  return headed(page.pieces.filter((piece) => piece.x >= at)) && headed(page.pieces.filter((piece) => piece.x + piece.width <= at)) ? at : null;
}

/** The first word's width, guessed from the line's own letters. */
const firstWordWidth = (line: Line) => ((line.right - line.x) / Math.max(1, line.text.length)) * (line.text.split(" ")[0]?.length ?? 0);

/** Whether `next` is the rest of `line`, which ran out of room. */
function wraps(line: Line, next: Line, columnRight: number): boolean {
  if (next.page !== line.page || Math.abs(next.size - line.size) > 1 || line.y - next.y > line.size * 1.7) return false;
  if (BULLET.test(next.text) || LABELLED.test(next.text) || headingOf(next.text) || headingOf(line.text)) return false;
  const bulleted = BULLET.test(line.text) || line.textX > line.x;
  // Under a bullet, a line indented to the bullet's words is the bullet going on.
  if (bulleted && Math.abs(next.x - line.textX) < 4 && !next.text.includes(" | ")) return true;
  if (line.text.includes(" | ") || next.text.includes(" | ") || CONTACT.test(line.text) || CONTACT.test(next.text)) return false;
  return Math.abs(next.x - line.textX) < 4 && !/[.!?:;]$/.test(line.text) && line.right + line.size * 0.3 + firstWordWidth(next) > columnRight;
}

/** A column's lines with wraps undone and blank lines between blocks. */
function joined(lines: readonly Line[]): string[] {
  const rightOf = new Map<number, number>();
  for (const line of lines) rightOf.set(line.page, Math.max(rightOf.get(line.page) ?? 0, line.right));
  const out: { text: string; last: Line }[] = [];
  for (const line of lines) {
    const previous = out.at(-1);
    // A link too long for its line: the rest of it, with no space between.
    if (previous && line.link && previous.last.link === line.link && previous.last.page === line.page && previous.last.y - line.y <= line.size * 1.7 && !line.text.includes(" ")) {
      previous.text += line.text;
      previous.last = { ...line, textX: previous.last.textX, x: previous.last.x };
      continue;
    }
    if (previous && wraps(previous.last, line, rightOf.get(line.page)!)) {
      previous.text += ` ${line.text}`;
      // Further wraps line up with the same words.
      previous.last = { ...line, x: previous.last.x, textX: previous.last.textX, text: previous.text };
      continue;
    }
    if (previous && (previous.last.page !== line.page || previous.last.y - line.y > Math.max(previous.last.size, line.size) * 1.7)) out.push({ text: "", last: previous.last });
    out.push({ text: line.text, last: line });
  }
  return out.map((entry) => entry.text);
}

/** The heading over every link's address: the reading takes the profile links from it, and nothing else. */
export const LINK_LIST = "All links";

/** The pages' text, the main column first, then a sidebar; then every link's address. */
export function layoutText(pages: readonly Page[]): string {
  const header: Line[] = [];
  const main: Line[] = [];
  const side: Line[] = [];
  let gutter: number | null = null;
  let mainOnLeft = true;
  for (const [index, page] of pages.entries()) {
    const found = gutterOf(page);
    if (found !== null && gutter === null) {
      gutter = found;
      // The wider column is the main one.
      mainOnLeft = found >= page.width / 2;
    }
    // A later page with text across the gap has one column.
    const at = found ?? (gutter !== null && page.pieces.every((piece) => piece.x >= gutter! || piece.x + piece.width <= gutter!) ? gutter : null);
    if (at === null) {
      main.push(...linesOf(page.pieces, page.links, index));
      continue;
    }
    const left = page.pieces.filter((piece) => piece.x + piece.width <= at);
    const right = page.pieces.filter((piece) => piece.x >= at);
    header.push(...linesOf(page.pieces.filter((piece) => piece.x < at && piece.x + piece.width > at), page.links, index));
    main.push(...linesOf(mainOnLeft ? left : right, page.links, index));
    side.push(...linesOf(mainOnLeft ? right : left, page.links, index));
  }
  const text = [header, main, side].filter((column) => column.length > 0).map((column) => joined(column).join("\n"));
  const urls = [...new Set(pages.flatMap((page) => page.links.map((link) => link.url)))].filter((url) => /^https?:\/\//i.test(url));
  if (urls.length > 0) text.push([LINK_LIST, ...urls].join("\n"));
  return text.join("\n\n");
}

/** A PDF file's pages as pieces of text and links. */
export async function pdfPages(bytes: Uint8Array): Promise<Page[]> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const pages: Page[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const [content, annotations] = await Promise.all([page.getTextContent(), page.getAnnotations()]);
    pages.push({
      width: page.view[2] - page.view[0],
      pieces: content.items.flatMap((item) =>
        "str" in item && item.str.replace(/[\s​]/g, "") ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, size: item.height || Math.abs(item.transform[3]) }] : [],
      ),
      links: annotations.flatMap((annotation) => (typeof annotation.url === "string" ? [{ url: annotation.url, box: annotation.rect as PageLink["box"] }] : [])),
    });
  }
  return pages;
}
