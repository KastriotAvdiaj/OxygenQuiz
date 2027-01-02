import { motion } from "framer-motion";
import { answerEntrance } from "./question-reveal";
import { LiftedButton } from "@/common/LiftedButton";

interface QuizSubmitButtonProps {
  /** Fire the submission. The caller supplies the type-specific answer payload. */
  onSubmit: () => void;
  /** Type-specific: does the user currently have a valid answer selected/typed? */
  canSubmit: boolean;
  /** Network in flight — shows the spinner and blocks re-clicks. */
  isSubmitting: boolean;
  /** Instant-feedback result has arrived (question is answered). Hides the button. */
  answered: boolean;
  /** Timer ran out. Hides the button. */
  isTimedOut: boolean;
  /**
   * Helper line under the button (e.g. "Click the same option again to lock in"). `null` keeps its
   * line free while there is nothing to say: the screen is centred, so a line that came and went
   * would move the question and the answers up under the pointer. Leave it out for no line at all.
   */
  hint?: string | null;
  /** Stagger delay for the entrance animation, to match each question layout. */
  motionDelay?: number;
  /**
   * Pin the button to the bottom of the screen while the answers run past it (default). Off for
   * a layout with no page scroll to pin against — the full-screen what-happens-next stage.
   */
  pinned?: boolean;
}

/**
 * The single Submit button for every question type in the quiz-taking flow.
 *
 * Previously each question-type component (multiple-choice / true-or-false / type-the-answer)
 * rendered its own near-identical copy of this button, which had already drifted out of sync.
 * They now all render this one component, so styling, the loading spinner, the visibility rule,
 * and the disabled logic live in exactly one place. Only the *answer* stays type-specific —
 * each caller decides `canSubmit` and what `onSubmit` submits.
 *
 * Shared by singleplayer (`QuestionDisplay`) and multiplayer (`MultiplayerQuestionView`).
 */
export function QuizSubmitButton({
  onSubmit,
  canSubmit,
  isSubmitting,
  answered,
  isTimedOut,
  hint,
  motionDelay = 0.3,
  pinned = true,
}: QuizSubmitButtonProps) {
  // Hidden once the question is answered (feedback showing) or the timer expired.
  if (answered || isTimedOut) return null;

  return (
    // Pinned: `sticky bottom-0` keeps Submit on screen when a picture or a long question pushes
    // the answers past the fold — the answer bar of Duolingo and most quiz apps. Where it all fits
    // it sits in place as before. The fade behind it is the page colour, so it is invisible
    // until answers scroll under it (docs/quiz/quiz-playing-architecture.md, "Fitting one screen").
    <motion.div
      className={
        pinned
          ? "sticky bottom-0 z-20 -mx-3 flex flex-col items-center gap-1 bg-gradient-to-t from-background from-70% to-transparent px-3 pb-2 pt-3 sm:-mx-4 sm:gap-2 sm:px-4 sm:pb-3 sm:pt-4 sm:short:pt-3"
          : "flex flex-col items-center gap-2 pt-2 sm:pt-4"
      }
      {...answerEntrance(motionDelay)}
    >
      <LiftedButton
        onClick={onSubmit}
        disabled={!canSubmit || isSubmitting}
        // Normal CTA proportions on every size (the old sm:py-6 was a slab);
        // matches the Next button in quiz-interface.tsx (docs/RESPONSIVE.md).
        className="px-6 py-2.5 sm:px-8 sm:py-3 short:py-2 text-lg sm:text-xl font-semibold rounded-xl min-w-[160px] sm:min-w-[200px] bg-primary text-white"
      >
        {isSubmitting ? (
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 sm:w-5 sm:h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            Submitting...
          </div>
        ) : (
          "Submit"
        )}
      </LiftedButton>

      {hint !== undefined && (
        <p className="min-h-4 text-center text-xs text-muted-foreground">
          {hint && <span className="animate-in fade-in duration-300">{hint}</span>}
        </p>
      )}
    </motion.div>
  );
}
