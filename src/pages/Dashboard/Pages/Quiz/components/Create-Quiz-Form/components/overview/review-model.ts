import { QuestionType } from "@/types/question-types";
import { creditFrom, type CreditLine } from "@/features/media/api/upload-media";
import { QuizQuestion } from "../../types";

/**
 * What a question card in the quiz overview shows, independent of where the question came from.
 *
 * The builder holds two shapes side by side: questions being written here (`NewAnyQuestion`,
 * negative ids) and questions picked from the bank (`AnyQuestion`). They disagree on small
 * things — a bank Type-the-Answer stores `acceptableAnswers` as strings, a new one as
 * `{ value }` rows — and the card shouldn't have to know. True/False is turned into two options
 * so the card draws it exactly like multiple choice, which is how a player meets it.
 */
export type ReviewAnswer =
  | {
      kind: "options";
      options: { text: string; isCorrect: boolean }[];
      /** More than one option may be correct — the player picks all that apply. */
      multiSelect: boolean;
    }
  | {
      kind: "typed";
      correct: string;
      /** Other accepted spellings, without blanks or repeats of `correct`. */
      alsoAccepted: string[];
      caseSensitive: boolean;
      partialMatch: boolean;
    };

export interface QuestionReview {
  type: QuestionType;
  text: string;
  mediaUrl: string | null;
  mediaType: "Image" | "Audio" | null;
  /** An outside image's credit — shown with it here as everywhere. */
  mediaCredit: CreditLine | null;
  explanation: string | null;
  answer: ReviewAnswer;
}

const blankToNull = (value: string | null | undefined): string | null =>
  value && value.trim().length > 0 ? value : null;

/** A builder question holds its media as a selection; a saved one carries the API's URL and type. */
const reviewMedia = (question: QuizQuestion): Pick<QuestionReview, "mediaUrl" | "mediaType" | "mediaCredit"> => {
  // A what-happens-next question is shown by its stop frame — the picture a player guesses from.
  if (question.type === QuestionType.WhatHappensNext) {
    const frame = "video" in question ? question.video?.stopFrameUrl : question.stopFrameUrl;
    return { mediaUrl: frame ?? null, mediaType: frame ? "Image" : null, mediaCredit: null };
  }
  if ("media" in question) {
    return {
      mediaUrl: question.media?.url ?? null,
      mediaType: question.media?.kind ?? null,
      mediaCredit: question.media?.credit ?? null,
    };
  }
  const saved = question as { mediaUrl?: string | null; mediaType?: string; mediaCredit?: string | null; mediaCreditUrl?: string | null };
  return saved.mediaUrl && (saved.mediaType === "Image" || saved.mediaType === "Audio")
    ? { mediaUrl: saved.mediaUrl, mediaType: saved.mediaType, mediaCredit: creditFrom(saved.mediaCredit, saved.mediaCreditUrl) }
    : { mediaUrl: null, mediaType: null, mediaCredit: null };
};

export const toQuestionReview = (question: QuizQuestion): QuestionReview => {
  const base = {
    type: question.type,
    text: question.text,
    ...reviewMedia(question),
    explanation: blankToNull(question.explanation),
  };

  switch (question.type) {
    case QuestionType.MultipleChoice:
      return {
        ...base,
        answer: {
          kind: "options",
          options: question.answerOptions.map((o) => ({
            text: o.text,
            isCorrect: o.isCorrect,
          })),
          multiSelect: question.allowMultipleSelections,
        },
      };

    case QuestionType.TrueFalse:
      return {
        ...base,
        answer: {
          kind: "options",
          options: [
            { text: "True", isCorrect: question.correctAnswer === true },
            { text: "False", isCorrect: question.correctAnswer === false },
          ],
          multiSelect: false,
        },
      };

    case QuestionType.WhatHappensNext:
      return {
        ...base,
        answer: {
          kind: "options",
          options: question.answerOptions.map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
          multiSelect: false,
        },
      };

    case QuestionType.TypeTheAnswer: {
      const accepted = (question.acceptableAnswers as Array<string | { value: string }>).map(
        (a) => (typeof a === "string" ? a : a.value),
      );
      const seen = new Set([question.correctAnswer.trim().toLowerCase()]);
      const alsoAccepted = accepted.filter((a) => {
        const key = a.trim().toLowerCase();
        if (key.length === 0 || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return {
        ...base,
        answer: {
          kind: "typed",
          correct: question.correctAnswer,
          alsoAccepted,
          caseSensitive: question.isCaseSensitive,
          partialMatch: question.allowPartialMatch,
        },
      };
    }
  }
};
