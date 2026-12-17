import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/lib/Api-client";
import { reportKeys } from "@/features/reports/api/reports";

/**
 * The takedown channel (docs/media/copyright.md, ADR 0052): a rights holder's notice from the public
 * form at `/copyright`, and the moderators' side of it on the reports page.
 */

// ── Sending a notice ───────────────────────────────────────────────────────────────────

/**
 * Mirrors `CopyrightNoticeService.SubmitAsync` (the API is the gate; this is fast feedback). The
 * lengths are `CopyrightNotice.Max*Length`.
 */
export const copyrightNoticeSchema = z.object({
  claimantName: z.string().trim().min(1, "Add your name.").max(200, "Keep it under 200 characters."),
  claimantEmail: z.string().trim().email("Enter an email address we can reply to.").max(254),
  onBehalfOf: z.string().trim().max(200, "Keep it under 200 characters.").optional(),
  work: z.string().trim().min(1, "Say which work is yours.").max(2000, "Keep it under 2000 characters."),
  contentUrl: z
    .string()
    .trim()
    .min(1, "Paste the link to where it appears.")
    .max(500)
    .refine((v) => /^https?:\/\//i.test(v), "Paste the full link, starting with https://."),
  details: z.string().trim().max(2000, "Keep it under 2000 characters.").optional(),
  goodFaith: z.literal(true, { errorMap: () => ({ message: "We need this statement to act on a notice." }) }),
  accurate: z.literal(true, { errorMap: () => ({ message: "We need this statement to act on a notice." }) }),
  signature: z.string().trim().min(1, "Type your full name as your signature.").max(200),
  /** Hidden from people; a bot fills it, and the API drops the notice quietly. */
  website: z.string().optional(),
});

export type CopyrightNoticeInput = z.infer<typeof copyrightNoticeSchema>;

export const useSubmitCopyrightNotice = () =>
  useMutation({
    mutationFn: (input: CopyrightNoticeInput) =>
      // The form shows the API's reason inline.
      api.post<{ reference: string }>("/copyright-notices", input, { skipErrorToast: true }).then((r) => r.data),
  });

// ── The moderators' side ───────────────────────────────────────────────────────────────

export type NoticeMedia = {
  questionId?: number | null;
  isCover: boolean;
  title: string;
  assetId: string;
  mediaUrl?: string | null;
  stopFrameUrl?: string | null;
  mediaType: "Image" | "Audio" | "Video";
  authorId: string;
  author: string;
  /** Earlier notices upheld against this author. */
  authorRemovals: number;
};

export type CopyrightNotice = {
  id: string;
  reference: string;
  receivedAt: string;
  claimantName: string;
  claimantEmail: string;
  onBehalfOf?: string | null;
  work: string;
  contentUrl: string;
  details?: string | null;
  signature: string;
  quizId?: number | null;
  quizTitle?: string | null;
  status: "Open" | "Resolved";
  outcome?: "Removed" | "Rejected" | null;
  questionId?: number | null;
  author?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  media: NoticeMedia[];
};

export type NoticeStatus = "open" | "resolved";

/** Under the reports root, so a moderation action anywhere refreshes these and the tab's count. */
export const copyrightKeys = {
  list: (status: NoticeStatus) => [...reportKeys.all, "copyright", status] as const,
};

export const useCopyrightNotices = (status: NoticeStatus) =>
  useQuery({
    queryKey: copyrightKeys.list(status),
    queryFn: () =>
      api.get<CopyrightNotice[]>("/moderation/copyright-notices", { params: { status } }).then((r) => r.data),
  });

export type ResolveCopyrightNotice = {
  id: string;
  outcome: "Removed" | "Rejected";
  questionId?: number | null;
  cover?: boolean;
  holdQuiz?: boolean;
  note?: string;
};

export const useResolveCopyrightNotice = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ResolveCopyrightNotice) =>
      api.post(`/moderation/copyright-notices/${id}/resolve`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
      // A removal changes questions and quizzes everywhere they show.
      queryClient.invalidateQueries({ queryKey: ["questions"] });
      queryClient.invalidateQueries({ queryKey: ["quizzes"] });
      queryClient.invalidateQueries({ queryKey: ["quiz"] });
    },
  });
};
