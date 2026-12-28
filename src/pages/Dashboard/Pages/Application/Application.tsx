import { useEffect, useState } from "react";
import type { AxiosError } from "axios";

import { useUser } from "@/lib/Auth";

import {
  DELIVERY_WATCH_MS,
  isDeliveryUnsettled,
  useEmailDelivery,
  useEmailSamples,
  useSendTestEmail,
} from "./api/email-check";
import { EmailCheckCard } from "./components/email-check-card";

const describeSendError = (error: unknown) => {
  const status = (error as AxiosError | undefined)?.response?.status;
  if (status === 429) return "That's ten test emails in ten minutes — the limit. Try again shortly.";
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
  const samples = useEmailSamples();
  // The API lists the plain test message first.
  const [picked, setPicked] = useState<string | null>(null);
  const sample = samples.data?.find((s) => s.id === picked) ?? samples.data?.[0] ?? null;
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
    send.mutate({ to: to.trim(), sample: sample?.id }, {
      onSuccess: () => {
        setWatchUntil(Date.now() + DELIVERY_WATCH_MS);
        setWatchOver(false);
      },
    });
  };

  // What was sent, not what is picked now: the answer below the button is about that message.
  const sent = send.variables
    ? {
        to: send.variables.to,
        name: samples.data?.find((s) => s.id === send.variables?.sample)?.name ?? "Test message",
      }
    : null;

  const deliveryError = delivery.error
    ? ((delivery.error as AxiosError<{ message?: string }>).response?.data?.message ??
      "Brevo didn't answer.")
    : null;

  return (
    <div className="container mx-auto px-4 py-8 md:px-0">
      <h1 className="mb-6 text-3xl font-bold">System checks</h1>
      <EmailCheckCard
        samples={samples.data ?? []}
        samplesLoading={samples.isPending}
        onRetrySamples={samples.isError ? () => void samples.refetch() : undefined}
        sample={sample}
        onSampleChange={setPicked}
        sent={sent}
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
