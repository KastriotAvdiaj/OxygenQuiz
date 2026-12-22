/** The /100 score as a tile, on a history row and in the review panel it opens. */
export const SCORE_TILE =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold tabular-nums";

/** Good is green, half-right is the app's blue, below that amber. Never red: a low score isn't an error. */
export const scoreTone = (score: number) =>
  score >= 80
    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
    : score >= 50
      ? "bg-primary/10 text-primary"
      : "bg-amber-500/15 text-amber-700 dark:text-amber-400";
