import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/lib/Api-client";
import { messageKeys } from "@/lib/query-keys";
import { reportKeys } from "@/features/reports/api/reports";

/** Messages between friends (docs/auth/messages.md). Mirrors DTOs/Messages/MessageDTOs.cs. */
export type ChatMessage = { id: string; mine: boolean; text: string; sentAt: string };

/** Whether you may use messages: 16 and over, by the birth year asked for once. */
export type MessagingAge = "Unknown" | "Allowed" | "TooYoung";

export type Conversation = {
  userId: string;
  username: string;
  profileImageUrl?: string | null;
  age: MessagingAge;
  /** Why nothing can be written here now. */
  closedBecause?: string | null;
  /** Oldest first. */
  messages: ChatMessage[];
  hasOlder: boolean;
};

/** One line of the list: who it is with, and the last message (null before a birth year is given). */
export type ConversationSummary = {
  userId: string;
  username: string;
  profileImageUrl?: string | null;
  /** How many of theirs you haven't seen; counted up to 100. */
  unread: number;
  lastAt: string;
  last?: ChatMessage | null;
};

// Neither query may reach the error boundary: the message store can be down while everything else
// works, and then only messages are missing.
const CONTAINED = { throwOnError: false } as const;

/** Every conversation, newest first. No data means messages can't be offered now. */
export const useMessagesOverview = () =>
  useQuery({
    ...CONTAINED,
    queryKey: messageKeys.overview(),
    queryFn: async () =>
      (await api.get("/messages", { skipErrorToast: true })).data as {
        age: MessagingAge;
        conversations: ConversationSummary[];
      },
    refetchOnMount: "always",
  });

/** The newest page first; each next page is older. Refreshed when the server says someone wrote. */
export const useConversation = (userId: string) =>
  useInfiniteQuery({
    ...CONTAINED,
    queryKey: messageKeys.with(userId),
    queryFn: async ({ pageParam }) =>
      (await api.get(`/messages/${userId}`, { params: { before: pageParam }, skipErrorToast: true })).data as Conversation,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => (page.hasOlder ? page.messages[0]?.id : undefined),
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });

/** Mirrors MessageService.SendAsync. */
export const MAX_MESSAGE_LENGTH = 1000;
export const messageSchema = z.string().trim().min(1).max(MAX_MESSAGE_LENGTH);

/** Mirrors MessageService.SetBirthYearAsync. */
export const birthYearSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "Type the year with four digits, like 1998.")
  .transform(Number)
  .refine((year) => year <= new Date().getFullYear() && year >= new Date().getFullYear() - 120, "Check the year.");

const useMessageMutation = <TInput>(mutationFn: (input: TInput) => Promise<unknown>, alsoRefresh?: readonly string[]) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: messageKeys.all }),
        alsoRefresh && queryClient.invalidateQueries({ queryKey: alsoRefresh }),
      ]),
  });
};

export const useSendMessage = (userId: string) =>
  useMessageMutation((text: string) => api.post(`/messages/${userId}`, { text }, { skipErrorToast: true }));

export const useSetBirthYear = () =>
  useMessageMutation((birthYear: number) => api.put("/messages/birth-year", { birthYear }, { skipErrorToast: true }));

/** "I'm writing to you." Only a hint, so nothing is said if it fails. */
export const sayTyping = (userId: string) =>
  void api.post(`/messages/${userId}/typing`, undefined, { skipErrorToast: true }).catch(() => {});

/** Seen up to here. */
export const markConversationRead = (userId: string, upTo: string) =>
  api.put(`/messages/${userId}/read`, { upTo }, { skipErrorToast: true });

// ── The moderators' side ───────────────────────────────────────────────────────────────

export type MessageReport = {
  id: string;
  createdAt: string;
  reporter: string;
  sender: string;
  /** Earlier reports upheld against the sender. */
  senderUpheld: number;
  reason: string;
  details?: string | null;
  /** The reported message last, after the few before it. Empty once decided. */
  messages: { from: string; text: string; sentAt: string }[];
  status: "Open" | "Resolved";
  outcome?: "Upheld" | "Rejected" | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
};

export const useMessageReports = (status: "open" | "resolved") =>
  useQuery({
    // Under the reports root, so deciding one refreshes the tab's count.
    queryKey: [...reportKeys.all, "messages", status],
    queryFn: async () =>
      (await api.get("/moderation/message-reports", { params: { status } })).data as MessageReport[],
  });

export const useResolveMessageReport = () =>
  useMessageMutation(
    ({ id, ...body }: { id: string; outcome: "Upheld" | "Rejected"; note?: string }) =>
      api.post(`/moderation/message-reports/${id}/resolve`, body, { skipErrorToast: true }),
    reportKeys.all,
  );
