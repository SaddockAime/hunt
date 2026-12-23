import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { app, BrowserWindow, session, type WebContents } from "electron";

// hunt: autopilot's hands on an employer's form, for the server's src/lib/autopilot. The server
// decides everything; here a window opens the page, reads its form, fills in what it's told, and
// presses Submit when it's told to. Lists to pick from are opened, typed into and clicked as a
// person would, through the browser's own input (the DevTools protocol), since they ignore anything else. The window is hidden, and its session keeps nothing on disk, so
// it's never signed in anywhere; it may not download, open other windows, ask for permissions, or
// reach hunt itself. A form left for the user stays open for a while, to show when they ask.

const PARTITION = "autopilot";
const WORLD = 1001;
const LOAD_TIMEOUT_MS = 30_000;
const SETTLE_MS = 2_500;
const KEEP_MS = 30 * 60 * 1000;
const LIST_MS = 1_000;
const PLACES_MS = 6_000;

type Session = { window: BrowserWindow; dir: string; status: number; timer?: ReturnType<typeof setTimeout> };
const sessions = new Map<string, Session>();
let blockedOrigin = "";
let prepared = false;

/** The autopilot session's rules, once. */
function prepare() {
  if (prepared) return;
  prepared = true;
  const autopilot = session.fromPartition(PARTITION);
  autopilot.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  autopilot.setPermissionCheckHandler(() => false);
  autopilot.on("will-download", (event) => event.preventDefault());
  // The page mustn't reach hunt on this computer.
  autopilot.webRequest.onBeforeRequest({ urls: ["*://*/*"] }, (details, callback) => {
    let origin = "";
    try {
      origin = new URL(details.url).origin;
    } catch {
      return callback({ cancel: true });
    }
    callback({ cancel: blockedOrigin !== "" && origin === blockedOrigin });
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms).unref());

// Reads the form, in a world of its own so the page's scripts can't see or change it. Each control
// gets a data-hunt-ref to be found by again; a radio group is one control with its choices.
const READ_FORM = String.raw`(() => {
  window.__huntRef = window.__huntRef || 0;
  const ref = (el) => el.dataset.huntRef || (el.dataset.huntRef = "h" + (++window.__huntRef));
  const words = (el) => (el ? el.textContent || "" : "").replace(/\s+/g, " ").trim();
  const shown = (el) => { const box = el.getBoundingClientRect(); const style = getComputedStyle(el); return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none"; };
  // An upload's own label is often only its button's word, "Attach"; its group says what it's for.
  const groupOf = (el) => (el.type === "file" ? el.closest("[role=group]") : null);
  const labelOf = (el) => {
    const group = groupOf(el);
    const named = group && (words(document.getElementById(group.getAttribute("aria-labelledby") || "")) || (group.getAttribute("aria-label") || "").trim());
    if (named) return named;
    if (el.labels && el.labels.length) return words(el.labels[0]);
    const by = el.getAttribute("aria-labelledby");
    if (by) return by.split(/\s+/).map((id) => words(document.getElementById(id))).join(" ").trim();
    if (el.getAttribute("aria-label")) return el.getAttribute("aria-label").trim();
    const legend = el.closest("fieldset") && el.closest("fieldset").querySelector("legend");
    if (legend) return words(legend);
    return (el.getAttribute("placeholder") || "").trim();
  };
  const groupLabel = (el) => {
    const legend = el.closest("fieldset") && el.closest("fieldset").querySelector("legend");
    if (legend) return words(legend);
    const group = el.closest("[role=radiogroup], [role=group]");
    if (group) return group.getAttribute("aria-label") || words(document.getElementById(group.getAttribute("aria-labelledby") || ""));
    return el.name || "";
  };
  const kindOf = (el) => {
    if (el.tagName === "TEXTAREA") return "textarea";
    if (el.tagName === "SELECT") return "select";
    if (el.getAttribute("role") === "combobox") return "combo";
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (["text", "search", "number"].includes(type)) return "text";
    if (["email", "tel", "url", "radio", "checkbox", "file"].includes(type)) return type;
    return "other";
  };
  // "Email *", or "Email*Required" where the word is only for screen readers.
  const required = (el, label) => el.required || el.getAttribute("aria-required") === "true" || groupOf(el)?.getAttribute("aria-required") === "true" || /\*\s*(required)?\s*$/i.test(label);
  const controls = [];
  const radios = new Map();
  // What a combo shows as picked: its own text, or the choice beside it, as react-select draws it.
  const comboValue = (el) => {
    const box = el.closest('[class*="control"]') || el.parentElement;
    const picked = box ? [...box.querySelectorAll('[class*="single-value"], [class*="singleValue"], [class*="multi-value__label"], [class*="multiValueLabel"]')].map(words).filter(Boolean) : [];
    return picked.length ? picked.join(", ") : String(el.value || "");
  };
  for (const el of document.querySelectorAll("input, select, textarea")) {
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (el.tagName === "INPUT" && ["hidden", "submit", "button", "image", "reset", "password"].includes(type)) continue;
    // A list's helper that only tells the browser it's required is no question of its own.
    if (el.closest("[aria-hidden=true]")) continue;
    const kind = kindOf(el);
    if (kind === "radio") {
      const key = el.name || ref(el);
      const group = radios.get(key) || { ref: ref(el), kind: "radio", name: el.name || "", id: el.id || "", autocomplete: "", label: groupLabel(el), required: false, options: [], value: "", visible: false };
      if (!radios.has(key)) { radios.set(key, group); controls.push(group); }
      group.options.push({ value: ref(el), label: labelOf(el) });
      group.required = group.required || el.required;
      group.visible = group.visible || shown(el);
      if (el.checked) group.value = ref(el);
      continue;
    }
    const label = labelOf(el);
    controls.push({
      ref: ref(el), kind, name: el.name || "", id: el.id || "", autocomplete: el.getAttribute("autocomplete") || "", label, required: required(el, label),
      options: el.tagName === "SELECT" ? [...el.options].map((option) => ({ value: option.value, label: words(option) })) : [],
      value: kind === "file" ? (el.files && el.files.length ? el.files[0].name : "") : kind === "checkbox" ? (el.checked ? "on" : "") : kind === "combo" ? comboValue(el) : String(el.value || ""),
      visible: shown(el),
    });
  }
  // A check the user is shown: an invisible reCAPTCHA, whose badge only says the visit is scored, isn't one.
  const robot = 'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"], iframe[src*="arkoselabs"], iframe[src*="funcaptcha"], iframe[src*="captcha-delivery.com"], .g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey]';
  const onPage = (el) => shown(el) && el.getBoundingClientRect().bottom + window.scrollY > 0;
  const invisible = (el) => Boolean(el.closest(".grecaptcha-badge, [data-size=invisible]")) || /[?&]size=invisible\b/.test(el.getAttribute("src") || "");
  const checkShown = [...document.querySelectorAll(robot)].some((el) => onPage(el) && !invisible(el));
  const submit = document.querySelector('button[type=submit], input[type=submit], #btn-submit, [data-qa="btn-submit"]') || [...document.querySelectorAll("button")].find((button) => /^\s*(submit( application)?|send application|apply)\s*$/i.test(words(button)));
  return {
    url: location.href,
    text: (document.body ? document.body.innerText : "").slice(0, 20000),
    controls: controls.slice(0, 400),
    captcha: checkShown,
    password: Boolean(document.querySelector("input[type=password]")),
    framedForm: controls.length === 0 && Boolean(document.querySelector("iframe")),
    submit: Boolean(submit),
  };
})()`;

// Picks plain choices and ticks boxes with the events forms listen for; boxes are typed into, and
// combos and files done, through the DevTools protocol, below.
const FILL = (fills: unknown) => String.raw`((fills) => {
  for (const fill of fills) {
    const el = document.querySelector('[data-hunt-ref="' + fill.ref + '"]');
    if (!el) continue;
    if (fill.action.kind === "choose" && el.tagName === "SELECT") {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, fill.action.value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (fill.action.kind === "choose") {
      const choice = document.querySelector('[data-hunt-ref="' + fill.action.value + '"]');
      if (choice && !choice.checked) choice.click();
    } else if (fill.action.kind === "check" && !el.checked) {
      el.click();
    }
  }
  return true;
})(${JSON.stringify(fills)})`;

const SUBMIT_BUTTON = String.raw`(() => {
  const words = (el) => (el.textContent || "").replace(/\s+/g, " ").trim();
  const submit = document.querySelector('button[type=submit], input[type=submit], #btn-submit, [data-qa="btn-submit"]') || [...document.querySelectorAll("button")].find((button) => /^\s*(submit( application)?|send application|apply)\s*$/i.test(words(button)));
  if (!submit) return "";
  window.__huntRef = window.__huntRef || 0;
  return submit.dataset.huntRef || (submit.dataset.huntRef = "h" + (++window.__huntRef));
})()`;

// Where to click on a control or on a choice of its open list, scrolled to at once (a page may scroll
// smoothly, which moves it under the pointer); null when it isn't there.
const POINT = (ref: string, choice: number | null) => String.raw`((ref, choice) => {
  const el = document.querySelector('[data-hunt-ref="' + ref + '"]');
  const list = el && document.getElementById(el.getAttribute("aria-controls") || el.getAttribute("aria-owns") || "");
  const target = choice === null ? el : list && list.querySelectorAll("[role=option]")[choice];
  if (!target) return null;
  target.scrollIntoView({ block: "center", behavior: "instant" });
  const box = target.getBoundingClientRect();
  return box.width > 0 && box.height > 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;
})(${JSON.stringify(ref)}, ${JSON.stringify(choice)})`;

// Puts the cursor in a box with what it holds selected, so typing replaces it; false when it isn't there.
const FOCUS = (ref: string) => String.raw`((ref) => {
  const el = document.querySelector('[data-hunt-ref="' + ref + '"]');
  if (!el) return false;
  el.scrollIntoView({ block: "center", behavior: "instant" });
  el.focus();
  if (typeof el.select === "function") el.select();
  return document.activeElement === el;
})(${JSON.stringify(ref)})`;

// A cookie notice in the way of the form: its button that declines all but the necessary cookies,
// marked to be clicked; "" when there's none. Accepting is never chosen for the user.
const COOKIE_DECLINE = String.raw`(() => {
  const words = (el) => (el.textContent || "").replace(/\s+/g, " ").trim();
  const notices = [...document.querySelectorAll('dialog[open], [role=dialog], [aria-modal=true], [id*=cookie i], [class*=cookie i], [id*=consent i], [class*=consent i]')].filter((el) => /cookie/i.test(el.getAttribute("aria-label") || "") || /cookie/i.test(words(el).slice(0, 2000)));
  for (const notice of notices) {
    const button = [...notice.querySelectorAll("button, [role=button]")].find((el) => {
      const text = words(el);
      return /^(decline|reject|refuse|deny)\b|\b(only|strictly) necessary\b|\bnecessary (cookies )?only\b|\bnon-necessary\b/i.test(text) && !/\b(accept|allow|agree)\b/i.test(text);
    });
    if (button) {
      window.__huntRef = window.__huntRef || 0;
      return button.dataset.huntRef || (button.dataset.huntRef = "h" + (++window.__huntRef));
    }
  }
  return "";
})()`;

const BLUR = String.raw`(() => { if (document.activeElement) document.activeElement.blur(); return true; })()`;

// The choices a combo's open list shows.
const CHOICES = (ref: string) => String.raw`((ref) => {
  const el = document.querySelector('[data-hunt-ref="' + ref + '"]');
  const list = el && document.getElementById(el.getAttribute("aria-controls") || el.getAttribute("aria-owns") || "");
  return list ? [...list.querySelectorAll("[role=option]")].map((option) => (option.textContent || "").replace(/\s+/g, " ").trim()) : [];
})(${JSON.stringify(ref)})`;

type Control = { ref: string; kind: string; visible: boolean; options: { value: string; label: string }[] };
type Page = Record<string, unknown> & { controls: Control[] };

const run = <T>(contents: WebContents, code: string) => contents.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]) as Promise<T>;

