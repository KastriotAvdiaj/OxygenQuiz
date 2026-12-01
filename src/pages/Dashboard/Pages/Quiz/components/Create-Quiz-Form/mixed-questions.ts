import { QuestionType } from "@/types/question-types";
import { coachFlag } from "@/lib/coach-flag";

/**
 * A quiz that mixes What happens next? clips with other question types. It's allowed, but it costs
 * things worth knowing at the moment it happens (docs/quiz/what-happens-next-questions.md,
 * "Mixing clips with other questions"): the quiz is solo-only, it doesn't play full-screen, and
 * its pace jumps between clips and text questions.
 */
const isClip = (q: { type: QuestionType }) => q.type === QuestionType.WhatHappensNext;

export const isMixed = (questions: ReadonlyArray<{ type: QuestionType }>) =>
  questions.some(isClip) && questions.some((q) => !isClip(q));

/** Whether adding `added` is what makes the quiz mixed — the moment to say so, once. */
export const becomesMixed = (
  before: ReadonlyArray<{ type: QuestionType }>,
  added: ReadonlyArray<{ type: QuestionType }>,
) => added.length > 0 && !isMixed(before) && isMixed([...before, ...added]);

/** "Don't show this again", per browser — and meant, in development too. */
export const mixedNoticeFlag = coachFlag("oxygenquiz:builder:mixed-clips-notice-dismissed", { showInDevelopment: false });
