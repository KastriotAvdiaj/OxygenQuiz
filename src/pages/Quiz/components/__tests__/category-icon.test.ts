import { Brain, Car, Cpu, Earth, Landmark, Music, Palette, Shapes, Sparkles } from "lucide-react";
import { categoryIcon } from "../category-icon";

// Categories are admin-made names, so the icon comes from keywords (docs/quiz/quiz-card.md).
describe("categoryIcon", () => {
  test("matches English and Albanian names, any case", () => {
    expect(categoryIcon("History")).toBe(Landmark);
    expect(categoryIcon("Historia e Shqipërisë")).toBe(Landmark);
    expect(categoryIcon("GJEOGRAFI")).toBe(Earth);
    expect(categoryIcon("Pop Culture")).toBe(Music);
    expect(categoryIcon("Mythology & Folklore")).toBe(Sparkles);
  });

  test("a short keyword must be the whole word", () => {
    expect(categoryIcon("Arts")).toBe(Palette);
    expect(categoryIcon("Party games")).not.toBe(Palette);
    expect(categoryIcon("Cars")).toBe(Car);
    expect(categoryIcon("Cartoons")).not.toBe(Car);
  });

  test("earlier rules win where keywords overlap", () => {
    expect(categoryIcon("Artificial intelligence")).toBe(Cpu);
    expect(categoryIcon("General knowledge")).toBe(Brain);
  });

  test("no match, or no name, still gets an icon", () => {
    expect(categoryIcon("Zzz")).toBe(Shapes);
    expect(categoryIcon("")).toBe(Shapes);
    expect(categoryIcon(undefined)).toBe(Shapes);
  });
});
