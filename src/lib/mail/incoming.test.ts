import { describe, expect, it } from "vitest";

import { imapThread, isGmailThread, messageIds } from "./incoming";

describe("mail threads (hunt)", () => {
  it("reads the ids out of Message-ID headers", () => {
    expect(messageIds("<a@x> <b@y>\r\n <c@z>")).toEqual(["<a@x>", "<b@y>", "<c@z>"]);
    expect(messageIds(undefined)).toEqual([]);
  });

  it("puts every mail of a conversation in the thread of its first message", () => {
    const sent = imapThread({ messageId: "<hunt-1@jane.example>" });
    expect(sent).toBe("mail-thread:<hunt-1@jane.example>");
    expect(imapThread({ messageId: "<r1@acme.example>", inReplyTo: "<hunt-1@jane.example>" })).toBe(sent);
    expect(imapThread({ messageId: "<r2@acme.example>", inReplyTo: "<x@jane.example>", references: "<hunt-1@jane.example> <r1@acme.example> <x@jane.example>" })).toBe(sent);
  });

  it("tells Gmail's threads from the other mailboxes'", () => {
    expect(isGmailThread("18c2f0a9b7d3e4f1")).toBe(true);
    expect(isGmailThread("mail-thread:<a@b>")).toBe(false);
  });
});
