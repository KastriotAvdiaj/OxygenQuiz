import {
  Atom,
  BookOpen,
  Brain,
  Briefcase,
  Calculator,
  Car,
  Clapperboard,
  Cpu,
  Dumbbell,
  Earth,
  FlaskConical,
  Gamepad2,
  HeartPulse,
  Landmark,
  Languages,
  Leaf,
  Music,
  Palette,
  PawPrint,
  Plane,
  Rocket,
  Scale,
  Shapes,
  Shirt,
  Sparkles,
  SquarePlay,
  Trophy,
  Tv,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

/**
 * A category's icon in the catalogue (docs/quiz/quiz-card.md, "Categories are told by icon and
 * name"). Categories are admin-made rows with no icon of their own, so the icon is picked from
 * the name, English and Albanian: the first rule with a keyword that starts one of the name's
 * words wins. Keywords shorter than four letters must be the whole word, so "art" is Arts but
 * not "Party", and "car" is Cars but not "Cartoons". A name nothing matches gets `Shapes` — a
 * category always has an icon, never a gap.
 *
 * Rules are tried in order, so the more specific ones come first (Physics before Science,
 * Technology before Arts for "Artificial intelligence", computers before Science for "Computer
 * Science"). Every category we ship has a rule (the test reads the seed file); one an admin adds
 * needs a keyword here, or it shows `Shapes`.
 */
const RULES: { keywords: string[]; icon: LucideIcon }[] = [
  { keywords: ["physic", "fizik", "chemi", "kimi"], icon: Atom },
  { keywords: ["comput", "kompjuter"], icon: Cpu },
  { keywords: ["scien", "shkenc", "biolog"], icon: FlaskConical },
  { keywords: ["space", "astro", "hapësir", "hapesir"], icon: Rocket },
  { keywords: ["histor"], icon: Landmark },
  { keywords: ["geograph", "gjeograf", "countr", "capital", "kryeqytet", "shtet"], icon: Earth },
  { keywords: ["tech", "teknolog", "program", "artificial", "ai", "inteligjenc"], icon: Cpu },
  { keywords: ["math", "matemat", "number", "numra"], icon: Calculator },
  { keywords: ["literat", "letërsi", "letersi", "book", "libr", "writer", "shkrimtar"], icon: BookOpen },
  { keywords: ["language", "gjuh", "word", "fjal"], icon: Languages },
  { keywords: ["music", "muzik", "song", "këng", "keng", "pop"], icon: Music },
  { keywords: ["myth", "mitolog", "folklor", "legend"], icon: Sparkles },
  // A plain play button, not YouTube's logo: that is their trademark, and it wouldn't match the set.
  { keywords: ["youtub", "stream", "influenc"], icon: SquarePlay },
  { keywords: ["film", "movie", "cinema", "kinema"], icon: Clapperboard },
  { keywords: ["tv", "televi", "series", "seriale"], icon: Tv },
  { keywords: ["football", "futboll", "sport", "olymp"], icon: Trophy },
  { keywords: ["fitness", "gym"], icon: Dumbbell },
  { keywords: ["art", "arts", "paint", "pikt", "artist"], icon: Palette },
  { keywords: ["nature", "natyr", "plant", "bimë", "bime", "environment"], icon: Leaf },
  { keywords: ["animal", "kafsh"], icon: PawPrint },
  { keywords: ["food", "ushqim", "cook", "gatim", "kitchen"], icon: UtensilsCrossed },
  { keywords: ["game", "lojë", "loje", "gaming"], icon: Gamepad2 },
  { keywords: ["travel", "udhët", "udhet", "turiz", "tourism"], icon: Plane },
  { keywords: ["car", "cars", "makin", "automobil", "vehicle"], icon: Car },
  { keywords: ["health", "shëndet", "shendet", "medic", "mjekës", "mjekes", "body"], icon: HeartPulse },
  { keywords: ["law", "ligj", "politi"], icon: Scale },
  { keywords: ["business", "biznes", "econom", "ekonomi", "financ"], icon: Briefcase },
  { keywords: ["fashion", "moda", "modë"], icon: Shirt },
  { keywords: ["general", "përgjithshm", "pergjithshm", "trivia", "knowledge", "dije"], icon: Brain },
];

/**
 * The first rule whose keywords match the category's name, or undefined. Shared with the cover
 * drawings (cover-art/index.tsx): a keyword starts one of the name's words; one shorter than four
 * letters must be the whole word.
 */
export function matchCategory<T extends { keywords: string[] }>(
  name: string | null | undefined,
  rules: readonly T[]
): T | undefined {
  const words = (name ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const matches = (word: string, keyword: string) =>
    keyword.length < 4 ? word === keyword : word.startsWith(keyword);
  return rules.find((rule) => rule.keywords.some((keyword) => words.some((word) => matches(word, keyword))));
}

export function categoryIcon(name: string | null | undefined): LucideIcon {
  return matchCategory(name, RULES)?.icon ?? Shapes;
}
