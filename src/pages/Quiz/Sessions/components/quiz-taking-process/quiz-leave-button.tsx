import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { LiftedButton } from "@/common/LiftedButton";

export interface QuizLeaveButtonProps {
  /** Where the player goes once they confirm. */
  onLeave: () => void;
  /** Hidden while a submission is in flight, so leaving cannot race an answer being graded. */
  disabled?: boolean;
  /** Over a video (a full-screen Video question quiz): white on a dark chip, so it reads on
   *  any picture in either theme. */
  overMedia?: boolean;
}

/**
 * The way out of a quiz that is under way.
 *
 * <b>Why this exists at all.</b> The play route hides the site header — it ate a row of viewport
 * on phones and pushed the submit button below the fold — and the comment in `Router.tsx` says
 * players "leave via the quiz's own back/finish actions". There was a finish action and no back
 * one, so the only exits from a started quiz were answering every question or the browser's back
 * button. This is the missing half.
 *
 * <b>Why it confirms.</b> Not because leaving is destructive — it isn't, see below — but because
 * the button sits a thumb's width from the answer options on a phone, and a mis-tap that silently
 * ends a run the player is halfway through is a bad trade for one tap saved.
 *
 * <b>Leaving does not abandon the session.</b> No API call: the session stays active server-side,
 * so returning to this quiz shows the resume screen ("Pick up where you left off") with Resume and
 * Start over. That screen already existed and already handles this case, which is why the honest copy
 * here is "your progress is saved" rather than a warning about losing it. If leaving should
 * instead abandon, that is a deliberate product change and needs the abandon call plus different
 * wording — do not let the two drift apart.
 */
export const QuizLeaveButton = ({
  onLeave,
  disabled = false,
  overMedia = false,
}: QuizLeaveButtonProps) => (
  <ConfirmationDialog
    // No icon on purpose: leaving is reversible and the session is kept, so an alert glyph would
    // dress up a routine choice as a warning.
    title="Leave this quiz?"
    body={
      "Your progress is saved. When you come back to this quiz you can pick up where you left " +
      "off, or start again from the beginning."
    }
    cancelButtonText="Keep playing"
    triggerButton={
      <Button
        variant="ghost"
        size="sm"
        disabled={disabled}
        aria-label="Leave quiz"
        className={
          overMedia
            ? "gap-1.5 bg-black/40 text-white hover:bg-black/60 hover:text-white"
            : // On a phone it stands beside the timer, at the timer's size.
              "h-12 w-12 gap-1.5 rounded-full border border-foreground/20 p-0 text-muted-foreground hover:text-foreground sm:h-8 sm:w-auto sm:rounded-md sm:border-0 sm:px-3"
        }
      >
        <LogOut className="h-4 w-4" />
        <span className="hidden sm:inline">Leave</span>
      </Button>
    }
    confirmButton={
      <LiftedButton
        type="button"
        size="sm"
        className="flex items-center gap-2 bg-red-600 text-white"
        liftColor="red-700"
        onClick={onLeave}
      >
        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
        Leave quiz
      </LiftedButton>
    }
  />
);
