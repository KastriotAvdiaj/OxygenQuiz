import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useQuiz } from "../Quiz-questions-context";
import { mixedNoticeFlag } from "../mixed-questions";

/**
 * Said once, when an add makes the quiz mix What happens next? clips with other question types
 * (mixed-questions.ts; docs/quiz/what-happens-next-questions.md, "Mixing clips with other
 * questions"). Not a refusal — a mixed quiz is allowed — but each cost below is real, and none is
 * visible from the builder: the author would find them only when hosting fails or the quiz plays.
 *
 * Its own dialog rather than `ConfirmationDialog`: both of its buttons do something (keep, or
 * remove what was just added), where that one's second button only closes.
 */
export function MixedQuestionsNotice() {
  const { mixNotice, closeMixNotice, removeQuestionFromQuiz } = useQuiz();
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const many = (mixNotice?.addedIds.length ?? 0) > 1;

  const close = () => {
    if (dontShowAgain) mixedNoticeFlag.markSeen();
    setDontShowAgain(false);
    closeMixNotice();
  };

  const removeAdded = () => {
    mixNotice?.addedIds.forEach((id) => removeQuestionFromQuiz(id));
    close();
  };

  return (
    <Dialog open={mixNotice !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Clips mixed with other questions</DialogTitle>
          <DialogDescription>
            This quiz now has What happens next? clips and other kinds of question. That works, but:
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>
            <strong className="text-foreground">It can only be played solo.</strong> A quiz with a clip can&apos;t be
            hosted for a class or played together.
          </li>
          <li>
            <strong className="text-foreground">It won&apos;t play full-screen.</strong> Only a quiz of clips alone does;
            here every question keeps the usual size.
          </li>
          <li>
            <strong className="text-foreground">Its pace jumps.</strong> A clip plays before its clock starts and its
            reveal after, so it runs longer than the questions around it.
          </li>
        </ul>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox checked={dontShowAgain} onCheckedChange={(v) => setDontShowAgain(v === true)} />
          Don&apos;t show this again
        </label>
        <DialogFooter className="gap-2 sm:gap-0">
          <LiftedButton type="button" size="sm" onClick={close} className="flex items-center gap-2">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Keep {many ? "them" : "it"}
          </LiftedButton>
          <LiftedButton
            type="button"
            size="sm"
            onClick={removeAdded}
            className="flex items-center gap-2 border border-foreground/30 bg-background text-foreground"
            liftColor="muted"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Remove {many ? "them" : "it"}
          </LiftedButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