async function read(entry: Session): Promise<Page> {
  const page = await run<Page>(entry.window.webContents, READ_FORM);
  return { ...page, status: entry.status };
}

/** The DevTools protocol on the window, attached once, with focus kept as if the hidden window had it. */
async function devtools(contents: WebContents) {
  const debug = contents.debugger;
  if (!debug.isAttached()) {
    debug.attach("1.3");
    await debug.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true });
  }
  return debug;
}

async function click(contents: WebContents, point: { x: number; y: number }) {
  const debug = await devtools(contents);
  await debug.sendCommand("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  await debug.sendCommand("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
  await debug.sendCommand("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
}

async function press(contents: WebContents, key: "Escape") {
  const debug = await devtools(contents);
  for (const type of ["keyDown", "keyUp"]) await debug.sendCommand("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: 27 });
}

/**
 * Opens a combo's list, typing `typed` first when there's any, and waits for its choices: a list of
 * places only fills in once the server has answered what was typed. The list is left open.
 */
async function openList(contents: WebContents, ref: string, typed: string): Promise<string[]> {
  const point = await run<{ x: number; y: number } | null>(contents, POINT(ref, null));
  if (!point) return [];
  await click(contents, point);
  if (typed) await (await devtools(contents)).sendCommand("Input.insertText", { text: typed });
  const until = Date.now() + (typed ? PLACES_MS : LIST_MS);
  for (;;) {
    await wait(200);
    const choices = await run<string[]>(contents, CHOICES(ref));
    if (choices.length > 0 || Date.now() > until) return choices;
  }
}

/** Every combo's choices, read by opening its list and closing it again. */
async function withChoices(contents: WebContents, page: Page): Promise<Page> {
  for (const control of page.controls) {
    if (control.kind !== "combo" || !control.visible) continue;
    control.options = (await openList(contents, control.ref, "")).map((label) => ({ value: label, label }));
    await press(contents, "Escape");
  }
  return page;
}

type ComboMatch = { equals: string } | { startsWith: string; endsWith: string };

// The server's rule, in src/lib/autopilot/form/plan.ts (normalise, comboMatches), for the same choice.
const normalise = (text: string) =>
  text
    .replace(/\*\s*required\s*$/i, "")
    .toLowerCase()
    .replace(/[*:?!.,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
function matches(match: ComboMatch, label: string): boolean {
  const words = normalise(label);
  if ("equals" in match) return words === normalise(match.equals);
  return words.startsWith(normalise(match.startsWith)) && words.endsWith(normalise(match.endsWith));
}

/** Declines a cookie notice that sits over the form, as the user would; a notice with no such button stays. */
async function declineCookies(contents: WebContents) {
  const button = await run<string>(contents, COOKIE_DECLINE);
  const point = button ? await run<{ x: number; y: number } | null>(contents, POINT(button, null)) : null;
  if (!point) return;
  await click(contents, point);
  await wait(500);
}

/** Types into a box as a person would, so a page that formats what's typed (a phone number) keeps it. */
async function type(contents: WebContents, ref: string, text: string) {
  if (!(await run<boolean>(contents, FOCUS(ref)))) return;
  // What it held is selected, so the typing replaces it.
  await (await devtools(contents)).sendCommand("Input.insertText", { text });
  await run(contents, BLUR);
}

/** Picks the first choice that matches; with none, the list is closed and the combo left as it was. */
async function pick(contents: WebContents, ref: string, typed: string, match: ComboMatch) {
  const choice = (await openList(contents, ref, typed)).findIndex((label) => matches(match, label));
  const point = choice >= 0 ? await run<{ x: number; y: number } | null>(contents, POINT(ref, choice)) : null;
  if (point) await click(contents, point);
  else await press(contents, "Escape");
  await wait(200);
}

function close(id: string) {
  const entry = sessions.get(id);
  if (!entry) return;
  sessions.delete(id);
  if (entry.timer) clearTimeout(entry.timer);
  if (!entry.window.isDestroyed()) entry.window.destroy();
  rmSync(entry.dir, { recursive: true, force: true });
}

/** Keeps a filled-in form for a while, for the user to finish; then it closes. */
function keep(id: string, entry: Session) {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => close(id), KEEP_MS);
  entry.timer.unref();
}

async function open(id: string, url: string): Promise<unknown> {
  if (!/^https:\/\//.test(url)) throw new Error("Only https:// pages are opened.");
  close(id);
  prepare();
  const window = new BrowserWindow({
    show: false,
    width: 1100,
    height: 900,
    title: "hunt: finish your application",
    // Kept running while hidden, or its lists and timers would wait for it to be shown.
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: PARTITION, backgroundThrottling: false },
  });
  const dir = path.join(app.getPath("temp"), "hunt-autopilot", id.replace(/[^\w-]/g, ""));
  const entry: Session = { window, dir, status: 0 };
  sessions.set(id, entry);
  window.on("closed", () => close(id));
  const contents: WebContents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("did-navigate", (_event, _url, code) => {
    entry.status = code;
  });
  const timeout = new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("The page took too long to open.")), LOAD_TIMEOUT_MS).unref());
  await Promise.race([contents.loadURL(url), timeout]);
  await wait(SETTLE_MS);
  keep(id, entry);
  await declineCookies(contents);
  return withChoices(contents, await read(entry));
}

type FileIn = { name: string; data: string };

async function attach(contents: WebContents, ref: string, file: string) {
  const debug = await devtools(contents);
  const { root } = (await debug.sendCommand("DOM.getDocument", { depth: 0 })) as { root: { nodeId: number } };
  const { nodeId } = (await debug.sendCommand("DOM.querySelector", { nodeId: root.nodeId, selector: `[data-hunt-ref="${ref}"]` })) as { nodeId: number };
  if (nodeId) await debug.sendCommand("DOM.setFileInputFiles", { nodeId, files: [file] });
}

type FillIn = { ref: string; action: { kind: string; value?: string; file?: "resume" | "letter"; type?: string; match?: ComboMatch } };

async function fill(id: string, fills: FillIn[], files: { resume?: FileIn; letter?: FileIn }): Promise<unknown> {
  const entry = sessions.get(id);
  if (!entry) throw new Error("That form isn't open any more.");
  const contents = entry.window.webContents;
  await run(contents, FILL(fills.filter((wanted) => ["choose", "check"].includes(wanted.action.kind))));
  for (const wanted of fills) {
    if (wanted.action.kind === "text") await type(contents, wanted.ref, wanted.action.value ?? "");
    if (wanted.action.kind === "combo" && wanted.action.match) await pick(contents, wanted.ref, wanted.action.type ?? "", wanted.action.match);
  }
  mkdirSync(entry.dir, { recursive: true });
  for (const wanted of fills) {
    const which = wanted.action.kind === "file" ? wanted.action.file : undefined;
    const file = which ? files[which] : undefined;
    if (!which || !file) continue;
    const saved = path.join(entry.dir, path.basename(file.name).replace(/[\\/:*?"<>|]/g, "_") || `${which}.pdf`);
    writeFileSync(saved, Buffer.from(file.data, "base64"));
    await attach(contents, wanted.ref, saved);
  }
  await wait(SETTLE_MS);
  keep(id, entry);
  return read(entry);
}

async function submit(id: string): Promise<unknown> {
  const entry = sessions.get(id);
  if (!entry) throw new Error("That form isn't open any more.");
  const contents = entry.window.webContents;
  const button = await run<string>(contents, SUBMIT_BUTTON);
  const point = button ? await run<{ x: number; y: number } | null>(contents, POINT(button, null)) : null;
  if (!point) throw new Error("The form's Submit button couldn't be found.");
  const navigated = new Promise<void>((resolve) => contents.once("did-navigate", () => resolve()));
  await click(contents, point);
  // Some sites load the next page, others change this one: either way, a moment to settle.
  await Promise.race([navigated, wait(LOAD_TIMEOUT_MS / 3)]);
  await wait(SETTLE_MS);
  keep(id, entry);
  return read(entry);
}

function show(id: string): { shown: boolean } {
  const entry = sessions.get(id);
  if (!entry || entry.window.isDestroyed()) return { shown: false };
  // Once the user has it, it stays until they close it.
  if (entry.timer) clearTimeout(entry.timer);
  entry.window.show();
  entry.window.focus();
  return { shown: true };
}

/** One request from the server: open, fill, submit, show or close. */
export async function formRequest(operation: string, body: Record<string, unknown>, huntOrigin: string): Promise<unknown> {
  blockedOrigin = huntOrigin;
  const id = String(body.session ?? "");
  if (!/^[\w-]{1,64}$/.test(id)) throw new Error("That's not a form session.");
  switch (operation) {
    case "open":
      return open(id, String(body.url ?? ""));
    case "fill":
      return fill(id, (body.fills ?? []) as FillIn[], (body.files ?? {}) as Parameters<typeof fill>[2]);
    case "submit":
      return submit(id);
    case "show":
      return show(id);
    case "close":
      close(id);
      return { closed: true };
    default:
      throw new Error("That's not something the form service does.");
  }
}

/** Closes every form, when the app quits. */
export function closeAllForms() {
  for (const id of [...sessions.keys()]) close(id);
}
