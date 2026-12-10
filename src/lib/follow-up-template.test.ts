import { describe, expect, it } from "vitest";

import { DEFAULT_FOLLOW_UP_TEMPLATE, fillFollowUpTemplate, followUpSubject } from "./follow-up-template";

const values = { company: "Ledgerly", role: "Backend Engineer", name: "Jane Doe", date: "2 November 2026" };

describe("fillFollowUpTemplate (hunt)", () => {
  it("fills the default's blanks from the application", () => {
    const text = fillFollowUpTemplate(DEFAULT_FOLLOW_UP_TEMPLATE, values);
    expect(text).toContain("I applied for the Backend Engineer position at Ledgerly on 2 November 2026 and wanted to follow up.");
    expect(text.endsWith("Kind regards,\nJane Doe")).toBe(true);
    expect(text).not.toMatch(/[{}]/);
  });

  it("reads naturally when a blank has nothing to fill it", () => {
    const text = fillFollowUpTemplate(DEFAULT_FOLLOW_UP_TEMPLATE, { company: " ", role: "", name: "", date: "" });
    expect(text).toContain("I applied for the advertised position at your organisation recently and wanted to follow up.");
    expect(text.endsWith("Kind regards,")).toBe(true);
  });

  it("fills the user's own template, leaves unknown blanks as written, and tidies the lines", () => {
    const own = "Hello,\r\n\r\n\r\n\r\nAny news on {role} ({reference})?   \nSent {date}.\n\n{name}";
    expect(fillFollowUpTemplate(own, values)).toBe("Hello,\n\nAny news on Backend Engineer ({reference})?\nSent 2 November 2026.\n\nJane Doe");
    expect(fillFollowUpTemplate("Sent {date}.", { ...values, date: "" })).toBe("Sent recently.");
  });
});

describe("followUpSubject", () => {
  it("names the role when there is one", () => {
    expect(followUpSubject(" Backend Engineer ")).toBe("Following up on my application: Backend Engineer");
    expect(followUpSubject("")).toBe("Following up on my application");
  });
});
