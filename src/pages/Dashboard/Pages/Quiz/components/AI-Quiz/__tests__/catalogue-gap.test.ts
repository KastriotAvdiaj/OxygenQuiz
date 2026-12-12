import { describe, expect, it } from "vitest";

import { describeCatalogueGap, missingCatalogue } from "../catalogue-gap";

/**
 * Production started with no lookups on 2026-12-06 and Generate failed with "Couldn't reach the
 * quiz generator" — the server refuses a request with no difficulty names. The wizard now says
 * what is missing instead of sending it.
 */
const full = {
  categories: [{ name: "Science" }],
  difficulties: [{ level: "Easy" }],
  languages: [{ language: "English" }],
};

describe("missingCatalogue", () => {
  it("is empty when every list has a real entry", () => {
    expect(missingCatalogue(full)).toEqual([]);
  });

  it("names each list that is empty", () => {
    expect(missingCatalogue({ categories: [], difficulties: [], languages: [] })).toEqual([
      "categories",
      "difficulty levels",
      "languages",
    ]);
  });

  it("doesn't count Unspecified, which nothing may be filed under", () => {
    expect(missingCatalogue({ ...full, difficulties: [{ level: "Unspecified" }] })).toEqual(["difficulty levels"]);
  });
});

describe("describeCatalogueGap", () => {
  it.each([
    [["difficulty levels"], "difficulty levels"],
    [["categories", "languages"], "categories and languages"],
    [["categories", "difficulty levels", "languages"], "categories, difficulty levels and languages"],
  ] as const)("%j reads as %s", (missing, text) => {
    expect(describeCatalogueGap([...missing])).toBe(text);
  });
});
