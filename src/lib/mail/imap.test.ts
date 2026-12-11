import type { FetchMessageObject, MessageStructureObject } from "imapflow";
import { describe, expect, it } from "vitest";

import { headerValue, textPart, toIncoming } from "./imap";

// hunt: reading a mailbox over IMAP: which part holds a mail's text, its
// headers, and the mail as the inbox check keeps it.

const leaf = (part: string, type: string, disposition?: string) => ({ part, type, disposition }) as MessageStructureObject;

describe("textPart", () => {
  it("reads the plain text over the HTML, and never an attachment", () => {
    const mail = { type: "multipart/mixed", childNodes: [{ type: "multipart/alternative", childNodes: [leaf("1.1", "text/plain"), leaf("1.2", "text/html")] }, leaf("2", "text/plain", "attachment")] } as MessageStructureObject;
    expect(textPart(mail)).toEqual({ part: "1.1", html: false });
  });

  it("takes the HTML when there's no plain text, and nothing from attachments alone", () => {
    expect(textPart({ type: "multipart/alternative", childNodes: [leaf("1", "text/html")] } as MessageStructureObject)).toEqual({ part: "1", html: true });
    expect(textPart({ type: "multipart/mixed", childNodes: [leaf("1", "application/pdf", "attachment"), leaf("2", "text/plain", "attachment")] } as MessageStructureObject)).toBeNull();
    expect(textPart(undefined)).toBeNull();
  });

  it("reads a single-part mail as part 1", () => {
    expect(textPart({ type: "text/plain" } as MessageStructureObject)).toEqual({ part: "1", html: false });
  });
});

describe("headerValue", () => {
  it("finds a header whatever its case, unfolding long lines", () => {
    const headers = Buffer.from("references: <a@x.example>\r\n <b@x.example>\r\nSubject: Hi\r\n\r\n");
    expect(headerValue(headers, "References")).toBe("<a@x.example> <b@x.example>");
    expect(headerValue(headers, "In-Reply-To")).toBe("");
    expect(headerValue(undefined, "References")).toBe("");
  });
});

describe("toIncoming", () => {
  const message = (overrides: Partial<FetchMessageObject> = {}) =>
    ({
      seq: 1,
      uid: 41,
      envelope: {
        date: new Date("2026-12-10T09:00:00Z"),
        subject: "Re: Application: Product Designer",
        messageId: "<reply-1@northwind.example>",
        inReplyTo: "<hunt-1@example.com>",
        from: [{ name: "Anna Keller", address: "a.keller@northwind.example" }],
        to: [{ name: "Jane Doe", address: "jane@example.com" }],
      },
      flags: new Set<string>(),
      headers: Buffer.from("References: <hunt-1@example.com>\r\n"),
      ...overrides,
    }) as FetchMessageObject;

  it("keeps a reply in the thread of the mail it answers", () => {
    expect(toIncoming(message(), "Thanks, Jane.", "Jane@Example.com")).toEqual({
      id: "imap:<reply-1@northwind.example>",
      threadId: "mail-thread:<hunt-1@example.com>",
      from: "Anna Keller <a.keller@northwind.example>",
      to: "Jane Doe <jane@example.com>",
      subject: "Re: Application: Product Designer",
      messageId: "<reply-1@northwind.example>",
      text: "Thanks, Jane.",
      date: new Date("2026-12-10T09:00:00Z"),
      outgoing: false,
      inInbox: true,
      noise: false,
    });
  });

  it("knows the account's own mail and drafts, and skips a mail without a Message-ID", () => {
    const own = message({ envelope: { ...message().envelope!, from: [{ address: "jane@example.com" }] }, flags: new Set(["\\Draft"]) });
    expect(toIncoming(own, "", "jane@example.com")).toMatchObject({ outgoing: true, noise: true, from: "jane@example.com" });
    expect(toIncoming(message({ envelope: { ...message().envelope!, messageId: undefined } }), "", "jane@example.com")).toBeNull();
  });
});
