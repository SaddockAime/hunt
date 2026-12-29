// Characters a reader never sees. PostgreSQL refuses NUL, in jsonb ("\u0000
// cannot be converted to text") and in text columns alike, and a model can put
// one in its answer (public issue 127). The others can mark a text as copied
// from a program, so nothing keeps them where no script or emoji needs them.
// A watermark in which words a model chose isn't one of these, and stays.

/** Never needed: soft hyphen, zero width space, word joiner, invisible operators, byte order mark, fillers and the like. */
const INVISIBLE = /[\u0000\u00ad\u034f\u115f\u1160\u180e\u200b\u2060-\u2064\u206a-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb]/g;
/** Tag characters, except where they spell a flag, after U+1F3F4. */
const TAGS = /(?<!\u{1f3f4}[\u{e0020}-\u{e007f}]{0,6})[\u{e0000}-\u{e007f}]/gu;
/** Joiners where nothing joins: other scripts and emoji need them. */
const STRAY_JOINERS = /(?<=^|[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}\p{P}\p{Z}\n\t])[\u200c\u200d]+/gu;
/** Variation selectors after a letter or a space: emoji and Chinese characters need them. */
const STRAY_SELECTORS = /(?<=[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Z}\n\t])[\ufe00-\ufe0f\u{e0100}-\u{e01ef}]+/gu;
/** Text direction marks, needed only beside right-to-left letters. */
const DIRECTION = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const RIGHT_TO_LEFT = /(?=\p{L})[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

function visible(text: string): string {
  const out = text.replace(INVISIBLE, "").replace(TAGS, "").replace(STRAY_JOINERS, "").replace(STRAY_SELECTORS, "");
  return RIGHT_TO_LEFT.test(out) ? out : out.replace(DIRECTION, "");
}

/** `value` with hidden characters left out of its strings, in arrays and plain objects too; keys are left alone. */
export function withoutHidden<T>(value: T): T;
export function withoutHidden(value: unknown): unknown {
  if (typeof value === "string") return visible(value);
  if (Array.isArray(value)) return value.map(withoutHidden);
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutHidden(item)]));
  }
  return value;
}
