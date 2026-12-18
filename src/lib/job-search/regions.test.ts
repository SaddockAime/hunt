import { describe, expect, it } from "vitest";

import { workableFrom } from "./regions";

describe("workableFrom", () => {
  it("keeps a posting that says anywhere, or nothing it recognises", () => {
    for (const place of ["", "Worldwide", "Anywhere in the World", "Remote", "Any State", "UTC-5 to UTC+3", "USA, Worldwide"]) expect(workableFrom(place, "de"), place).toBe(true);
  });

  it("keeps a posting that names the country, in any of its names", () => {
    expect(workableFrom("Berlin, Germany", "de")).toBe(true);
    expect(workableFrom("München, Deutschland", "de")).toBe(true);
    expect(workableFrom("Canada,  UK,  USA", "gb")).toBe(true);
    expect(workableFrom("Remote - USA", "us")).toBe(true);
    expect(workableFrom("Your Remote US Home Office", "us")).toBe(true);
    expect(workableFrom("Russian Federation, Rwanda", "ru")).toBe(true);
  });

  it("keeps a posting for a region the country is in", () => {
    expect(workableFrom("Europe", "de")).toBe(true);
    expect(workableFrom("EMEA", "ke")).toBe(true);
    expect(workableFrom("LATAM, Europe, USA, Canada, APAC", "br")).toBe(true);
    expect(workableFrom("DACH", "at")).toBe(true);
    expect(workableFrom("North America", "ca")).toBe(true);
  });

  it("drops a posting that names only other places", () => {
    expect(workableFrom("USA only", "de")).toBe(false);
    expect(workableFrom("Berlin, Germany", "us")).toBe(false);
    expect(workableFrom("LATAM", "de")).toBe(false);
    expect(workableFrom("Tokyo, Japan", "fr")).toBe(false);
    expect(workableFrom("Dallas, Texas", "gb")).toBe(false);
  });

  it("reads a longer name before a shorter one inside it", () => {
    expect(workableFrom("Latin America", "us")).toBe(false);
    expect(workableFrom("Albuquerque, New Mexico", "mx")).toBe(false);
    expect(workableFrom("Albuquerque, New Mexico", "us")).toBe(true);
    expect(workableFrom("Belfast, Northern Ireland", "ie")).toBe(false);
  });

  it("reads a US state's or a Canadian province's code, and one that's a country's code too counts as both", () => {
    expect(workableFrom("San Francisco, CA", "us")).toBe(true);
    expect(workableFrom("New York, NY (HQ)", "de")).toBe(false);
    expect(workableFrom("Toronto, ON", "ca")).toBe(true);
    expect(workableFrom("Berlin, DE", "de")).toBe(true);
    expect(workableFrom("SIHO - Columbus, IN", "in")).toBe(true);
  });

  it("keeps Georgia for both the country and the state", () => {
    expect(workableFrom("Atlanta, Georgia", "us")).toBe(true);
    expect(workableFrom("Tbilisi, Georgia", "ge")).toBe(true);
  });
});

describe("workableFrom: cities company boards give with no country (hunt)", () => {
  it("keeps a city for the country it's in, and drops it for another", () => {
    expect(workableFrom("Kigali", "rw")).toBe(true);
    expect(workableFrom("Nairobi", "rw")).toBe(false);
    expect(workableFrom("Nairobi", "ke")).toBe(true);
    expect(workableFrom("Dar es Salaam", "tz")).toBe(true);
    expect(workableFrom("Dar es Salaam", "rw")).toBe(false);
    expect(workableFrom("Goma, DRC", "rw")).toBe(false);
    expect(workableFrom("Goma, DRC", "cd")).toBe(true);
  });

  it("reads a list of cities: kept when one is in the country", () => {
    expect(workableFrom("Nairobi; Kigali; Lagos", "rw")).toBe(true);
    expect(workableFrom("Nairobi; Cape Town; Lagos; Kampala; Accra; Johannesburg", "rw")).toBe(false);
    expect(workableFrom("London; Newcastle; Bristol; Madrid; Belfast; Birmingham", "rw")).toBe(false);
    expect(workableFrom("London; Newcastle; Bristol; Madrid; Belfast; Birmingham", "gb")).toBe(true);
  });

  it("keeps a name that's a place in two countries for both, and Nigeria's states for Nigeria", () => {
    expect(workableFrom("Birmingham", "us")).toBe(true);
    expect(workableFrom("Birmingham", "gb")).toBe(true);
    expect(workableFrom("Delta", "ng")).toBe(true);
    expect(workableFrom("Ondo State", "ng")).toBe(true);
    expect(workableFrom("Ondo State", "rw")).toBe(false);
  });

  it("still keeps what names no place, or a region the country is in", () => {
    expect(workableFrom("Remote", "rw")).toBe(true);
    expect(workableFrom("Remote (Sub-Saharan Africa)", "rw")).toBe(true);
    expect(workableFrom("Rwanda and Mauritius (Hybrid)", "rw")).toBe(true);
    expect(workableFrom("Global (UG,KE,TZ,RW)", "rw")).toBe(true);
    expect(workableFrom("East Africa", "rw")).toBe(true);
    expect(workableFrom("Remote| Rwanda| Mauritius", "rw")).toBe(true);
    expect(workableFrom("Nairobi; Africa; Lagos", "rw")).toBe(true);
  });
});
