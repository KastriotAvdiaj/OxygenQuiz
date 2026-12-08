import { useNotifications } from "@/common/Notifications";
import { useDeleteQuestionDifficulty } from "../api/delete-question-difficulty";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { Trash2 } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";

type DeleteDifficultyProps = {
  id: number;
};
export const DeleteQuestionDifficulty = ({ id }: DeleteDifficultyProps) => {
  const { addNotification } = useNotifications();
  const deleteQuestionDifficultyMutation = useDeleteQuestionDifficulty({
    mutationConfig: {
      onSuccess: () => {
        addNotification({
          type: "success",
          title: "Question Difficulty Deleted",
        });
      },
    },
  });

  return (
    <ConfirmationDialog
      isDone={deleteQuestionDifficultyMutation.isSuccess}
      icon="danger"
      title="Delete Question Difficulty"
      body="This action cannot be undone."
      triggerButton={
        <LiftedButton variant="icon" className="rounded-xl bg-red-400" backgroundColorForBorder="bg-red-500">
          <Trash2 size={16} />
        </LiftedButton>
      }
      confirmButton={
        <LiftedButton
          isPending={deleteQuestionDifficultyMutation.isPending}
          type="button"
          size="sm"
          className="flex items-center gap-2 bg-red-600 text-white"
          liftColor="red-700"
          onClick={() => {
            deleteQuestionDifficultyMutation.mutate({ difficultyId: id });
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete Difficulty
        </LiftedButton>
      }
    />
  );
};
