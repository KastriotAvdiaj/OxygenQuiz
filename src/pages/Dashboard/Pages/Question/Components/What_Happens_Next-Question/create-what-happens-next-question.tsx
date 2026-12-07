import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Form, FormDrawer } from "@/components/ui/form";
import {
  useCreateWhatHappensNextQuestion,
  whatHappensNextSchema,
} from "../../api/What_Happens_Next-Question/what-happens-next-question";
import { AddQuestionButton, QuestionTypeButton } from "../question-type-button";
import { useNewQuestionVisibility } from "../../Entities/select-visibility";
import { useCreateAnother } from "../use-create-another";
import { QuestionType, QuestionCategory, QuestionDifficulty, QuestionLanguage } from "@/types/question-types";
import type { VideoCutSelection } from "@/features/what-happens-next/api/video-cuts";
import { OPTION_LETTERS, WhatHappensNextFields } from "./what-happens-next-fields";

interface CreateWhatHappensNextQuestionFormProps {
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  languages: QuestionLanguage[];
  onSuccess?: () => void;
  /** Render the trigger as the empty list's "Add a question" instead of a type card. */
  emptyState?: boolean;
}

/**
 * The question bank's create form for a What happens next? question (ADR 0048,
 * docs/quiz/question-bank.md "Creating"): the video — uploaded and cut in place — the question,
 * four options with exactly one marked as what really happens, and the usual category,
 * difficulty, language, visibility and explanation.
 *
 * In a drawer from the **bottom**, not the right like the other three types: the video cut
 * editor needs a preview and a scrubber wide enough to pick a frame with, which a 540px side
 * panel can't give it. Two columns on a wide screen — the video on the left, the words on the
 * right — one on a narrow one.
 *
 * Same batch behaviour as the other create forms (use-create-another.ts): it stays open after a
 * save, keeps the category, difficulty and language, and starts the next one empty — video too.
 */
export const CreateWhatHappensNextQuestionForm: React.FC<CreateWhatHappensNextQuestionFormProps> = ({
  categories,
  difficulties,
  languages,
  onSuccess,
  emptyState,
}) => {
  const [video, setVideo] = useState<VideoCutSelection | null>(null);
  const batch = useCreateAnother(onSuccess);
  const newVisibility = useNewQuestionVisibility();

  const createQuestionMutation = useCreateWhatHappensNextQuestion({
    mutationConfig: {
      // No toast: the drawer's "Question created" pill confirms it, on the submit button.
      onSuccess: (_created, { data }) => {
        setVideo(null);
        batch.markSaved(data);
      },
    },
  });

  return (
    <FormDrawer
      variant="bottom"
      isDone={false}
      savedSignal={batch.savedCount}
      savedMessage="Question created"
      onClosed={batch.handleClosed}
      triggerButton={
        emptyState ? (
          <AddQuestionButton />
        ) : (
          <QuestionTypeButton questionType={QuestionType.WhatHappensNext} label="What Happens Next?" />
        )
      }
      title="Create a What Happens Next? Question"
      submitButton={
        <Button
          form="create-what-happens-next-question"
          variant="addSave"
          className="rounded-sm text-white"
          type="submit"
          size="default"
          isPending={createQuestionMutation.isPending}
          disabled={createQuestionMutation.isPending}
        >
          Submit
        </Button>
      }
    >
      <Form
        key={batch.formKey}
        id="create-what-happens-next-question"
        className="w-full p-3 sm:p-5"
        onSubmit={(values) => createQuestionMutation.mutate({ data: values })}
        schema={whatHappensNextSchema}
        options={{
          defaultValues: {
            text: "",
            difficultyId: batch.carried.difficultyId,
            categoryId: batch.carried.categoryId,
            languageId: batch.carried.languageId,
            visibility: newVisibility,
            answerOptions: OPTION_LETTERS.map(() => ({ text: "", isCorrect: false })),
          },
        }}
      >
        {(methods) => (
          <WhatHappensNextFields
            methods={methods}
            video={video}
            onVideoChange={setVideo}
            categories={categories}
            difficulties={difficulties}
            languages={languages}
            defaultVisibility={newVisibility}
          />
        )}
      </Form>
    </FormDrawer>
  );
};

export default CreateWhatHappensNextQuestionForm;
