import { Brain, Car, Cpu, Earth, Landmark, Music, Palette, Plane, Shapes, Sparkles, SquarePlay } from "lucide-react";
import seeded from "../../../../../OxygenBackend/QuizAPI/Data/ReferenceData/categories.json";
import { CATEGORY_ICONS, categoryIcon } from "../category-icon";

// Categories are admin-made names, so the icon comes from keywords (docs/quiz/quiz-card.md).
describe("categoryIcon", () => {
  test("matches English and Albanian names, any case", () => {
    expect(categoryIcon("History")).toBe(Landmark);
    expect(categoryIcon("Historia e Shqipërisë")).toBe(Landmark);
    expect(categoryIcon("GJEOGRAFI")).toBe(Earth);
    expect(categoryIcon("Pop Culture")).toBe(Music);
    expect(categoryIcon("Mythology & Folklore")).toBe(Sparkles);
  });

  test("every category we ship has an icon of its own", () => {
    expect(seeded.map((c) => c.Name).filter((name) => categoryIcon(name) === Shapes)).toEqual([]);
  });

  test("YouTube is a play button", () => {
    expect(categoryIcon("YouTube")).toBe(SquarePlay);
    expect(categoryIcon("YouTubers")).toBe(SquarePlay);
  });

  test("a short keyword must be the whole word", () => {
    expect(categoryIcon("Arts")).toBe(Palette);
    expect(categoryIcon("Party games")).not.toBe(Palette);
    expect(categoryIcon("Cars")).toBe(Car);
    expect(categoryIcon("Cartoons")).not.toBe(Car);
  });

  test("earlier rules win where keywords overlap", () => {
    expect(categoryIcon("Artificial intelligence")).toBe(Cpu);
    expect(categoryIcon("Computer Science")).toBe(Cpu);
    expect(categoryIcon("General knowledge")).toBe(Brain);
  });

  test("a picked icon wins over the name; an unknown key counts as no pick", () => {
    expect(categoryIcon("History", "plane")).toBe(Plane);
    expect(categoryIcon("Zzz", "plane")).toBe(Plane);
    expect(categoryIcon("History", null)).toBe(Landmark);
    expect(categoryIcon("History", "not-an-icon")).toBe(Landmark);
    expect(categoryIcon("History", "toString")).toBe(Landmark);
  });

  test("every key is one the API accepts (CategoryIconKey.cs)", () => {
    expect(Object.keys(CATEGORY_ICONS).filter((key) => key.length > 40 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key))).toEqual([]);
  });

  test("no match, or no name, still gets an icon", () => {
    expect(categoryIcon("Zzz")).toBe(Shapes);
    expect(categoryIcon("")).toBe(Shapes);
    expect(categoryIcon(undefined)).toBe(Shapes);
  });
});
