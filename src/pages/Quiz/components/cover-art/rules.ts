import type { ComponentType } from "react";
import { matchCategory } from "../category-icon";
import { FilmTvCover } from "./film-tv-cover";
import { FoodDrinkCover } from "./food-drink-cover";
import { GeneralKnowledgeCover } from "./general-knowledge-cover";
import { GeographyCover } from "./geography-cover";
import { HistoryCover } from "./history-cover";
import { MythologyCover } from "./mythology-cover";
import { PopCultureCover } from "./pop-culture-cover";
import { ProgrammingCover } from "./programming-cover";
import { ScienceCover } from "./science-cover";
import { SpaceCover } from "./space-cover";
import { TechnologyCover } from "./technology-cover";
import { VideoGamesCover } from "./video-games-cover";


/**
 * Which drawing a category gets, from keywords in its name, English and Albanian — the same
 * matching as the category icons (`matchCategory`). Tried in order, so the narrower subject comes
 * first: Programming before Technology, Space before Science, Pop Culture before Film.
 */
const RULES: { keywords: string[]; Drawing: ComponentType }[] = [
  { keywords: ["pop", "music", "muzik", "song", "këng", "keng"], Drawing: PopCultureCover },
  { keywords: ["myth", "mitolog", "folklor", "legend"], Drawing: MythologyCover },
  { keywords: ["space", "astro", "hapësir", "hapesir", "planet"], Drawing: SpaceCover },
  { keywords: ["program", "code", "coding", "kod", "softwar"], Drawing: ProgrammingCover },
  { keywords: ["tech", "teknolog", "comput", "kompjuter", "artificial", "ai", "inteligjenc"], Drawing: TechnologyCover },
  { keywords: ["scien", "shkenc", "biolog", "physic", "fizik", "chemi", "kimi"], Drawing: ScienceCover },
  { keywords: ["histor"], Drawing: HistoryCover },
  { keywords: ["geograph", "gjeograf", "countr", "capital", "kryeqytet", "shtet"], Drawing: GeographyCover },
  { keywords: ["game", "gaming", "lojë", "loje"], Drawing: VideoGamesCover },
  { keywords: ["film", "movie", "cinema", "kinema", "tv", "televi", "series", "seriale"], Drawing: FilmTvCover },
  { keywords: ["food", "ushqim", "drink", "pije", "cook", "gatim", "kitchen"], Drawing: FoodDrinkCover },
  { keywords: ["general", "përgjithshm", "pergjithshm", "trivia", "knowledge", "dije"], Drawing: GeneralKnowledgeCover },
];

/** Whether a category has a drawing — the card falls back to the category icon when it hasn't. */
export const hasCategoryCover = (category: string | null | undefined) =>
  matchCategory(category, RULES) !== undefined;

/** A category's drawing, or undefined when it has none. */
export const categoryCoverDrawing = (category: string | null | undefined) =>
  matchCategory(category, RULES)?.Drawing;
