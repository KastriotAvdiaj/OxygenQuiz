import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/Api-client";
import { questionKeys } from "@/lib/query-keys";

/**
 * Where a question is used (`GET /questions/{id}/usage`, `QuestionUsageDTO`) — docs/quiz/question-bank.md,
 * "Deleting". Under `questionKeys.all`, so any question change refreshes it.
 */
export type QuestionUsage = {
  /** Quizzes it is in now that the viewer may see. */
  quizzes: { id: number; title: string; status: "Draft" | "Unlisted" | "Public"; isYours: boolean; author?: string | null }[];
  /** In someone else's Draft or Unlisted quiz — counted, not named. */
  otherQuizzes: number;
  /** History: deleted quizzes, and quizzes that dropped it in a later version. */
  deletedQuizzes: number;
  olderVersions: number;
  canDelete: boolean;
  /** Deleting keeps it for the results that point at it. */
  keptForHistory: boolean;
};

export const questionUsageKey = (id: number) => [...questionKeys.all, "usage", id] as const;

export const useQuestionUsage = (questionId: number, enabled = true) =>
  useQuery({
    queryKey: questionUsageKey(questionId),
    queryFn: () =>
      api.get<QuestionUsage>(`/questions/${questionId}/usage`, { skipErrorToast: true }).then((r) => r.data),
    enabled,
  });
