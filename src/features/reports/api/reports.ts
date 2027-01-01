import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/lib/Api-client";

/**
 * Reports and moderation (docs/media/moderation.md). "Report" here is a viewer's report of a
 * question or quiz — the owner's statistics were renamed Statistics export so the word means one thing.
 */

export const REPORT_REASONS = [
  { value: "WrongAnswer", label: "Wrong answer or information", detailsRequired: true },
  { value: "InappropriateMedia", label: "Inappropriate image or audio", detailsRequired: false },
  { value: "Offensive", label: "Offensive or hateful", detailsRequired: false },
  { value: "Spam", label: "Spam or nonsense", detailsRequired: false },
  { value: "Copyright", label: "Copyright", detailsRequired: false },
  { value: "Other", label: "Other", detailsRequired: true },
] as const;

/** The reasons that can apply to a private message: MessageReport.Reasons on the server. */
export const MESSAGE_REPORT_REASONS = [
  { value: "Offensive", label: "Threatening, sexual or hateful", detailsRequired: false },
  { value: "Spam", label: "Spam", detailsRequired: false },
  { value: "Other", label: "Other", detailsRequired: true },
] as const satisfies readonly { value: ReportReason; label: string; detailsRequired: boolean }[];

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export const reasonLabel = (reason: string) =>
  REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason;

/** Mirrors SubmitReportCM and ContentReportService's checks (the API is the gate). */
export const submitReportSchema = z
  .object({
    questionId: z.number().int().positive().optional(),
    quizId: z.number().int().positive().optional(),
    /** A message a friend sent; goes to MessageReportService instead. */
    messageId: z.string().optional(),
    reason: z.enum(REPORT_REASONS.map((r) => r.value) as [ReportReason, ...ReportReason[]], {
      errorMap: () => ({ message: "Choose a reason." }),
    }),
    details: z.string().trim().max(1000, "Keep it under 1000 characters.").optional(),
  })
  .superRefine((v, ctx) => {
    const reason = REPORT_REASONS.find((r) => r.value === v.reason);
    if (reason?.detailsRequired && !v.details?.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["details"],
        message: v.reason === "WrongAnswer" ? "What's the correct answer?" : "Tell us what's wrong.",
      });
    }
  });

export type SubmitReportInput = z.infer<typeof submitReportSchema>;

export const reportKeys = {
  all: ["reports"] as const,
  needsFixing: (scope: { quizId?: number; questionIds?: number[] }) =>
    [...reportKeys.all, "needs-fixing", scope] as const,
  received: () => [...reportKeys.all, "received"] as const,
  lane: (lane: ReportLane) => [...reportKeys.all, "lane", lane] as const,
  counts: () => [...reportKeys.all, "counts"] as const,
};

export const useSubmitReport = () =>
  useMutation({
    mutationFn: (input: SubmitReportInput) =>
      // The dialog shows the API's reason inline (already reported, own content…).
      api.post(input.messageId ? "/messages/reports" : "/reports", input, { skipErrorToast: true }).then((r) => r.data),
  });

// ── The queue ──────────────────────────────────────────────────────────────────────────

export type ReportLane = "Urgent" | "NeedsAttention" | "WithAuthor" | "Resolved";

export type ReportEntry = {
  id: string;
  reason: string;
  details?: string | null;
  createdAt: string;
  status: "Open" | "Resolved";
  outcome?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
};

export type ReportTarget = {
  lane: ReportLane;
  targetType: "Question" | "Quiz";
  questionId?: number | null;
  quizId?: number | null;
  title: string;
  mediaAssetId?: string | null;
  mediaUrl?: string | null;
  mediaType: "None" | "Image" | "Audio" | "Video";
  mediaHidden: boolean;
  quizHeld: boolean;
  quizPicked: boolean;
  authorId: string;
  author: string;
  openCount: number;
  reasonCounts: Record<string, number>;
  firstReportedAt: string;
  lastReportedAt: string;
  reports: ReportEntry[];
};

export const useReportLane = (lane: ReportLane) =>
  useQuery({
    queryKey: reportKeys.lane(lane),
    queryFn: () => api.get<ReportTarget[]>("/moderation/reports", { params: { lane } }).then((r) => r.data),
  });

export const useReportLaneCounts = () =>
  useQuery({
    queryKey: reportKeys.counts(),
    queryFn: () => api.get<Record<string, number>>("/moderation/reports/counts").then((r) => r.data),
  });

/** Every moderation action, as one mutation: they all change the queue, so they all refresh it. */
export type ModerationAction =
  | { kind: "resolve"; questionId?: number | null; quizId?: number | null; outcome: "Upheld" | "Rejected"; removeMedia?: boolean; holdQuiz?: boolean; note?: string }
  | { kind: "hide-media" | "show-media"; questionId: number }
  | { kind: "hold" | "release" | "pick" | "unpick"; quizId: number }
  | { kind: "remove-media"; assetId: string };

