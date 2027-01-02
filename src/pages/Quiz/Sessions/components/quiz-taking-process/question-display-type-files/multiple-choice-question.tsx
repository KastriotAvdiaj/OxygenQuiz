import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { ListChecks, CircleDot } from "lucide-react";
import type {
  CurrentQuestion,
  InstantFeedbackAnswerResult,
} from "../../../../../../types/quiz-session-types";
import { QuizSubmitButton } from "../quiz-submit-button";
import { ANSWER_STAGGER, answerEntrance } from "../question-reveal";
import { AnswerOption, AnswerOptionMark } from "../answer-option";
import { answerState } from "../answer-state";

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

  // The key as instant feedback sends it: several ids, or one. A right answer comes back without
  // it, and then the key is what was picked.
  const reportedIds =
    answerResult?.correctOptionIds ??
    (answerResult?.correctOptionId != null ? [answerResult.correctOptionId] : []);
  const correctIds =
    reportedIds.length === 0 && answerResult?.status === "Correct" ? selectedIds : reportedIds;

  const isAnswered = instantFeedback && !!answerResult;
  const longestOption = Math.max(0, ...question.options.map((option) => option.text.length));

  return (
    // Compact base spacing/padding: phones must fit question + options + submit
    // in one viewport (docs/RESPONSIVE.md).
    <div className="space-y-2 sm:space-y-[clamp(0.75rem,1.7dvh,1.5rem)] sm:short:space-y-3">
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
          const isDisabled = isAnswered || isTimedOut;
          const state = answerState(option.id, {
            picked: selectedIds,
            correct: correctIds,
            judged: isAnswered,
            timedOut: answerResult?.status === "TimedOut",
          });

          return (
            <motion.div key={option.id} {...answerEntrance(revealDelay + index * ANSWER_STAGGER)}>
              <AnswerOption
                state={state}
                disabled={isDisabled}
                onClick={() => handleOptionClick(option.id)}
                compact={longestOption > TWO_PHONE_LINES || !!question.mediaUrl}
              >
                <AnswerOptionMark state={state} multi={isMulti} />
                <span className="min-w-0 flex-1 break-words">{option.text}</span>
              </AnswerOption>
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
            : null
        }
      />
      )}
    </div>
  );
}
