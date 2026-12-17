import { motion } from "framer-motion";
import { CheckCircle, XCircle, Clock } from "lucide-react";
import type { InstantFeedbackAnswerResult } from "../../../../../types/quiz-session-types";
import { ExplanationNote } from "@/common/QuestionExplanation";

interface FeedbackDisplayProps {
  result: InstantFeedbackAnswerResult;
  className?: string;
}

export function FeedbackDisplay({
  result,
  className = "",
}: FeedbackDisplayProps) {
  const isCorrect = result.status === "Correct";
  const isTimedOut = result.status === "TimedOut";

  // One card: the verdict on a single row, the author's "why" under it. It used to be two boxes —
  // a centred verdict slab and a separate explanation card — and on a laptop screen the pair
  // pushed Next below the fold (docs/quiz/quiz-playing-architecture.md, "Fitting one screen").
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, scale: 0.97, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={`rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 ${className}`}
      style={{
        backgroundColor: isCorrect
          ? "#10b98120"
          : isTimedOut
          ? "#f59e0b20"
          : "#ef444420",
        borderColor: isCorrect ? "#10b981" : isTimedOut ? "#f59e0b" : "#ef4444",
        borderWidth: "2px",
      }}>
      <div className="flex items-center gap-3">
        {/* Status Icon */}
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.1, type: "spring", stiffness: 200 }}
          className={`shrink-0 rounded-full p-1.5 ${
            isCorrect
              ? "bg-green-500"
              : isTimedOut
              ? "bg-yellow-500"
              : "bg-red-500"
          }`}>
          {isCorrect ? (
            <CheckCircle className="h-5 w-5 text-white" aria-hidden="true" />
          ) : isTimedOut ? (
            <Clock className="h-5 w-5 text-white" aria-hidden="true" />
          ) : (
            <XCircle className="h-5 w-5 text-white" aria-hidden="true" />
          )}
        </motion.div>

        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
          className={`text-base font-semibold sm:text-lg ${
            isCorrect
              ? "text-green-700 dark:text-green-300"
              : isTimedOut
              ? "text-yellow-700 dark:text-yellow-300"
              : "text-red-700 dark:text-red-300"
          }`}>
          {isCorrect ? "Correct!" : isTimedOut ? "Time's Up!" : "Incorrect"}
        </motion.span>

        {/* Time spent indicator */}
        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="ml-auto text-xs text-muted-foreground">
          {result.timeSpentInSeconds.toFixed(1)}s
        </motion.span>
      </div>

      {/* The author's "why" — sent right or wrong, since a lucky guess is exactly when it is worth
          reading (docs/quiz/question-explanations.md). Auto-advance waits longer while it is on
          screen, within the reading allowance the session's deadline grants. Inside the verdict
          card, so it reads as part of the result rather than a second panel. */}
      {result.explanation && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.25 }}>
          <ExplanationNote
            explanation={result.explanation}
            className="mt-2 border-0 border-t border-foreground/10 bg-transparent px-0 pb-0 pt-2 sm:pl-11"
          />
        </motion.div>
      )}
    </motion.div>
  );
}
