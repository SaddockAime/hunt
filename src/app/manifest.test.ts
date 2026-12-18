import { describe, expect, it } from "vitest";

import manifest from "./manifest";

describe("the app manifest", () => {
  it("takes a shared link into New application: the address as `link`, the text with it as `text` (hunt)", () => {
    expect(manifest().share_target).toEqual({ action: "/new", method: "GET", params: { title: "title", text: "text", url: "link" } });
  });
});
