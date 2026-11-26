import { categoryCoverDrawing } from "../rules";
import { FilmTvCover } from "../film-tv-cover";
import { FoodDrinkCover } from "../food-drink-cover";
import { GeneralKnowledgeCover } from "../general-knowledge-cover";
import { GeographyCover } from "../geography-cover";
import { HistoryCover } from "../history-cover";
import { MythologyCover } from "../mythology-cover";
import { PopCultureCover } from "../pop-culture-cover";
import { ProgrammingCover } from "../programming-cover";
import { ScienceCover } from "../science-cover";
import { SpaceCover } from "../space-cover";
import { TechnologyCover } from "../technology-cover";
import { VideoGamesCover } from "../video-games-cover";

// Every category the catalogue has today gets its own drawing (docs/quiz/quiz-card.md,
// "Category covers") — the order of the rules decides the overlapping ones.
describe("categoryCoverDrawing", () => {
  test.each([
    ["Science", ScienceCover],
    ["History", HistoryCover],
    ["Technology", TechnologyCover],
    ["Geography", GeographyCover],
    ["Programming", ProgrammingCover],
    ["Pop Culture", PopCultureCover],
    ["Video Games", VideoGamesCover],
    ["Mythology & Folklore", MythologyCover],
    ["Space & Astronomy", SpaceCover],
    ["Film & TV", FilmTvCover],
    ["Food & Drink", FoodDrinkCover],
    ["General Knowledge", GeneralKnowledgeCover],
  ])("%s", (name, drawing) => {
    expect(categoryCoverDrawing(name)).toBe(drawing);
  });

  test("Albanian names match too", () => {
    expect(categoryCoverDrawing("Histori")).toBe(HistoryCover);
    expect(categoryCoverDrawing("Gjeografi")).toBe(GeographyCover);
  });

  test("a category without a drawing gets none, so the card shows its icon", () => {
    expect(categoryCoverDrawing("Unspecified")).toBeUndefined();
    expect(categoryCoverDrawing("Literature")).toBeUndefined();
  });
});
