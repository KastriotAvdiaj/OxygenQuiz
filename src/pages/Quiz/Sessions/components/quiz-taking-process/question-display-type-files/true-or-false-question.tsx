import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import type {
  CurrentQuestion,
  InstantFeedbackAnswerResult,
} from "../../../../../../types/quiz-session-types";
import { QuizSubmitButton } from "../quiz-submit-button";
import { answerEntrance } from "../question-reveal";
import { AnswerOption, AnswerOptionMark } from "../answer-option";
import { answerState } from "../answer-state";

interface TrueOrFalseQuestionProps {
  question: CurrentQuestion;
  onSubmit: (selectedOptionId: number | null, submittedAnswer?: string) => void;
  isSubmitting: boolean;
  instantFeedback?: boolean;
  answerResult?: InstantFeedbackAnswerResult | null;
  isTimedOut?: boolean;
  onSelectionChange?: (optionId: number | null, textAnswer?: string) => void;
  /** First click answers — see the same prop on MultipleChoiceQuestion. */
  submitOnSelect?: boolean;
  /**
   * Seconds before the answers start their entrance — the question text types in first
   * (question-reveal.ts). Singleplayer passes it; 0 (the default) is the old timing.
   */
  revealDelay?: number;
}

export function TrueOrFalseQuestion({
  question,
  onSubmit,
  isSubmitting,
  instantFeedback = false,
  answerResult = null,
  isTimedOut = false,
  revealDelay = 0,
  onSelectionChange,
  submitOnSelect = false,
}: TrueOrFalseQuestionProps) {
  const [selectedOptionId, setSelectedOptionId] = useState<number | null>(null);

  // Identify the True / False options by their semantic text, not by hard-coded ids.
  // The backend fabricates exactly two options ("True", "False") for T/F questions
  // (see EntityMappers.ToCurrentQuestionDto); we submit whichever id it gave us.
  const isTrueText = (text: string) => text.trim().toLowerCase() === "true";
  const trueOption =
    question.options.find((opt) => isTrueText(opt.text)) ?? question.options[0];
  const falseOption =
    question.options.find((opt) => !isTrueText(opt.text)) ?? question.options[1];

  // Sync selection to parent ref
  useEffect(() => {
    onSelectionChange?.(selectedOptionId);
  }, [selectedOptionId, onSelectionChange]);

  const handleOptionClick = (optionId: number) => {
    if (isTimedOut) return;

    if (submitOnSelect) {
      setSelectedOptionId(optionId);
      onSubmit(optionId);
    } else if (selectedOptionId === optionId) {
      // Double-click: lock in and submit
      onSubmit(optionId);
    } else {
      setSelectedOptionId(optionId);
    }
  };

  // The key comes as the word, not an id, for these. A right answer comes back without it, and then
  // the key is what was picked.
  const key = answerResult?.correctAnswer?.trim().toLowerCase();
  const correctIds = key
    ? question.options.filter((o) => o.text.trim().toLowerCase() === key).map((o) => o.id)
    : answerResult?.status === "Correct" && selectedOptionId !== null
      ? [selectedOptionId]
      : [];

  const isAnswered = instantFeedback && !!answerResult;
  const isDisabled = isAnswered || isTimedOut;

  const renderOption = (
    option: { id: number; text: string },
    animDelay: number,
  ) => {
    const state = answerState(option.id, {
      picked: selectedOptionId === null ? [] : [selectedOptionId],
      correct: correctIds,
      judged: isAnswered,
      timedOut: answerResult?.status === "TimedOut",
    });
    const judged = state !== "idle" && state !== "selected";

    return (
      <motion.div {...answerEntrance(revealDelay + animDelay)}>
        <AnswerOption
          state={state}
          disabled={isDisabled}
          onClick={() => handleOptionClick(option.id)}
          className="min-h-14 justify-center text-lg sm:min-h-20 sm:short:min-h-[4.5rem]"
        >
          <span>{option.text}</span>
          {/* Off to the left, where the other questions' circle is, so the word doesn't move. */}
          {judged && <AnswerOptionMark state={state} className="absolute left-3 sm:left-4" />}
        </AnswerOption>
      </motion.div>
    );
  };

  return (
    // Compact base spacing: phones must fit everything in one viewport (docs/RESPONSIVE.md).
    <div className="space-y-2 sm:space-y-[clamp(0.75rem,1.7dvh,1.5rem)] sm:short:space-y-3">
      {/* pt on the row, not the shared `space-y`: two big buttons sat almost against the
          question card, which read as one block. Modest on phones — the whole question screen
          still has to fit one viewport (docs/RESPONSIVE.md). */}
      <div className="grid grid-cols-2 gap-2.5 pt-1 sm:gap-6 sm:pt-3 short:gap-4 short:pt-1 max-w-3xl mx-auto">
        {/* True Option */}
        {trueOption && renderOption(trueOption, 0)}

        {/* False Option */}
        {falseOption && renderOption(falseOption, 0.06)}
      </div>

      {/* Submit button (shared across all question types) */}
      {!submitOnSelect && (
      <QuizSubmitButton
        onSubmit={() => onSubmit(selectedOptionId)}
        canSubmit={selectedOptionId !== null}
        isSubmitting={isSubmitting}
        answered={isAnswered}
        isTimedOut={isTimedOut}
        motionDelay={revealDelay + 0.2}
        hint={
          selectedOptionId !== null
            ? "Click the same option again to lock in"
            : null
        }
      />
      )}
    </div>
  );
}
