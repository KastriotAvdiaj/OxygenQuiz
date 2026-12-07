import type { Transition } from "framer-motion";

/**
 * The results page's entrance (docs/development/motion.md, "Results entrance"). Not a page fade:
 * the score is the news, so the page is staged around it — the card arrives, the number counts
 * up and lands with a pop, then the details and the way out follow.
 *
 *      0 ─ the score card rises in (the title and tabs are already there — the frame, not news)
 *    250 ─ the score counts up from 0 (850 ms, slowing as it lands), then pops
 *   1000 ─ the Correct / Incorrect pills pop in, one after the other
 *   1100 ─ the Raw Score and Time Taken cards rise in, left then right; the raw score counts up
 *   1250 ─ Try Again and New Quiz fade up — pressable from the first frame all the same
 *
 * Longer than a browse page's ~550 ms on purpose: there the motion must never read as lag; here
 * the wait *is* the payoff, and nothing on the page is blocked by it. Played once per visit —
 * coming back to Overview from Question Review shows the numbers at rest.
 *
 * Reduced motion: everything fades in together (150 ms), the numbers at their final values.
 */

/** easeOutQuint — fast off the mark, long soft landing (the catalogue's curve). */
const LAND = [0.22, 1, 0.36, 1] as const;
/** A small overshoot, for things that pop. */
const POP = [0.34, 1.56, 0.64, 1] as const;

const FADE_ONLY = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  transition: { duration: 0.15, ease: "easeOut" } satisfies Transition,
};
const AT_REST = { initial: false as const };

export const SCORE_COUNT_AT = 0.25;
export const SCORE_COUNT_S = 0.85;
const SCORE_LANDS_AT = SCORE_COUNT_AT + SCORE_COUNT_S;
const PILLS_AT = 1.0;
const PILL_STEP = 0.08;
export const STATS_AT = 1.1;
const STAT_STEP = 0.08;
export const STAT_COUNT_S = 0.6;
const ACTIONS_AT = 1.25;

/** How a stage of the entrance plays: in full, as a fade (reduced motion), or not at all (seen). */
export type EntranceMode = "full" | "fade" | "none";

export const entranceMode = (play: boolean, reduceMotion: boolean): EntranceMode =>
  !play ? "none" : reduceMotion ? "fade" : "full";

const staged = (mode: EntranceMode, full: object) =>
  mode === "full" ? full : mode === "fade" ? FADE_ONLY : AT_REST;

export const scoreCardEntrance = (mode: EntranceMode) =>
  staged(mode, {
    initial: { opacity: 0, y: 18, scale: 0.96 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { duration: 0.3, ease: LAND } satisfies Transition,
  });

/** The number's pop as the count lands. */
export const scoreLandingPop = (mode: EntranceMode) =>
  mode === "full"
    ? {
        animate: { scale: [1, 1.12, 1] },
        transition: { duration: 0.3, delay: SCORE_LANDS_AT, times: [0, 0.4, 1], ease: "easeOut" } satisfies Transition,
      }
    : {};

export const pillEntrance = (mode: EntranceMode, index: number) =>
  staged(mode, {
    initial: { opacity: 0, scale: 0.6 },
    animate: { opacity: 1, scale: 1 },
    transition: { duration: 0.3, delay: PILLS_AT + index * PILL_STEP, ease: POP } satisfies Transition,
  });

export const statEntrance = (mode: EntranceMode, index: number) =>
  staged(mode, {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.3, delay: STATS_AT + index * STAT_STEP, ease: LAND } satisfies Transition,
  });

export const actionsEntrance = (mode: EntranceMode) =>
  staged(mode, {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.3, delay: ACTIONS_AT, ease: LAND } satisfies Transition,
  });

/** Question Review's rows, each time the tab opens: the catalogue's rise, one column, capped. */
export const reviewRowEntrance = (reduceMotion: boolean, index: number) =>
  reduceMotion
    ? FADE_ONLY
    : {
        initial: { opacity: 0, y: 18, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        transition: { duration: 0.3, delay: Math.min(index, 6) * 0.035, ease: LAND } satisfies Transition,
      };
