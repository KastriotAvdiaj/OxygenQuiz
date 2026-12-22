import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { CheckCircle, XCircle, ListChecks, CircleDot } from "lucide-react";
import type {
  CurrentQuestion,
  InstantFeedbackAnswerResult,
} from "../../../../../../types/quiz-session-types";
import { QuizSubmitButton } from "../quiz-submit-button";
import { ANSWER_STAGGER, answerEntrance } from "../question-reveal";
import {
  ANSWER_SELECTED_BACKGROUND,
  ANSWER_SELECTED_BORDER,
  OPTION_SCALE_TRANSITION,
} from "../answer-colors";

interface MultipleChoiceQuestionProps {
  question: CurrentQuestion;
  onSubmit: (selectedOptionId: number | null, submittedAnswer?: string) => void;
  isSubmitting: boolean;
  instantFeedback?: boolean;
  answerResult?: InstantFeedbackAnswerResult | null;
  isTimedOut?: boolean;
  onSelectionChange?: (optionId: number | null, textAnswer?: string) => void;
  /**
   * The first click on an option *is* the answer — no second click, no Submit button.
   * Single-select only (a multi-select question still needs the button to finish picking).
   * Used by the landing page's sample question (docs/home/landing-page.md); the real game
   * keeps select-then-confirm so a misclick costs nothing.
   */
  submitOnSelect?: boolean;
  /**
   * Seconds before the answers start their entrance — the question text types in first
   * (question-reveal.ts). Singleplayer passes it; 0 (the default) is the old timing.
   */
  revealDelay?: number;
}

/** About as many characters as two lines of an option hold on a 390px phone. */
const TWO_PHONE_LINES = 60;

