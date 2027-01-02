import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Input } from "@/components/ui/form";
import { AnswerMark } from "../answer-mark";
import type { InstantFeedbackAnswerResult } from "../../../../../../types/quiz-session-types";
import { QuizSubmitButton } from "../quiz-submit-button";
import { answerEntrance } from "../question-reveal";
import { ANSWER_SELECTED_BORDER } from "../answer-colors";

/** Letters only: capitals, accents and spacing aren't a spelling worth pointing out. */
const letters = (text: string) => text.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

export interface TypeTheAnswerQuestionProps {
  onSubmit: (selectedOptionId: number | null, submittedAnswer?: string) => void;
  isSubmitting: boolean;
  instantFeedback?: boolean;
  answerResult?: InstantFeedbackAnswerResult | null;
  isTimedOut?: boolean;
  onSelectionChange?: (optionId: number | null, textAnswer?: string) => void;
  /**
   * Seconds before the answers start their entrance — the question text types in first
   * (question-reveal.ts). Singleplayer passes it; 0 (the default) is the old timing.
   */
  revealDelay?: number;
}

export function TypeTheAnswerQuestion({
  onSubmit,
  isSubmitting,
  instantFeedback = false,
  answerResult = null,
  isTimedOut = false,
  revealDelay = 0,
  onSelectionChange,
}: TypeTheAnswerQuestionProps) {
  const [answer, setAnswer] = useState<string>("");

  // Sync current text to parent ref
  useEffect(() => {
    const trimmed = answer.trim();
    onSelectionChange?.(null, trimmed || undefined);
  }, [answer, onSelectionChange]);

  const handleSubmit = () => {
    const trimmedAnswer = answer.trim();
    onSubmit(null, trimmedAnswer);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (
      e.key === "Enter" &&
      answer.trim() &&
      !isSubmitting &&
      !answerResult &&
      !isTimedOut
    ) {
      handleSubmit();
    }
  };

  const isCorrect = answerResult?.status === "Correct";
  // Whether the typed text was judged. A timed-out answer wasn't submitted, so its box stays
  // neutral; the correct answer is still shown below it.
  const isJudged = instantFeedback && !!answerResult && answerResult.status !== "TimedOut";
  const isAnswered = instantFeedback && !!answerResult;
  const isDisabled = isAnswered || isTimedOut;

  return (
    <div className="space-y-4 sm:space-y-[clamp(0.75rem,1.7dvh,1.5rem)] short:space-y-3">
      <div className="flex flex-col items-center space-y-4 sm:space-y-[clamp(0.75rem,1.7dvh,1.5rem)] short:space-y-3">
        <motion.div
          {...answerEntrance(revealDelay)}
          className="w-full max-w-2xl relative">
          <Input
            type="text"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyUp={handleKeyPress}
            placeholder="Type your answer here..."
            className={`
              h-14 sm:h-[4.5rem] text-xl sm:text-2xl text-center border-3 rounded-xl transition-all duration-300
              ${isDisabled ? "cursor-not-allowed" : ""}
              ${
                isJudged
                  ? isCorrect
                    ? "border-green-500 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300"
                    : "border-red-500 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300"
                  : ""
              }
            `}
            style={{
              borderColor:
                isJudged
                  ? isCorrect
                    ? "#10b981"
                    : "#ef4444"
                  : answer.trim()
                  ? ANSWER_SELECTED_BORDER
                  : undefined,
              backgroundColor:
                isJudged
                  ? isCorrect
                    ? "#10b98115"
                    : "#ef444415"
                  : undefined,
              borderWidth: "3px",
            }}
            disabled={isDisabled}
            autoFocus={!isDisabled}
          />

          {/* Beside the text, inside the field */}
          {isJudged && (
            <span className="absolute right-4 top-1/2 -translate-y-1/2">
              <AnswerMark kind={isCorrect ? "correct" : "incorrect"} />
            </span>
          )}
        </motion.div>

        {/* The answer, unless it is what they typed: a right one may have been accepted with a typo,
            or as another spelling (docs/quiz/typed-answer-matching.md) */}
        {instantFeedback &&
          answerResult?.correctAnswer &&
          (!isCorrect || letters(answer) !== letters(answerResult.correctAnswer)) && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="text-center p-3 sm:p-4 rounded-lg bg-gray-100 dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-700">
              <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mb-1">
                {isCorrect ? "Full answer:" : "Correct answer:"}
              </p>
              <p className="text-base sm:text-lg font-semibold text-green-700 dark:text-green-300">
                {answerResult.correctAnswer}
              </p>
            </motion.div>
          )}

        {!answerResult && !isTimedOut && (
          <motion.div
            {...answerEntrance(revealDelay + 0.2)}
            className="text-xs sm:text-sm text-gray-500 text-center">
            Press Enter or click Submit to answer
          </motion.div>
        )}
      </div>

      {/* Submit button (shared across all question types) */}
      <QuizSubmitButton
        onSubmit={handleSubmit}
        canSubmit={!!answer.trim()}
        isSubmitting={isSubmitting}
        answered={isAnswered}
        isTimedOut={isTimedOut}
        motionDelay={revealDelay + 0.15}
      />
    </div>
  );
}
