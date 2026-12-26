import {
  Atom,
  Bike,
  Bird,
  BookOpen,
  Brain,
  Briefcase,
  Bug,
  Building2,
  Calculator,
  Camera,
  Car,
  Church,
  Clapperboard,
  CloudSun,
  Coffee,
  Coins,
  Cpu,
  Crown,
  Drama,
  Dumbbell,
  Earth,
  Fish,
  Flag,
  FlaskConical,
  Gamepad2,
  Gem,
  GraduationCap,
  Hammer,
  Heart,
  HeartPulse,
  Landmark,
  Languages,
  Leaf,
  Lightbulb,
  Map as MapIcon,
  Mic,
  Mountain,
  Music,
  Newspaper,
  Palette,
  PawPrint,
  Plane,
  Puzzle,
  Rocket,
  Scale,
  Shapes,
  Ship,
  Shirt,
  Smartphone,
  Sparkles,
  SquarePlay,
  Star,
  Swords,
  Trophy,
  Tv,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

/**
 * The icons a category can have, by the key its row stores (`QuestionCategory.Icon`), in the order the
 * admin form's picker shows them. Adding one is a line here. **Never rename or drop a key**: a saved
 * category may hold it. The API checks a key's shape only (`CategoryIconKey.cs`), so it needs no change.
 */
export const CATEGORY_ICONS = {
  atom: { icon: Atom, label: "Atom" },
  flask: { icon: FlaskConical, label: "Flask" },
  cpu: { icon: Cpu, label: "Computer chip" },
  calculator: { icon: Calculator, label: "Calculator" },
  rocket: { icon: Rocket, label: "Rocket" },
  earth: { icon: Earth, label: "Globe" },
  landmark: { icon: Landmark, label: "Monument" },
  book: { icon: BookOpen, label: "Book" },
  languages: { icon: Languages, label: "Languages" },
  music: { icon: Music, label: "Music note" },
  palette: { icon: Palette, label: "Palette" },
  clapperboard: { icon: Clapperboard, label: "Film clapper" },
  tv: { icon: Tv, label: "TV" },
  play: { icon: SquarePlay, label: "Play button" },
  gamepad: { icon: Gamepad2, label: "Game controller" },
  trophy: { icon: Trophy, label: "Trophy" },
  dumbbell: { icon: Dumbbell, label: "Dumbbell" },
  leaf: { icon: Leaf, label: "Leaf" },
  paw: { icon: PawPrint, label: "Paw print" },
  food: { icon: UtensilsCrossed, label: "Knife and fork" },
  plane: { icon: Plane, label: "Plane" },
  car: { icon: Car, label: "Car" },
  "heart-pulse": { icon: HeartPulse, label: "Heartbeat" },
  scale: { icon: Scale, label: "Scales" },
  briefcase: { icon: Briefcase, label: "Briefcase" },
  shirt: { icon: Shirt, label: "Shirt" },
  sparkles: { icon: Sparkles, label: "Sparkles" },
  brain: { icon: Brain, label: "Brain" },
  flag: { icon: Flag, label: "Flag" },
  map: { icon: MapIcon, label: "Map" },
  mountain: { icon: Mountain, label: "Mountain" },
  building: { icon: Building2, label: "Building" },
  church: { icon: Church, label: "Church" },
  ship: { icon: Ship, label: "Ship" },
  bike: { icon: Bike, label: "Bike" },
  crown: { icon: Crown, label: "Crown" },
  swords: { icon: Swords, label: "Swords" },
  drama: { icon: Drama, label: "Theatre masks" },
  camera: { icon: Camera, label: "Camera" },
  mic: { icon: Mic, label: "Microphone" },
  newspaper: { icon: Newspaper, label: "Newspaper" },
  smartphone: { icon: Smartphone, label: "Phone" },
  "graduation-cap": { icon: GraduationCap, label: "Graduation cap" },
  lightbulb: { icon: Lightbulb, label: "Light bulb" },
  puzzle: { icon: Puzzle, label: "Puzzle piece" },
  hammer: { icon: Hammer, label: "Hammer" },
  coins: { icon: Coins, label: "Coins" },
  gem: { icon: Gem, label: "Gem" },
  coffee: { icon: Coffee, label: "Cup" },
  fish: { icon: Fish, label: "Fish" },
  bird: { icon: Bird, label: "Bird" },
  bug: { icon: Bug, label: "Bug" },
  weather: { icon: CloudSun, label: "Weather" },
  users: { icon: Users, label: "People" },
  heart: { icon: Heart, label: "Heart" },
  star: { icon: Star, label: "Star" },
  shapes: { icon: Shapes, label: "Shapes" },
} satisfies Record<string, { icon: LucideIcon; label: string }>;

export type CategoryIconKey = keyof typeof CATEGORY_ICONS;

/**
 * A category's icon in the catalogue (docs/quiz/quiz-card.md, "Categories are told by icon and
 * name"). An admin can pick one for the category; these rules are for one without a pick. They read
 * the name, English and Albanian: the first rule with a keyword that starts one of the name's
 * words wins. Keywords shorter than four letters must be the whole word, so "art" is Arts but
 * not "Party", and "car" is Cars but not "Cartoons". A name nothing matches gets `Shapes` — a
 * category always has an icon, never a gap.
 *
 * Rules are tried in order, so the more specific ones come first (Physics before Science,
 * Technology before Arts for "Artificial intelligence", computers before Science for "Computer
 * Science"). Every category we ship has a rule (the test reads the seed file).
 */
const RULES: { keywords: string[]; icon: CategoryIconKey }[] = [
  { keywords: ["physic", "fizik", "chemi", "kimi"], icon: "atom" },
  { keywords: ["comput", "kompjuter"], icon: "cpu" },
  { keywords: ["scien", "shkenc", "biolog"], icon: "flask" },
  { keywords: ["space", "astro", "hapësir", "hapesir"], icon: "rocket" },
  { keywords: ["histor"], icon: "landmark" },
  { keywords: ["geograph", "gjeograf", "countr", "capital", "kryeqytet", "shtet"], icon: "earth" },
  { keywords: ["tech", "teknolog", "program", "artificial", "ai", "inteligjenc"], icon: "cpu" },
  { keywords: ["math", "matemat", "number", "numra"], icon: "calculator" },
  { keywords: ["literat", "letërsi", "letersi", "book", "libr", "writer", "shkrimtar"], icon: "book" },
  { keywords: ["language", "gjuh", "word", "fjal"], icon: "languages" },
  { keywords: ["music", "muzik", "song", "këng", "keng", "pop"], icon: "music" },
  { keywords: ["myth", "mitolog", "folklor", "legend"], icon: "sparkles" },
  // A plain play button, not YouTube's logo: that is their trademark, and it wouldn't match the set.
  { keywords: ["youtub", "stream", "influenc"], icon: "play" },
  { keywords: ["film", "movie", "cinema", "kinema"], icon: "clapperboard" },
  { keywords: ["tv", "televi", "series", "seriale"], icon: "tv" },
  { keywords: ["football", "futboll", "sport", "olymp"], icon: "trophy" },
  { keywords: ["fitness", "gym"], icon: "dumbbell" },
  { keywords: ["art", "arts", "paint", "pikt", "artist"], icon: "palette" },
  { keywords: ["nature", "natyr", "plant", "bimë", "bime", "environment"], icon: "leaf" },
  { keywords: ["animal", "kafsh"], icon: "paw" },
  { keywords: ["food", "ushqim", "cook", "gatim", "kitchen"], icon: "food" },
  { keywords: ["game", "lojë", "loje", "gaming"], icon: "gamepad" },
  { keywords: ["travel", "udhët", "udhet", "turiz", "tourism"], icon: "plane" },
  { keywords: ["car", "cars", "makin", "automobil", "vehicle"], icon: "car" },
  { keywords: ["health", "shëndet", "shendet", "medic", "mjekës", "mjekes", "body"], icon: "heart-pulse" },
  { keywords: ["law", "ligj", "politi"], icon: "scale" },
  { keywords: ["business", "biznes", "econom", "ekonomi", "financ"], icon: "briefcase" },
  { keywords: ["fashion", "moda", "modë"], icon: "shirt" },
  { keywords: ["general", "përgjithshm", "pergjithshm", "trivia", "knowledge", "dije"], icon: "brain" },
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

/** The icon the name suggests — what the form's *Automatic* choice means. */
export function suggestedIconKey(name: string | null | undefined): CategoryIconKey {
  return matchCategory(name, RULES)?.icon ?? "shapes";
}

const isIconKey = (key: string | null | undefined): key is CategoryIconKey =>
  !!key && Object.prototype.hasOwnProperty.call(CATEGORY_ICONS, key);

/**
 * A category's icon: the one picked for it, else the one its name suggests. A key this build doesn't
 * know (a tab open since before it was added) counts as no pick.
 */
export function categoryIcon(name: string | null | undefined, picked?: string | null): LucideIcon {
  return CATEGORY_ICONS[isIconKey(picked) ? picked : suggestedIconKey(name)].icon;
}
