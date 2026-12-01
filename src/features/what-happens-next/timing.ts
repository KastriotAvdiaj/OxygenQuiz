/**
 * The options' entrance after the stop point: the four panels pop up one at a time, A to D, each
 * settling where it stays (docs/quiz/what-happens-next-questions.md, "Playing").
 *
 * `SPLIT_MS` mirrors `WhatHappensNextRules.SplitAnimationMs` on the API, which starts the
 * question's clock this long after the lead-up ends. If the two drift apart, the player either
 * loses time to the entrance or gains it — so the pops are fitted inside it rather than the
 * other way round: the last one lands before the clock starts.
 */
export const SPLIT_MS = 1200;

/** Between one panel popping up and the next. The fourth starts at 3 × this — 900 ms — and its
 *  pop (`POP_MS`) is over by 1150, inside `SPLIT_MS`. */
export const POP_STEP_MS = 300;

/** One panel's pop. */
export const POP_MS = 250;

/** How many panels have popped up `elapsedMs` into the entrance: the first at once, then one
 *  every `POP_STEP_MS`. */
export const panelsAt = (elapsedMs: number): 1 | 2 | 3 | 4 =>
  Math.min(4, Math.floor(Math.max(0, elapsedMs) / POP_STEP_MS) + 1) as 1 | 2 | 3 | 4;
