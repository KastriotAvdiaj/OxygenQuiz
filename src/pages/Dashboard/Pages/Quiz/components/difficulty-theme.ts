/**
 * How a difficulty level is coloured: a heat ramp from the app's own blue at the easy end to
 * red at the hard end (docs/quiz/question-type-color-schema.md, "Difficulty").
 *
 * <b>By position, not by name.</b> The levels are the instance's own rows, easiest first, and an
 * admin can rename or add them — so a level's colour comes from where it sits in that list, not
 * from whether it is called "Expert". Four tones cover any count: the easiest is always `primary`
 * and the hardest always red, with amber and orange between.
 *
 * <b>Red, knowingly.</b> Red is also the builder's error colour. Here it sits on a meter whose
 * other stops are amber and orange, so it reads as "hottest", not "wrong" — but don't use these
 * tones somewhere a red could be mistaken for a validation error.
 *
 * Complete literal class strings, so the Tailwind JIT can see them. The lift under a chosen tone
 * is that hue's darker shade, the edge a `LiftedButton` stands on.
 */
export interface DifficultyTone {
  /** The chosen level: solid, standing on its darker edge. */
  chosen: string;
  /** A level below the chosen one: the same hue, faint — the heat the meter has climbed through. */
  passed: string;
  /** The chosen level's name. */
  text: string;
}

const TONES: DifficultyTone[] = [
  {
    chosen: "bg-primary shadow-[0_3px_0_0_color-mix(in_srgb,hsl(var(--primary)),black_35%)]",
    passed: "bg-primary/40",
    text: "text-primary",
  },
  {
    chosen: "bg-amber-500 shadow-[0_3px_0_0_var(--color-amber-700)]",
    passed: "bg-amber-500/40",
    text: "text-amber-600 dark:text-amber-400",
  },
  {
    chosen: "bg-orange-600 shadow-[0_3px_0_0_var(--color-orange-800)]",
    passed: "bg-orange-600/40",
    text: "text-orange-600 dark:text-orange-400",
  },
  {
    chosen: "bg-red-600 shadow-[0_3px_0_0_var(--color-red-800)]",
    passed: "bg-red-600/40",
    text: "text-red-600 dark:text-red-400",
  },
];

/** Spread `tones` over `count` levels: the easiest always gets the first, the hardest the last. */
const byPosition = <T>(tones: T[], index: number, count: number): T =>
  count < 2 ? tones[0] : tones[Math.round((index * (tones.length - 1)) / (count - 1))];

/** The tone of the level at `index` among `count` levels, easiest first. */
export const difficultyTone = (index: number, count: number): DifficultyTone => byPosition(TONES, index, count);

/** The same ramp for the catalogue's filter chips, where a level is tinted before it is chosen. */
export interface DifficultyChipTone {
  rest: string;
  /** Solid, so a chosen chip can't be mistaken for its tinted neighbours. */
  chosen: string;
  /** The chip's dot, and the filled bars on a quiz card (`DifficultyMeter`). */
  dot: string;
}

/** Green at the easy end, not `primary`: on the catalogue a blue tint is what a chosen chip looks like. */
const CHIP_TONES: DifficultyChipTone[] = [
  {
    rest: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-400",
    chosen: "border-emerald-700 bg-emerald-700 text-white",
    dot: "bg-emerald-500",
  },
  {
    rest: "border-amber-500/50 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-400",
    chosen: "border-amber-700 bg-amber-700 text-white",
    dot: "bg-amber-500",
  },
  {
    rest: "border-orange-500/50 bg-orange-500/10 text-orange-800 hover:bg-orange-500/20 dark:text-orange-400",
    chosen: "border-orange-700 bg-orange-700 text-white",
    dot: "bg-orange-600",
  },
  {
    rest: "border-red-500/40 bg-red-500/10 text-red-800 hover:bg-red-500/20 dark:text-red-400",
    chosen: "border-red-700 bg-red-700 text-white",
    dot: "bg-red-600",
  },
];

export const difficultyChipTone = (index: number, count: number): DifficultyChipTone =>
  byPosition(CHIP_TONES, index, count);
