// hunt: a web address on its own, as someone pastes where the posting goes
// (or shares to hunt from a phone), so the page can be fetched first. Pure:
// the browser and the server both use it.

/** The address when `text` is only a web address (maybe in angle brackets or quotes), else "". */
export function linkOnly(text: string): string {
  const value = text.trim().replace(/^[<"'“‘]+|[>"'”’.,;]+$/g, "");
  if (!/^https?:\/\/\S+$/i.test(value)) return "";
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}

/** The first web address in some text, such as what a phone's Share sends ("Job at Acme https://…"), else "". */
export function firstLink(text: string): string {
  for (const word of text.split(/\s+/)) {
    const found = linkOnly(word);
    if (found) return found;
  }
  return "";
}
