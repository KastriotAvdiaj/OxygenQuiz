import type { ReactNode } from "react";
import { motion } from "framer-motion";
import type { InstantFeedbackAnswerResult } from "../../../../../types/quiz-session-types";
import { ExplanationNote } from "@/common/QuestionExplanation";
import { cn } from "@/utils/cn";
import { AnswerMark } from "./answer-mark";

interface FeedbackDisplayProps {
  result: InstantFeedbackAnswerResult;
  /** What happens next, beside the answer time: "next in 3s". */
  note?: string | null;
  /** Next or Finish, at the other end of the line. */
  action?: ReactNode;
}

const VERDICTS = {
  correct: { word: "Correct!", colour: "text-green-700 dark:text-green-300" },
  incorrect: { word: "Incorrect", colour: "text-red-700 dark:text-red-300" },
  timedOut: { word: "Time's Up!", colour: "text-yellow-700 dark:text-yellow-300" },
};

/**
 * The verdict and the way on, in one line where Submit was: the word on the left, Next on the right,
 * the author's "why" above them when there is one.
 *
 * No box of its own (2026-12-22). The answers already turn green and red, so a coloured panel under
 * them said it a second time and pushed Next down. The word stays: colour alone doesn't tell everyone,
 * and it is what a screen reader hears.
 */
export function FeedbackDisplay({ result, note, action }: FeedbackDisplayProps) {
  const kind = result.status === "Correct" ? "correct" : result.status === "TimedOut" ? "timedOut" : "incorrect";
  const { word, colour } = VERDICTS[kind];

  return (
    <div>
      {/* Sent right or wrong, since a lucky guess is exactly when it is worth reading
          (docs/quiz/question-explanations.md). Auto-advance waits longer while it is on screen. */}
      {result.explanation && (
        <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.25 }}>
          <ExplanationNote explanation={result.explanation} className="mb-3" />
        </motion.div>
      )}

      <div className="flex min-h-12 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <AnswerMark kind={kind} className="h-8 w-8 sm:h-9 sm:w-9" />
          <div className="min-w-0">
            {/* Only the word is announced: the countdown beside it changes every second. */}
            <p role="status" className={cn("text-lg font-bold leading-tight sm:text-xl", colour)}>
              {word}
            </p>
            <p className="text-xs tabular-nums text-muted-foreground sm:text-sm">
              {result.timeSpentInSeconds.toFixed(1)}s{note && ` · ${note}`}
            </p>
          </div>
        </div>
        {action}
      </div>
    </div>
  );
}