export function MultipleChoiceQuestion({
  question,
  onSubmit,
  isSubmitting,
  instantFeedback = false,
  answerResult = null,
  isTimedOut = false,
  onSelectionChange,
  submitOnSelect = false,
  revealDelay = 0,
}: MultipleChoiceQuestionProps) {
  // Multi-select questions accept more than one correct option.
  const isMulti = !!question.allowMultipleSelections;

  // Unified selection state (single-select simply never holds more than one id).
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Sync selection to parent ref (kept for potential future use).
  useEffect(() => {
    onSelectionChange?.(selectedIds[0] ?? null);
  }, [selectedIds, onSelectionChange]);

  const submitSelection = () => {
    if (isMulti) {
      // Submit the chosen ids as a CSV through the existing submittedAnswer channel.
      onSubmit(null, selectedIds.join(","));
    } else {
      onSubmit(selectedIds[0] ?? null);
    }
  };

  const handleOptionClick = (optionId: number) => {
    if (isTimedOut) return;

    if (isMulti) {
      // Toggle; submit happens via the button.
      setSelectedIds((prev) =>
        prev.includes(optionId)
          ? prev.filter((id) => id !== optionId)
          : [...prev, optionId],
      );
    } else if (submitOnSelect) {
      setSelectedIds([optionId]);
      onSubmit(optionId);
    } else if (selectedIds[0] === optionId) {
      // Double-click on the already-selected option locks it in and submits.
      onSubmit(optionId);
    } else {
      setSelectedIds([optionId]);
    }
  };

  // Correct option ids reported by instant feedback (multi list, or the single id).
  const correctIds =
    answerResult?.correctOptionIds ??
    (answerResult?.correctOptionId != null
      ? [answerResult.correctOptionId]
      : []);

  const getFeedbackState = (
    optionId: number,
  ): "correct" | "incorrect" | "default" => {
    if (!instantFeedback || !answerResult) return "default";

    // On a correct answer the backend omits the correct ids, so treat the user's
    // own selection as correct; otherwise highlight the actual correct option(s).
    if (answerResult.status === "Correct") {
      return selectedIds.includes(optionId) ? "correct" : "default";
    }
    if (correctIds.includes(optionId)) return "correct";
    // A timed-out pick was never submitted, so it isn't wrong — only the key is shown.
    if (selectedIds.includes(optionId) && answerResult.status !== "TimedOut") return "incorrect";
    return "default";
  };

  const isAnswered = instantFeedback && !!answerResult;
  const longestOption = Math.max(0, ...question.options.map((option) => option.text.length));
  const indicatorRadius = isMulti ? "rounded-md" : "rounded-full";

  return (
    // Compact base spacing/padding: phones must fit question + options + submit
    // in one viewport (docs/RESPONSIVE.md).
    <div className="space-y-3 sm:space-y-6 short:space-y-3">
      {/* Selection-mode indicator — tells the user how many options to pick */}
      <div className="flex justify-center">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs sm:text-sm font-medium border ${
            isMulti
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-gray-300 dark:border-gray-600 text-muted-foreground"
          }`}
        >
          {isMulti ? (
            <ListChecks className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          ) : (
            <CircleDot className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          )}
          {isMulti ? "Select all that apply" : "Choose one"}
        </span>
      </div>

      {/* auto-rows-fr: every option is as tall as the tallest, in every row. Sized to its own text,
          the long one stood out — often the right one — and its neighbour left a hole beside it.
          Not on a phone when one runs to three lines: four that tall, stacked, put the last answer
          under Submit, with the clock running. */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4 short:gap-3 ${
          longestOption > TWO_PHONE_LINES ? "sm:auto-rows-fr" : "auto-rows-fr"
        }`}
      >
        {question.options.map((option, index) => {
          const feedbackState = getFeedbackState(option.id);
          const isSelected = selectedIds.includes(option.id);
          const isDisabled = isAnswered || isTimedOut;

          return (
            <motion.div
              key={option.id}
              {...answerEntrance(revealDelay + index * ANSWER_STAGGER, OPTION_SCALE_TRANSITION)}
              whileHover={{ scale: isDisabled ? 1 : 1.02 }}
              whileTap={{ scale: isDisabled ? 1 : 0.98 }}
            >
              <button
                onClick={() => !isDisabled && handleOptionClick(option.id)}
                disabled={isDisabled}
                className={`
                  h-full w-full p-2.5 sm:p-4 short:p-3 rounded-xl border-2 transition-all duration-300
                  flex items-center gap-3 sm:gap-4 text-left group
                  ${isSelected && !answerResult ? "shadow-lg transform scale-[1.02]" : ""}
                  ${feedbackState === "correct" ? "border-green-500 bg-green-50 dark:bg-green-900/20" : ""}
                  ${feedbackState === "incorrect" ? "border-red-500 bg-red-50 dark:bg-red-900/20" : ""}
                  ${feedbackState === "default" && isSelected ? `bg-opacity-10` : ""}
                  ${
                    feedbackState === "default" && !isSelected
                      ? "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 bg-white dark:bg-gray-800"
                      : ""
                  }
                `}
                style={{
                  borderColor:
                    feedbackState === "correct"
                      ? "#10b981"
                      : feedbackState === "incorrect"
                        ? "#ef4444"
                        : isSelected
                          ? ANSWER_SELECTED_BORDER
                          : undefined,
                  backgroundColor:
                    feedbackState === "correct"
                      ? "#10b98115"
                      : feedbackState === "incorrect"
                        ? "#ef444415"
                        : isSelected
                          ? ANSWER_SELECTED_BACKGROUND
                          : undefined,
                }}
              >
                {/* Option indicator — square (checkbox) for multi-select, round (radio) for single */}
                <div
                  className={`
                    w-5 h-5 sm:w-6 sm:h-6 ${indicatorRadius} border-2 flex items-center justify-center
                    transition-all duration-200 shrink-0
                  `}
                  style={{
                    borderColor:
                      feedbackState === "correct"
                        ? "#10b981"
                        : feedbackState === "incorrect"
                          ? "#ef4444"
                          : isSelected
                            ? ANSWER_SELECTED_BORDER
                            : "#d1d5db",
                    // The indicator fills solid on selection — the icon inside is white,
                    // so this one takes the opaque token, not the faint wash.
                    backgroundColor:
                      feedbackState === "correct"
                        ? "#10b981"
                        : feedbackState === "incorrect"
                          ? "#ef4444"
                          : isSelected
                            ? ANSWER_SELECTED_BORDER
                            : "transparent",
                  }}
                >
                  {feedbackState === "correct" ? (
                    <CheckCircle className="w-3 h-3 sm:w-4 sm:h-4 text-white" />
                  ) : feedbackState === "incorrect" ? (
                    <XCircle className="w-3 h-3 sm:w-4 sm:h-4 text-white" />
                  ) : isSelected ? (
                    isMulti ? (
                      <CheckCircle className="w-3 h-3 sm:w-4 sm:h-4 text-white" />
                    ) : (
                      <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-white" />
                    )
                  ) : (
                    <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-gray-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                  )}
                </div>

                {/* Option text */}
                <span
                  className={`
                    text-base sm:text-lg font-medium flex-1 transition-colors
                    ${feedbackState === "correct" ? "text-green-700 dark:text-green-300" : ""}
                    ${feedbackState === "incorrect" ? "text-red-700 dark:text-red-300" : ""}
                    ${feedbackState === "default" ? "text-gray-900 dark:text-gray-100" : ""}
                  `}
                >
                  {option.text}
                </span>

                {/* Feedback icon. Its place is kept from the start: arriving with the answer, it
                    narrowed the text, and a line that wrapped then would resize every option. */}
                {instantFeedback && (
                  <span className="h-5 w-5 shrink-0 sm:h-6 sm:w-6">
                    {feedbackState !== "default" && (
                      <motion.span className="block" initial={{ scale: 0 }} animate={{ scale: 1 }}>
                        {feedbackState === "correct" ? (
                          <CheckCircle className="h-5 w-5 text-green-600 sm:h-6 sm:w-6" />
                        ) : (
                          <XCircle className="h-5 w-5 text-red-600 sm:h-6 sm:w-6" />
                        )}
                      </motion.span>
                    )}
                  </span>
                )}
              </button>
            </motion.div>
          );
        })}
      </div>

      {/* Submit button + hint (shared across all question types) */}
      {!(submitOnSelect && !isMulti) && (
      <QuizSubmitButton
        onSubmit={submitSelection}
        canSubmit={selectedIds.length > 0}
        isSubmitting={isSubmitting}
        answered={isAnswered}
        isTimedOut={isTimedOut}
        motionDelay={revealDelay + 0.25}
        hint={
          selectedIds.length > 0
            ? isMulti
              ? `${selectedIds.length} selected — Submit when you've picked all that apply`
              : "Click the same option again to lock in"
            : undefined
        }
      />
      )}
    </div>
  );
}
