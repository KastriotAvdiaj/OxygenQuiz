import { useNotifications } from "@/common/Notifications";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { Trash2 } from "lucide-react";
import { useDeleteQuestionLanguage } from "../api/delete-question-language";
import { LiftedButton } from "@/common/LiftedButton";

type DeleteLanguageProps = {
  id: number;
};
export const DeleteQuestionLanguage = ({ id }: DeleteLanguageProps) => {
  const { addNotification } = useNotifications();
  const deleteQuestionLanguageMutation = useDeleteQuestionLanguage({
    mutationConfig: {
      onSuccess: () => {
        addNotification({
          type: "success",
          title: "Question Language Deleted",
        });
      },
    },
  });

  return (
    <ConfirmationDialog
      isDone={deleteQuestionLanguageMutation.isSuccess}
      icon="danger"
      title="Delete Question Language"
      body="This action cannot be undone."
      triggerButton={
        <LiftedButton variant="icon" className="rounded-xl bg-red-400" backgroundColorForBorder="bg-red-500">
          <Trash2 size={16} />
        </LiftedButton>
      }
      confirmButton={
        <LiftedButton
          isPending={deleteQuestionLanguageMutation.isPending}
          type="button"
          size="sm"
          className="flex items-center gap-2 bg-red-600 text-white"
          liftColor="red-700"
          onClick={() => {
            deleteQuestionLanguageMutation.mutate({ languageId: id });
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete Language
        </LiftedButton>
      }
    />
  );
};
