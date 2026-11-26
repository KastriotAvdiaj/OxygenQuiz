import { CLAY_DRAWINGS, categoryCoverKey } from "../rules";

// Every category the catalogue has today gets its own drawing (docs/quiz/quiz-card.md,
// "Category covers") — the order of the rules decides the overlapping ones.
describe("categoryCoverKey", () => {
  test.each([
    ["Science", "science"],
    ["History", "history"],
    ["Technology", "technology"],
    ["Geography", "geography"],
    ["Programming", "programming"],
    ["Pop Culture", "pop-culture"],
    ["Video Games", "video-games"],
    ["Mythology & Folklore", "mythology"],
    ["Space & Astronomy", "space"],
    ["Film & TV", "film-tv"],
    ["Food & Drink", "food-drink"],
    ["General Knowledge", "general-knowledge"],
  ])("%s", (name, key) => {
    expect(categoryCoverKey(name)).toBe(key);
  });

  test("Albanian names match too", () => {
    expect(categoryCoverKey("Histori")).toBe("history");
    expect(categoryCoverKey("Gjeografi")).toBe("geography");
  });

  test("a category without a drawing gets none, so the card shows its icon", () => {
    expect(categoryCoverKey("Unspecified")).toBeUndefined();
    expect(categoryCoverKey("Literature")).toBeUndefined();
  });

  test("every drawing is there and paints only with the shared defs", () => {
    for (const markup of Object.values(CLAY_DRAWINGS)) {
      expect(markup.length).toBeGreaterThan(100);
      // Its own ids are clip paths; everything else comes from defs.svg, which the cover prefixes.
      for (const [, id] of markup.matchAll(/id="([^"]+)"/g)) expect(id).toMatch(/Clip$/);
    }
  });
});
