import React, { useState } from "react";
import { EditPencil } from "@/components/icons/edit-pencil";
import { PickedQuestionNotice } from "@/features/reports/components/picked-edit-notice";
import { Button } from "@/components/ui/button";
import { Form, FormDrawer } from "@/components/ui/form";
import { useNotifications } from "@/common/Notifications";
import {
  useUpdateWhatHappensNextQuestion,
  whatHappensNextSchema,
} from "../../api/What_Happens_Next-Question/what-happens-next-question";
import { useQuizForm } from "../../../Quiz/components/Create-Quiz-Form/use-quiz-form";
import type { WhatHappensNextQuestion } from "@/types/question-types";
import type { VideoCutSelection } from "@/features/what-happens-next/api/video-cuts";
import { IconButtonWithTooltip } from "../Re-Usable-Components/icon-button-with-tooltip";
import { Authorization } from "@/lib/authorization";
import { WhatHappensNextFields } from "./what-happens-next-fields";

/** The saved cut, as the editor takes it — it shows the stop frame, not a file to play (edit-copy.ts). */
const savedVideo = (q: WhatHappensNextQuestion): VideoCutSelection | null =>
  q.videoCutId
    ? { cutId: q.videoCutId, startMs: q.startMs, stopMs: q.stopMs, endMs: q.endMs, stopFrameUrl: q.stopFrameUrl ?? null }
    : null;

/**
 * Editing a What happens next? question from the question bank: the create form's fields
 * (`WhatHappensNextFields`) in the same bottom drawer, filled with the question. Replacing the
 * video makes a new cut; the old one is swept when nothing points at it (ADR 0033).
 */
export const UpdateWhatHappensNextQuestionForm: React.FC<{ question: WhatHappensNextQuestion }> = ({ question }) => {
  const { addNotification } = useNotifications();
  const { queryData } = useQuizForm();
  const [video, setVideo] = useState<VideoCutSelection | null>(() => savedVideo(question));

  const updateMutation = useUpdateWhatHappensNextQuestion({
    mutationConfig: {
      onSuccess: () => addNotification({ type: "success", title: "What Happens Next? Question Updated" }),
    },
  });

  return (
    <Authorization policyCheck="question:update" resource={question}>
      <FormDrawer
        variant="bottom"
        isDone={updateMutation.isSuccess}
        triggerButton={
          <IconButtonWithTooltip icon={<EditPencil className="size-4" />} tooltip="Edit Question" variant="icon" />
        }
        title="Update Question"
        submitButton={
          <Button
            form={`update-what-happens-next-${question.id}`}
            variant="addSave"
            className="rounded-sm text-white"
            type="submit"
            size="default"
            isPending={updateMutation.isPending}
            disabled={updateMutation.isPending}
          >
            Update
          </Button>
        }
      >
        <Form
          id={`update-what-happens-next-${question.id}`}
          className="w-full p-3 sm:p-5"
          schema={whatHappensNextSchema}
          options={{
            defaultValues: {
              id: question.id,
              text: question.text,
              explanation: question.explanation ?? "",
              categoryId: question.category.id,
              difficultyId: question.difficulty.id,
              languageId: question.language.id,
              visibility: question.visibility,
              videoCutId: question.videoCutId ?? undefined,
              answerOptions: question.answerOptions.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect })),
            },
          }}
          onSubmit={(values) => updateMutation.mutate({ data: values, questionId: question.id })}
        >
          {(methods) => (
            <WhatHappensNextFields
              methods={methods}
              video={video}
              onVideoChange={setVideo}
              categories={queryData.categories}
              difficulties={queryData.difficulties}
              languages={queryData.languages}
              defaultVisibility={question.visibility}
              // A shared question: saving unpicks the picked quizzes it's in (moderation.md §5).
              notice={<PickedQuestionNotice questionId={question.id} />}
            />
          )}
        </Form>
      </FormDrawer>
    </Authorization>
  );
};

export default UpdateWhatHappensNextQuestionForm;
