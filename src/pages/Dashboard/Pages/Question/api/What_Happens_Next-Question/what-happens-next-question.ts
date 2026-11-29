import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { explanationSchema } from "@/common/question-explanation";
import { api, apiService } from "@/lib/Api-client";
import { MutationConfig } from "@/lib/React-query";
import { myQuestionKeys, questionKeys, quizQuestionKeys } from "@/lib/query-keys";
import type { WhatHappensNextQuestion } from "@/types/question-types";

/**
 * Creating and updating a what-happens-next question (ADR 0048). One schema for both: the
 * builder sends the same shape either way, and `id` is only on the update.
 *
 * The options mirror `WhatHappensNextRules.ValidateOptions` — four, each with text, exactly one
 * what really happens; the API is the gate. The video is a cut id from `POST /api/media/video-cuts`,
 * never a URL (ADR 0032), and may still be processing.
 */
const optionSchema = z.object({
  id: z.number().int().optional(),
  text: z.string().trim().min(1, "Every option needs some text"),
  isCorrect: z.boolean(),
});

export const whatHappensNextSchema = z.object({
  id: z.number().int().optional(),
  text: z.string().min(1, "Question is required"),
  difficultyId: z.number().int().positive({ message: "Difficulty is required" }),
  categoryId: z.number().int().positive("Choose a category"),
  languageId: z.number().int().positive("Choose a language"),
  explanation: explanationSchema,
  visibility: z.string().optional().default("Private"),
  videoCutId: z.string({ required_error: "Upload a video and choose where it stops" }).uuid("Upload a video and choose where it stops"),
  answerOptions: z
    .array(optionSchema)
    .length(4, "A What happens next? question has exactly 4 options")
    .refine((o) => o.filter((x) => x.isCorrect).length === 1, "Mark the one option that really happens"),
});

export type WhatHappensNextInput = z.infer<typeof whatHappensNextSchema>;

export const createWhatHappensNextQuestion = ({ data }: { data: WhatHappensNextInput }): Promise<WhatHappensNextQuestion> =>
  apiService.post("/questions/whathappensnext", data);

export const updateWhatHappensNextQuestion = ({
  data,
  questionId,
  params,
}: {
  data: WhatHappensNextInput;
  questionId: number;
  params?: { fromQuizBuilder: true; quizId?: number };
}) => api.put(`/questions/whathappensnext/${questionId}`, { ...data, id: questionId }, { params });

export const useCreateWhatHappensNextQuestion = ({
  mutationConfig,
}: { mutationConfig?: MutationConfig<typeof createWhatHappensNextQuestion> } = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...rest } = mutationConfig || {};
  return useMutation({
    mutationFn: createWhatHappensNextQuestion,
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: questionKeys.all });
      queryClient.invalidateQueries({ queryKey: myQuestionKeys.all });
      onSuccess?.(...args);
    },
    ...rest,
  });
};

export const useUpdateWhatHappensNextQuestion = ({
  mutationConfig,
}: { mutationConfig?: MutationConfig<typeof updateWhatHappensNextQuestion> } = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...rest } = mutationConfig || {};
  return useMutation({
    mutationFn: updateWhatHappensNextQuestion,
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: questionKeys.all });
      queryClient.invalidateQueries({ queryKey: myQuestionKeys.all });
      queryClient.invalidateQueries({ queryKey: quizQuestionKeys.all });
      onSuccess?.(...args);
    },
    ...rest,
  });
};
