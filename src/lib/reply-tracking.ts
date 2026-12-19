// hunt: whether hunt can follow an application's replies, in a line the board
// and the application say, so a board that isn't being followed doesn't look
// like one that is. Pure: the facts come from reply-tracking-data.ts.

export type TrackingInputs = {
  /** Settings → "Read replies". */
  readOn: boolean;
  /** An AI provider is ready, which reads what the mailbox brings. */
  aiReady: boolean;
  google: { connected: boolean; canRead: boolean; email: string; problem: string | null };
  mailbox: { kind: "microsoft" | "imap"; email: string; problem: string | null } | null;
};

export type ReplyTracking = {
  /** reading: replies are followed; problem: something stops it, fixable; off: nothing is reading. */
  state: "reading" | "problem" | "off";
  text: string;
  fix: { label: string; href: string } | null;
};

const MANUAL = "Log a reply yourself with “They replied”.";

/** What hunt reads replies from, in words: "Gmail (jane@gmail.com)", "Outlook (…)", "your mailbox (…)". */
function sources(inputs: TrackingInputs): { name: string; problem: string | null }[] {
  const list: { name: string; problem: string | null }[] = [];
  if (inputs.google.connected && inputs.google.canRead) list.push({ name: `Gmail (${inputs.google.email})`, problem: inputs.google.problem });
  if (inputs.mailbox) list.push({ name: `${inputs.mailbox.kind === "microsoft" ? "Outlook" : "your mailbox"} (${inputs.mailbox.email})`, problem: inputs.mailbox.problem });
  return list;
}

export function replyTracking(inputs: TrackingInputs): ReplyTracking {
  const from = sources(inputs);
  if (from.length === 0) {
    return {
      state: "off",
      text: `hunt can't see replies: no mailbox is connected, so nothing moves on its own. ${MANUAL}`,
      fix: { label: "Connect a mailbox", href: inputs.google.connected ? "/settings?section=google" : "/settings?section=mailbox" },
    };
  }
  if (!inputs.readOn) {
    return { state: "off", text: `Reading replies is switched off, so hunt isn't following them. ${MANUAL}`, fix: { label: "Switch it on", href: "/settings?section=mailbox" } };
  }
  const broken = from.find((source) => source.problem);
  if (broken) {
    return { state: "problem", text: `hunt can't read ${broken.name} right now: ${broken.problem}`, fix: { label: "See the mailbox", href: inputs.mailbox && !inputs.google.connected ? "/settings?section=mailbox" : "/settings?section=google" } };
  }
  if (!inputs.aiReady) {
    return {
      state: "problem",
      text: `hunt keeps mail from ${from[0].name} but has no AI provider to read it, so it can't suggest a move. ${MANUAL}`,
      fix: { label: "Choose an AI provider", href: "/settings?section=ai" },
    };
  }
  return { state: "reading", text: `hunt reads replies from ${from.map((source) => source.name).join(" and ")} and suggests where to move each application. You decide.`, fix: null };
}
