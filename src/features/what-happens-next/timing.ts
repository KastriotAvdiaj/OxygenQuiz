/**
 * The question's own timeline around its clip (docs/quiz/what-happens-next-questions.md,
 * "Playing"), in two stretches the server waits out before it starts the clock
 * (`WhatHappensNextRules.PromptLeadIn`):
 *
 * 1. **The countdown** — 3, 2, 1 over the clip's first frame — then the lead-up plays.
 * 2. **From the stop point to the clock** (`SPLIT_MS`):
 *
 *      0 ─ the freeze: a flash and a ⏸ in the middle, with a snap if sound effects are on
 *    500 ─ the ⏸ moves up and the question pops up in the middle, under it
 *   1800 ─ the ⏸ fades; the question shrinks and floats up to where it stays (800 ms)
 *   2600 ─ the options pop up, A to D, one every POP_STEP_MS
 *   4200 ─ the last has landed: the clock starts
 *
 * `COUNTDOWN_MS` and `SPLIT_MS` mirror `WhatHappensNextRules.CountdownMs` and `SplitAnimationMs` on
 * the API. If they drift apart, the player either loses time to the show or gains it — so the
 * steps are fitted inside them, never the other way round.
 */
export const COUNTDOWN_MS = 3000;

/** The flash and the ⏸ alone in the middle, before the question comes in under it. */
export const FREEZE_MS = 500;

/** The question in the middle, from its pop until it starts to float up. */
export const QUESTION_AT_MS = FREEZE_MS;
export const QUESTION_FLOATS_AT_MS = 1800;

/** Its float to the top. */
export const QUESTION_FLOAT_MS = 800;

/** When the first option pops up. */
export const OPTIONS_AT_MS = QUESTION_FLOATS_AT_MS + QUESTION_FLOAT_MS;

/** Between one option popping up and the next. */
export const POP_STEP_MS = 400;

/** One option's pop. */
export const POP_MS = 400;

/** From the stop point to the clock: the last option lands. */
export const SPLIT_MS = OPTIONS_AT_MS + 3 * POP_STEP_MS + POP_MS;

/**
 * After the answer (docs/quiz/what-happens-next-questions.md, "After the answer"):
 *
 *      0 ─ the answer is given: the options fade out (ANSWER_FADE_MS) over the stop frame
 *   1000 ─ a beat on the frame, then the clip goes back REWIND_MS and plays on (REWIND_HOLD_MS)
 *
 * The beat sits outside the clock (the answer is in), inside `SessionTimeouts.VideoAllowanceSeconds`.
 */
export const ANSWER_FADE_MS = 600;
export const REWIND_HOLD_MS = 1000;

/** The correct answer coming up over the reveal: its fade, and its panel's glide to the middle. */
export const ANSWER_IN_MS = 500;
export const ANSWER_GLIDE_MS = 800;

/** How many options have popped up `elapsedMs` after the first began (0 before it). */
export const panelsAt = (elapsedMs: number): 0 | 1 | 2 | 3 | 4 =>
  elapsedMs < 0 ? 0 : (Math.min(4, Math.floor(elapsedMs / POP_STEP_MS) + 1) as 1 | 2 | 3 | 4);

/** Which number the countdown shows `elapsedMs` in: 3, 2, 1. */
export const countdownAt = (elapsedMs: number): 3 | 2 | 1 =>
  elapsedMs < 1000 ? 3 : elapsedMs < 2000 ? 2 : 1;
