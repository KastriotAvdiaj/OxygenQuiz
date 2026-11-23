import { useMemo } from "react";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { secondsToMinutes } from "../quiz-duration";

/**
 * The data side of a quiz card, kept apart from the rendered parts in `card-parts.tsx`
 * (a module that mixes components with hooks breaks Fast Refresh).
 *
 * No colour comes from here any more: since the 2026-11-23 redesign the card is neutral and the
 * category is told by its icon and name (docs/quiz/quiz-card.md). The category palette still
 * colours the start dialog and the play screen (`quiz-palette.ts`).
 */

/**
 * What the card says about a quiz's size: "13 questions" for Classic, "Associations board" for a
 * board. `count` is null when there is no number to show. Also used for the frame's aria-label, so
 * the spoken and the visible description never disagree.
 */
export function quizSizeLabel(
  quiz: Pick<QuizSummaryDTO, "format" | "questionCount">
): { count: number | null; label: string } {
  if (quiz.format === "Associations") return { count: null, label: "Associations board" };
  return {
    count: quiz.questionCount,
    label: quiz.questionCount === 1 ? "question" : "questions",
  };
}

/** Difficulty as a 1–3 rank for the meter. `null` if it isn't one of easy/medium/hard. */
export function difficultyRank(difficulty?: string): 1 | 2 | 3 | null {
  switch (difficulty?.trim().toLowerCase()) {
    case "easy":
      return 1;
    case "medium":
      return 2;
    case "hard":
      return 3;
    default:
      return null;
  }
}

/** Everything the card needs about a quiz, derived once. */
export function useQuizCardModel(quiz: QuizSummaryDTO) {
  return useMemo(
    () => ({
      // A board has no questions, so its count would read "0 questions" — the format name is the
      // honest size line instead. See docs/quiz/quiz-card.md.
      sizeLabel: quizSizeLabel({ format: quiz.format, questionCount: quiz.questionCount }),
      duration: quiz.timeLimitInSeconds > 0 ? secondsToMinutes(quiz.timeLimitInSeconds) : null,
      difficultyRank: difficultyRank(quiz.difficulty),
    }),
    [quiz.questionCount, quiz.format, quiz.timeLimitInSeconds, quiz.difficulty]
  );
}
