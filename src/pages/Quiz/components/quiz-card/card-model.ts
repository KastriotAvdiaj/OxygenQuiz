import { useMemo } from "react";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { secondsToMinutes } from "../quiz-duration";

/**
 * The data side of a quiz card, kept apart from the rendered parts in `card-parts.tsx`
 * (a module that mixes components with hooks breaks Fast Refresh).
 *
 * No colour comes from here any more: since the 2026-11-23 redesign the card is neutral and the
 * category is told by its icon and name (docs/quiz/quiz-card.md).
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

/** One of the meter's four bars, easiest first. */
export type DifficultyRank = 1 | 2 | 3 | 4;

/** Difficulty as a rank for the meter: the four seeded levels. `null` for any other name. */
export function difficultyRank(difficulty?: string): DifficultyRank | null {
  switch (difficulty?.trim().toLowerCase()) {
    case "easy":
      return 1;
    case "medium":
      return 2;
    case "hard":
      return 3;
    case "expert":
      return 4;
    default:
      return null;
  }
}

/** How long a quiz counts as new after it was made. */
const NEW_FOR_DAYS = 14;

/** The card's top-right badge: a quiz you finished is never also new. */
export function quizBadge(
  quiz: Pick<QuizSummaryDTO, "played" | "createdAt">,
  now = Date.now()
): "Played" | "New" | null {
  if (quiz.played) return "Played";
  return now - Date.parse(quiz.createdAt) < NEW_FOR_DAYS * 24 * 60 * 60 * 1000 ? "New" : null;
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