const actionRequest = (a: ModerationAction) => {
  switch (a.kind) {
    case "resolve":
      return api.post("/moderation/resolve", {
        questionId: a.questionId,
        quizId: a.quizId,
        outcome: a.outcome,
        removeMedia: a.removeMedia,
        holdQuiz: a.holdQuiz,
        note: a.note,
      });
    case "hide-media":
    case "show-media":
      return api.post(`/moderation/questions/${a.questionId}/${a.kind}`);
    case "hold":
    case "release":
    case "pick":
    case "unpick":
      return api.post(`/moderation/quizzes/${a.quizId}/${a.kind}`);
    case "remove-media":
      return api.post(`/moderation/media/${a.assetId}/remove`);
  }
};

export const useModerationAction = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: actionRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
      // Pick/unpick and holds change what the catalogue and quiz pages show.
      queryClient.invalidateQueries({ queryKey: ["quizzes"] });
      queryClient.invalidateQueries({ queryKey: ["quiz"] });
    },
  });
};

// ── The author's side ──────────────────────────────────────────────────────────────────

export const useReceivedReports = () =>
  useQuery({
    queryKey: reportKeys.received(),
    queryFn: () => api.get<ReportTarget[]>("/reports/received").then((r) => r.data),
  });

export const useRespondToReports = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { questionId?: number | null; quizId?: number | null; outcome: "Fixed" | "NotAMistake"; note?: string }) =>
      api.post("/reports/respond", body).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: reportKeys.all }),
  });
};

/** The URL behind a moderation cover — signed-in only (GET /api/media/hidden/question/{id}). */
export const fetchHiddenMedia = (questionId: number) =>
  api
    .get<{ mediaUrl: string; mediaType: "Image" | "Audio" | "Video" }>(`/media/hidden/question/${questionId}`, {
      skipErrorToast: true,
    })
    .then((r) => r.data);

// ── Needs fixing ───────────────────────────────────────────────────────────────────────
// After a moderator upholds a report the content still has the problem: it **needs fixing** until
// its author (or a moderator) edits it and marks it fixed. A quiz held for it comes back by itself
// once nothing in it needs fixing (docs/media/moderation.md §4, "Needs fixing").

/** `NeedsFixingDTO` — never says who reported it. */
export type NeedsFixingItem = {
  questionId?: number | null;
  /** Set for a report on the quiz itself, not one of its questions. */
  quizId?: number | null;
  title: string;
  /** Upheld reasons, most frequent first. */
  reasons: string[];
  /** What reporters said about a wrong answer or "other" — what to fix. */
  details: string[];
  moderatorNotes: string[];
  upheldAt: string;
  canMarkFixed: boolean;
};

/**
 * What needs fixing in a quiz (its owner or a moderator) and/or among these questions (their
 * author or a moderator). Off with nothing to ask about.
 */
export const useNeedsFixing = ({ quizId, questionIds }: { quizId?: number; questionIds?: number[] }) => {
  const ids = questionIds?.length ? [...questionIds].sort((a, b) => a - b) : undefined;
  return useQuery({
    queryKey: reportKeys.needsFixing({ quizId, questionIds: ids }),
    queryFn: () =>
      api
        .get<NeedsFixingItem[]>("/reports/needs-fixing", {
          params: { quizId, questionIds: ids?.join(",") },
          skipErrorToast: true,
        })
        .then((r) => r.data),
    enabled: quizId != null || !!ids,
  });
};

export type FixTarget = { questionId?: number | null; quizId?: number | null };
export type MarkFixedResult = { fixed: number; releasedQuizIds: number[]; fixedAt: string };

/** Everything a fix (or its undo) changes: the flags, the bank's filter, a quiz's hold. */
const refreshAfterFix = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: reportKeys.all });
  queryClient.invalidateQueries({ queryKey: ["questions"] });
  queryClient.invalidateQueries({ queryKey: ["quiz"] });
  queryClient.invalidateQueries({ queryKey: ["quizzes"] });
};

export const useMarkFixed = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: FixTarget) => api.post<MarkFixedResult>("/reports/fixed", target).then((r) => r.data),
    onSuccess: () => refreshAfterFix(queryClient),
  });
};

/**
 * Takes back a *Mark as fixed* — the toast's Undo (a few minutes at most, `ReportFixService.UndoWindow`).
 * A plain function, not a hook: the notice that raised the toast is gone by the time Undo is
 * pressed (the flag it showed was cleared), so nothing may depend on it still being mounted.
 */
export const undoFixed = async (
  queryClient: ReturnType<typeof useQueryClient>,
  target: FixTarget & { fixedAt: string },
) => {
  await api.post("/reports/fixed/undo", target);
  refreshAfterFix(queryClient);
};
