import { describe, expect, it } from "vitest";

import { COUNTRIES } from "./countries";
import { countriesIn, remoteElsewhere, shortPlace, whereLine } from "./where";

const many = "Afghanistan, Albania, Algeria, Angola, Argentina, Rwanda, Kenya";

describe("where a posting is (hunt)", () => {
  it("reads the countries a place names", () => {
    expect(countriesIn("Kigali, Rwanda")).toEqual(["rw"]);
    expect(countriesIn("Prague, Prague, Czechia; Serbia")).toEqual(["cz", "rs"]);
    expect(countriesIn("Remote")).toEqual([]);
  });

  it("shortens a list of countries, saying whether home is in it", () => {
    expect(shortPlace(many, "rw")).toBe("7 countries, Rwanda included");
    expect(shortPlace(many, "ug")).toBe("7 countries, not Uganda");
    expect(shortPlace(many)).toBe("7 countries");
    expect(shortPlace(COUNTRIES.slice(0, 80).map((country) => country.name).join(", "), "rw")).toBe("Worldwide");
    expect(shortPlace("Kigali, Rwanda", "rw")).toBe("Kigali, Rwanda");
  });

  it("flags a remote job that names only another country", () => {
    expect(remoteElsewhere({ place: "Poland", remote: true }, "rw")).toBe("Poland");
    expect(remoteElsewhere({ place: "Kigali, Rwanda", remote: true }, "rw")).toBeNull();
    expect(remoteElsewhere({ place: "", remote: true }, "rw")).toBeNull();
    expect(remoteElsewhere({ place: "Poland", remote: false }, "rw")).toBeNull();
    expect(remoteElsewhere({ place: "Poland", remote: true }, "")).toBeNull();
    expect(whereLine({ place: "Poland", remote: true }, "rw")).toBe("Poland · Remote, maybe only from Poland");
    expect(whereLine({ place: "", remote: true }, "rw")).toBe("Remote");
  });
});
