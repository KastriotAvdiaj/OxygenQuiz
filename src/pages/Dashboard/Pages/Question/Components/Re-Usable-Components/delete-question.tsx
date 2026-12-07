import { useState } from "react";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { useNotifications } from "@/common/Notifications";
import { useDeleteQuestion } from "../../api/delete-question";
import { useQuestionUsage } from "../../api/get-question-usage";
import { Trash, Trash2 } from "lucide-react";
import { AnyQuestion, QuestionType } from "@/types/question-types";
import { Authorization } from "@/lib/authorization";
import { IconButtonWithTooltip } from "./icon-button-with-tooltip";
import { LiftedButton } from "@/common/LiftedButton";
import { QuestionUsageList } from "./question-usage";

interface DeleteUserProps {
  questionType: QuestionType;
  question: AnyQuestion;
}

/**
 * Delete a question from the bank (docs/quiz/question-bank.md, "Deleting"). The dialog says where
 * it's used before you press anything: in a quiz now, Delete is off and the quizzes are listed (it
 * has to come out of them first); only in history — a deleted quiz, an older version — it's
 * deleted from the bank and kept for the results that point at it. Until 2026-12-03 it only said
 * "being used in a quiz" after the click, and counted deleted quizzes too.
 */
export const DeleteQuestion = ({ questionType, question }: DeleteUserProps) => {
  const [open, setOpen] = useState(false);
  const { addNotification } = useNotifications();
  const usage = useQuestionUsage(question.id, open);
  const deleteQuestionMutation = useDeleteQuestion({
    mutationConfig: {
      onSuccess: () => {
        setOpen(false);
        addNotification({ type: "success", title: "Question Deleted" });
      },
    },
    questionType,
  });

  const blocked = usage.data ? !usage.data.canDelete : false;
  const body = !usage.data
    ? "Are you sure you want to delete this question?"
    : blocked
      ? "It's in these quizzes, so it can't be deleted yet. Take it out of them first."
      : usage.data.keptForHistory
        ? "It leaves the question bank. Results already played on it keep showing it."
        : "Are you sure you want to delete this question? This can't be undone.";

  return (
    <Authorization policyCheck="question:delete" resource={question}>
      <ConfirmationDialog
        isOpen={open}
        onOpenChange={setOpen}
        icon="danger"
        title={blocked ? "Still in a quiz" : "Delete Question"}
        body={body}
        triggerButton={
          <IconButtonWithTooltip
            icon={<Trash className="w-4 h-4" />}
            tooltip="Delete Question"
            variant="icon"
            className="rounded-xl bg-red-400"
            liftColor="#f87171" // red-400 — depth layers match the face
          />
        }
        confirmButton={
          <LiftedButton
            isPending={deleteQuestionMutation.isPending}
            disabled={blocked || usage.isLoading || deleteQuestionMutation.isPending}
            type="button"
            className="flex w-full items-center justify-center gap-2 whitespace-nowrap bg-red-600 text-white sm:w-auto py-1 text-sm"
            liftColor="red-700"
            onClick={() => deleteQuestionMutation.mutate({ questionId: question.id })}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete
          </LiftedButton>
        }
      >
        {usage.isLoading ? (
          <div className="mt-2 h-4 w-48 animate-pulse rounded bg-muted motion-reduce:animate-none" />
        ) : usage.data && (blocked || usage.data.keptForHistory) ? (
          <QuestionUsageList usage={usage.data} className="mt-2" />
        ) : null}
      </ConfirmationDialog>
    </Authorization>
  );
};
