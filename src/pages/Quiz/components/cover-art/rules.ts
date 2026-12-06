import { matchCategory } from "../category-icon";
import defs from "./clay/defs.svg?raw";
import filmTv from "./clay/film-tv.svg?raw";
import foodDrink from "./clay/food-drink.svg?raw";
import generalKnowledge from "./clay/general-knowledge.svg?raw";
import geography from "./clay/geography.svg?raw";
import history from "./clay/history.svg?raw";
import mythology from "./clay/mythology.svg?raw";
import popCulture from "./clay/pop-culture.svg?raw";
import programming from "./clay/programming.svg?raw";
import science from "./clay/science.svg?raw";
import space from "./clay/space.svg?raw";
import technology from "./clay/technology.svg?raw";
import videoGames from "./clay/video-games.svg?raw";

/** The shared gradients and filters every drawing paints with (`clay/defs.svg`). */
export const CLAY_DEFS = defs;

/** The drawings, by key: the inside of a 320×200 svg each (`clay/<key>.svg`). */
export const CLAY_DRAWINGS = {
  "film-tv": filmTv,
  "food-drink": foodDrink,
  "general-knowledge": generalKnowledge,
  geography,
  history,
  mythology,
  "pop-culture": popCulture,
  programming,
  science,
  space,
  technology,
  "video-games": videoGames,
} as const;

export type CoverKey = keyof typeof CLAY_DRAWINGS;

/**
 * Which drawing a category gets, from keywords in its name, English and Albanian — the same
 * matching as the category icons (`matchCategory`). Tried in order, so the narrower subject comes
 * first: Programming before Technology, Space before Science, Pop Culture before Film.
 */
const RULES: { keywords: string[]; key: CoverKey }[] = [
  { keywords: ["pop", "music", "muzik", "song", "këng", "keng"], key: "pop-culture" },
  { keywords: ["myth", "mitolog", "folklor", "legend"], key: "mythology" },
  { keywords: ["space", "astro", "hapësir", "hapesir", "planet"], key: "space" },
  { keywords: ["program", "code", "coding", "kod", "softwar"], key: "programming" },
  { keywords: ["tech", "teknolog", "comput", "kompjuter", "artificial", "ai", "inteligjenc"], key: "technology" },
  { keywords: ["scien", "shkenc", "biolog", "physic", "fizik", "chemi", "kimi"], key: "science" },
  { keywords: ["histor"], key: "history" },
  { keywords: ["geograph", "gjeograf", "countr", "capital", "kryeqytet", "shtet"], key: "geography" },
  { keywords: ["game", "gaming", "lojë", "loje"], key: "video-games" },
  { keywords: ["film", "movie", "cinema", "kinema", "tv", "televi", "series", "seriale"], key: "film-tv" },
  { keywords: ["food", "ushqim", "drink", "pije", "cook", "gatim", "kitchen"], key: "food-drink" },
  { keywords: ["general", "përgjithshm", "pergjithshm", "trivia", "knowledge", "dije"], key: "general-knowledge" },
];

/** A category's drawing, or undefined when it has none (the card then shows its icon). */
export const categoryCoverKey = (category: string | null | undefined): CoverKey | undefined =>
  matchCategory(category, RULES)?.key;

/** Whether a category has a drawing — the card falls back to the category icon when it hasn't. */
export const hasCategoryCover = (category: string | null | undefined) =>
  categoryCoverKey(category) !== undefined;
