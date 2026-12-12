import { useMutation, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/Api-client";

/**
 * The admin's email check (docs/auth/email-verification.md, "Checking that email arrives"): send a
 * real test message, then follow it to the recipient's mail server through Brevo's events.
 * API counterpart: `EmailCheckController`.
 */

/** What the send did — `accepted` means Brevo took it, not that it arrived. */
export interface EmailSendResult {
  /** "brevo", or "log" when no provider is configured and nothing leaves the server. */
  provider: string;
  accepted: boolean;
  messageId: string | null;
  error: string | null;
}

export interface EmailEvent {
  event: string;
  at: string;
  reason: string | null;
}

export type EmailDeliveryStatus =
  | "Pending"
  | "Delivered"
  | "Deferred"
  | "Bounced"
  | "Blocked"
  | "Invalid"
  | "Spam"
  | "Error";

export interface EmailDelivery {
  status: EmailDeliveryStatus;
  opened: boolean;
  events: EmailEvent[];
}

/** Still moving: worth asking again. Everything else is where the message ended. */
export const isDeliveryUnsettled = (status: EmailDeliveryStatus | undefined) =>
  status === undefined || status === "Pending" || status === "Deferred";

/** How long the page keeps asking. Brevo reports most deliveries within a minute. */
export const DELIVERY_WATCH_MS = 3 * 60 * 1000;
const DELIVERY_POLL_MS = 5000;

export const sendTestEmail = async (to: string): Promise<EmailSendResult> =>
  (await api.post("/admin/email-check", { to })).data as EmailSendResult;

export const getEmailDelivery = async (messageId: string): Promise<EmailDelivery> =>
  (await api.get("/admin/email-check/delivery", { params: { messageId } })).data as EmailDelivery;

export const useSendTestEmail = () => useMutation({ mutationFn: sendTestEmail });

/**
 * Follows one message, every five seconds while it is still moving, until `watchUntil`. The
 * polling is the external system here; React Query owns it (`refetchInterval`).
 */
export const useEmailDelivery = (messageId: string | null, watchUntil: number) =>
  useQuery({
    queryKey: ["admin", "email-check", "delivery", messageId],
    queryFn: () => getEmailDelivery(messageId!),
    enabled: messageId !== null,
    retry: false,
    throwOnError: false,
    refetchInterval: (query) =>
      isDeliveryUnsettled(query.state.data?.status) && Date.now() < watchUntil && !query.state.error
        ? DELIVERY_POLL_MS
        : false,
  });
