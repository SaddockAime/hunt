import { describe, expect, it } from "vitest";

import { readSearchText, withSearchText } from "./free-text";
import { EMPTY_QUERY } from "./search";

const read = (text: string) => {
  const { keywords, place, country, remoteOnly, postedWithin } = readSearchText(text);
  return [keywords, place, country, remoteOnly, postedWithin];
};

describe("what's typed in the search box (hunt)", () => {
  it.each([
    ["accountant", ["accountant", "", "", false, null]],
    ["remote accounting jobs", ["accounting", "", "", true, null]],
    ["I am looking for a driver job in Kigali", ["driver", "Kigali", "rw", false, null]],
    ["marketing internship in Rwanda posted this week", ["marketing internship", "", "rw", false, "week"]],
    ["software developer Kigali", ["software developer", "Kigali", "rw", false, null]],
    ["entry level cashier in Huye today", ["cashier", "Huye", "rw", false, "day"]],
    ["jobs in Kenya", ["", "", "ke", false, null]],
    ["accountant in Nairobi, Kenya", ["accountant", "Nairobi", "ke", false, null]],
    ["work from home customer service", ["customer service", "", "", true, null]],
    ["nurse or midwife at Musanze", ["nurse or midwife", "Musanze", "rw", false, null]],
    ["find me any project officer roles in the United States", ["project officer", "", "us", false, null]],
  ])("reads “%s”", (text, expected) => {
    expect(read(text)).toEqual(expected);
  });

  it.each(["IT officer", "remote sensing analyst", "specialist in finance", "teller at Bank of Kigali", "Kigali Serena Hotel chef", "social work", "UI/UX designer"])(
    "keeps “%s” as it is",
    (text) => {
      expect(readSearchText(text)).toMatchObject({ keywords: text, place: "", country: "", remoteOnly: false });
    },
  );

  it("puts what's said over the filters, and leaves a town behind when the country changes", () => {
    const filters = { ...EMPTY_QUERY, place: "Kigali", country: "rw", postedWithin: "month" as const };
    expect(withSearchText(filters, "driver")).toMatchObject({ keywords: "driver", place: "Kigali", country: "rw", postedWithin: "month" });
    expect(withSearchText(filters, "remote driver jobs in Kenya")).toMatchObject({ keywords: "driver", place: "", country: "ke", remoteOnly: true });
  });
});
