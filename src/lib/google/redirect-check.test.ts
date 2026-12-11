import { describe, expect, it } from "vitest";

import { redirectProblem } from "./redirect-check";

describe("redirectProblem (hunt)", () => {
  it("accepts localhost over http, and HTTPS on a public domain", () => {
    for (const uri of [
      "http://localhost:3000/api/google/callback",
      "http://127.0.0.1:3100/api/google/callback",
      "https://hunt.jobs.dev/api/google/callback",
      "https://my-pc.tail1234.ts.net/api/google/callback",
    ]) {
      expect(redirectProblem(uri), uri).toBeNull();
    }
  });

  it("says why Google would refuse the others", () => {
    expect(redirectProblem("http://hunt.jobs.dev/api/google/callback")).toMatch(/^Google accepts http:\/\/ only for localhost\./);
    expect(redirectProblem("https://192.168.1.20:3000/api/google/callback")).toMatch(/IP address/);
    expect(redirectProblem("http://192.168.1.20:3000/api/google/callback")).toMatch(/IP address/);
    expect(redirectProblem("https://hunt.local/api/google/callback")).toMatch(/public name/);
    expect(redirectProblem("https://nas/api/google/callback")).toMatch(/public name/);
    expect(redirectProblem("not a url")).toMatch(/DOSSIER_PUBLIC_URL/);
  });
});
