import { useEffect, useState } from "react";
import type { AxiosError } from "axios";

import { useUser } from "@/lib/Auth";

import {
  DELIVERY_WATCH_MS,
  isDeliveryUnsettled,
  useEmailDelivery,
  useSendTestEmail,
} from "./api/email-check";
import { EmailCheckCard } from "./components/email-check-card";

const describeSendError = (error: unknown) => {
  const status = (error as AxiosError | undefined)?.response?.status;
  if (status === 429) return "That's five test emails in ten minutes — the limit. Try again shortly.";
  if (status === 403) return "Only administrators can send a test email.";
  if (status === 400) return "That doesn't look like an email address.";
  return "The request didn't reach the server. Try again.";
};

/**
 * The admin dashboard's landing page: System checks — whether the parts of the site that talk to
 * outside services work, checked from here rather than discovered by a user. Email first; it
 * failed silently by design (docs/auth/email-verification.md, "Checking that email arrives").
 */
export const Application = () => {
  const { data: user } = useUser();
  const [to, setTo] = useState(user?.email ?? "");
  const send = useSendTestEmail();
  const [watchUntil, setWatchUntil] = useState(0);
  const [watchOver, setWatchOver] = useState(true);

  const messageId = send.data?.accepted ? send.data.messageId : null;
  const delivery = useEmailDelivery(messageId, watchUntil);

  // A timer, the external system: when the watch window closes, say so — the polling has
  // stopped and nothing else would re-render the page to show it.
  useEffect(() => {
    if (watchUntil === 0) return;
    const timer = window.setTimeout(() => setWatchOver(true), Math.max(0, watchUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [watchUntil]);

  const handleSend = () => {
    send.mutate(to.trim(), {
      onSuccess: () => {
        setWatchUntil(Date.now() + DELIVERY_WATCH_MS);
        setWatchOver(false);
      },
    });
  };

  const deliveryError = delivery.error
    ? ((delivery.error as AxiosError<{ message?: string }>).response?.data?.message ??
      "Brevo didn't answer.")
    : null;

  return (
    <div className="container mx-auto px-4 py-8 md:px-0">
      <h1 className="mb-6 text-3xl font-bold">System checks</h1>
      <EmailCheckCard
        to={to}
        onToChange={setTo}
        onSend={handleSend}
        sending={send.isPending}
        result={send.data ?? null}
        sendError={send.isError ? describeSendError(send.error) : null}
        delivery={delivery.data ?? null}
        deliveryError={deliveryError}
        watching={messageId !== null && !watchOver && !delivery.error && isDeliveryUnsettled(delivery.data?.status)}
      />
    </div>
  );
};

export default Application;
