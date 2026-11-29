/**
 * The split that follows the stop point: the screen divides into two panels, then three, then
 * the fourth arrives — one option each (docs/quiz/what-happens-next-questions.md, "Playing").
 *
 * `SPLIT_MS` mirrors `WhatHappensNextRules.SplitAnimationMs` on the API, which starts the
 * question's clock this long after the lead-up ends. If the two drift apart, the player either
 * loses time to the animation or gains it.
 */
export const SPLIT_MS = 1200;

/** When each step of the split lands, from the stop point: 2 panels, 3, then 4. The last is
 *  `SPLIT_MS` — the timer starts as the fourth panel lands. */
export const SPLIT_STEPS_MS = [0, 500, SPLIT_MS] as const;

/** How many panels are showing `elapsedMs` into the split. */
export const panelsAt = (elapsedMs: number): 2 | 3 | 4 =>
  elapsedMs >= SPLIT_STEPS_MS[2] ? 4 : elapsedMs >= SPLIT_STEPS_MS[1] ? 3 : 2;
