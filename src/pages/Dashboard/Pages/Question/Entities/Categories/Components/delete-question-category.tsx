import { useNotifications } from "@/common/Notifications";
import { useDeleteQuestionCategory } from "../api/delete-question-categories";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { Trash2 } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";

type DeleteCategoryProps = {
  id: number;
};
export const DeleteQuestionCategory = ({ id }: DeleteCategoryProps) => {
  const { addNotification } = useNotifications();
  const deleteQuestionCategoryMutation = useDeleteQuestionCategory({
    mutationConfig: {
      onSuccess: () => {
        addNotification({
          type: "success",
          title: "Question Category Deleted",
        });
      },
    },
  });

  return (
    <ConfirmationDialog
      isDone={deleteQuestionCategoryMutation.isSuccess}
      icon="danger"
      title="WARNING"
      body="Many Questions may be affected. This action cannot be undone."
      triggerButton={
        <LiftedButton variant="icon" className="rounded-xl bg-red-400" backgroundColorForBorder="bg-red-500">
          <Trash2 size={16} />
        </LiftedButton>
      }
      confirmButton={
        <LiftedButton
          isPending={deleteQuestionCategoryMutation.isPending}
          type="button"
          size="sm"
          className="flex items-center gap-2 bg-red-600 text-white"
          liftColor="red-700"
          onClick={() => {
            deleteQuestionCategoryMutation.mutate({ categoryId: id });
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete Category
        </LiftedButton>
      }
    />
  );
};
