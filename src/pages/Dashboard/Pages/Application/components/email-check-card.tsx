import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Mail, Send, XCircle } from "lucide-react";

import { Card, Skeleton, Spinner } from "@/components/ui";
import { Input } from "@/components/ui/form/input";
import { Label } from "@/components/ui/form/label";
import { LiftedButton } from "@/common/LiftedButton";

import {
  isDeliveryUnsettled,
  type EmailDelivery,
  type EmailSample,
  type EmailSendResult,
} from "../api/email-check";
import { EmailPicker } from "./email-picker";
import { EmailPreview } from "./email-preview";

export interface EmailCheckCardProps {
  /** Every email the app sends. Empty while loading, or when the list couldn't be loaded. */
  samples: EmailSample[];
  samplesLoading?: boolean;
  /** Given when the list failed; Send then still sends the plain test message. */
  onRetrySamples?: () => void;
  /** The one previewed and sent. */
  sample: EmailSample | null;
  onSampleChange: (id: string) => void;
  /** Which message the answer under the button is about — the pick may have moved on since. */
  sent?: { to: string; name: string } | null;
  to: string;
  onToChange: (to: string) => void;
  onSend: () => void;
  sending?: boolean;
  /** The last send, once it has answered. */
  result?: EmailSendResult | null;
  /** The request itself failed (rate limit, signed out) — not Brevo's answer. */
  sendError?: string | null;
  delivery?: EmailDelivery | null;
  /** Brevo couldn't be asked about the delivery. */
  deliveryError?: string | null;
  /** Still asking Brevo every few seconds. */
  watching?: boolean;
}

const domainOf = (email: string) => email.split("@")[1] ?? "the recipient";
const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Brevo's event names, as an admin reads them. */
const EVENT_LABELS: Record<string, string> = {
  requests: "Accepted by Brevo",
  delivered: "Delivered to the recipient's mail server",
  deferred: "Deferred — the recipient's server asked Brevo to retry later",
  softBounces: "Soft bounce — a temporary refusal; Brevo retries",
  hardBounces: "Hard bounce — the address doesn't exist or refuses mail",
  bounces: "Bounced",
  blocked: "Blocked by Brevo — the address is on its blocklist",
  invalid: "Invalid address",
  spam: "Marked as spam by the recipient",
  error: "Error at Brevo",
  opened: "Opened",
  uniqueOpened: "Opened",
  loadedByProxy: "Opened (images loaded by the mail app's proxy)",
  clicks: "Link clicked",
};

/** The one line that answers "did it arrive?", by status. */
const verdict = (delivery: EmailDelivery, to: string, watching: boolean) => {
  const last = delivery.events[delivery.events.length - 1];
  const reason = [...delivery.events].reverse().find((e) => e.reason)?.reason;
  switch (delivery.status) {
    case "Delivered":
      return {
        tone: "good" as const,
        text: `Delivered to ${domainOf(to)}'s mail server${last ? ` at ${timeOf(last.at)}` : ""}. Check the inbox — and the spam folder, which counts as delivered too.`,
      };
    case "Pending":
      return {
        tone: watching ? ("wait" as const) : ("warn" as const),
        text: watching
          ? "Brevo accepted it. Waiting for the recipient's mail server…"
          : "No delivery reported after three minutes. Check Brevo's Transactional → Logs for this message.",
      };
    case "Deferred":
      return {
        tone: watching ? ("wait" as const) : ("warn" as const),
        text: `The recipient's server asked Brevo to try again later${reason ? ` (${reason})` : ""}. Brevo keeps retrying${watching ? "…" : " — check its logs in a while."}`,
      };
    default:
      return {
        tone: "bad" as const,
        text: `It won't arrive: ${EVENT_LABELS[last?.event ?? ""] ?? delivery.status}${reason ? ` — ${reason}` : ""}.`,
      };
  }
};

const TONE_CLASS = {
  good: "border-green-600/30 bg-green-600/5 text-green-700 dark:text-green-400",
  bad: "border-red-600/30 bg-red-600/5 text-red-700 dark:text-red-400",
  warn: "border-amber-600/30 bg-amber-600/5 text-amber-700 dark:text-amber-400",
  wait: "border-border bg-muted/40 text-foreground",
};

const ToneIcon = ({ tone }: { tone: keyof typeof TONE_CLASS }) =>
  tone === "good" ? (
    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
  ) : tone === "bad" ? (
    <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
  ) : tone === "warn" ? (
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
  ) : (
    <Spinner size="sm" />
  );

const Panel = ({ tone, children }: { tone: keyof typeof TONE_CLASS; children: React.ReactNode }) => (
  <div
    role={tone === "bad" ? "alert" : "status"}
    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none ${TONE_CLASS[tone]}`}
  >
    <ToneIcon tone={tone} />
    <div className="min-w-0">{children}</div>
  </div>
);

/**
 * System checks → Email: pick any email the app sends, see it, send it through the configured
 * provider and follow it to the recipient's mail server. Real email swallows its failures by design, so a wrong key, an
 * unverified sender or a blank provider looked like silence; this says which.
 */
export const EmailCheckCard = ({
  samples,
  samplesLoading = false,
  onRetrySamples,
  sample,
  onSampleChange,
  sent = null,
  to,
  onToChange,
  onSend,
  sending = false,
  result = null,
  sendError = null,
  delivery = null,
  deliveryError = null,
  watching = false,
}: EmailCheckCardProps) => {
  // Pressing Send with no usable address says so under the field — the button is never dead.
  // The API validates the address too (EmailCheckController); this is only fast feedback.
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const address = to.trim();
    if (address === "") return setProblem("Enter the address to send the test to.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setProblem("That doesn't look like an email address.");
    setProblem(null);
    onSend();
  };
  const outcome = delivery ? verdict(delivery, sent?.to ?? to, watching) : null;

  return (
    <Card className="bg-card border p-6 dark:border-foreground/30">
      <div className="mb-4 flex items-center gap-2">
        <Mail className="h-5 w-5 text-primary" aria-hidden="true" />
        <h2 className="text-lg font-semibold">Email</h2>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="min-w-0">
          {samplesLoading ? (
            <div className="mb-6 mt-7 grid grid-cols-2 gap-2" role="status" aria-label="Loading the emails">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-[38px] rounded-lg" />
              ))}
            </div>
          ) : sample ? (
            <div className="mb-6">
              <EmailPicker samples={samples} value={sample.id} onChange={onSampleChange} />
              <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
                {sample.when}
              </p>
            </div>
          ) : (
            onRetrySamples && (
              <p className="mb-5 text-sm text-muted-foreground" role="alert">
                The list of emails couldn't be loaded. You can still send the plain test message, or{" "}
                <button type="button" onClick={onRetrySamples} className="underline hover:text-primary">
                  try again
                </button>
                .
              </p>
            )
          )}

          <form onSubmit={submit} noValidate className="space-y-3">
            <div>
              <Label htmlFor="email-check-to" className="mb-1.5 block text-sm">
                Send a test email to
              </Label>
              <Input
                id="email-check-to"
                variant="minimal"
                type="email"
                required
                value={to}
                onChange={(e) => {
                  onToChange(e.target.value);
                  setProblem(null);
                }}
                aria-invalid={problem !== null}
                aria-describedby={problem ? "email-check-problem" : undefined}
                placeholder="you@example.com"
                autoComplete="email"
              />
          {problem && (
            <p id="email-check-problem" role="alert" className="mt-1.5 text-sm text-destructive">
              {problem}
            </p>
          )}
            </div>
            {/* Not disabled while a message is followed: checking several in a row is the point, and
                the newest takes over the answer below. */}
            <LiftedButton
              type="submit"
              size="sm"
              disabled={sending}
              className="flex items-center gap-2"
            >
              {sending ? <Spinner size="sm" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
              Send test email
            </LiftedButton>
          </form>

          <div className="mt-4 space-y-2 empty:hidden">
            {sent && (result || sendError) && (
              <p className="break-words text-xs text-muted-foreground">
                {sent.name} → {sent.to}
              </p>
            )}
            {sendError && <Panel tone="bad">{sendError}</Panel>}

            {result && result.provider === "log" && <Panel tone="warn">{result.error}</Panel>}

            {result && result.provider !== "log" && !result.accepted && (
              <Panel tone="bad">{result.error ?? "The provider refused the message."}</Panel>
            )}

            {result?.accepted && !delivery && !deliveryError && (
              <Panel tone="wait">Brevo accepted it. Waiting for the recipient's mail server…</Panel>
            )}

            {outcome && <Panel tone={outcome.tone}>{outcome.text}</Panel>}

            {deliveryError && (
              <Panel tone="warn">
                Brevo accepted the message, but its delivery couldn't be looked up: {deliveryError}
              </Panel>
            )}

            {delivery && delivery.events.length > 0 && (
              <ol className="space-y-1 pt-1 text-xs text-muted-foreground" aria-label="What happened to the message">
                {delivery.events.map((e, i) => (
                  <li key={`${e.event}-${i}`} className="flex gap-2">
                    <span className="w-16 shrink-0 tabular-nums">{timeOf(e.at)}</span>
                    <span>
                      {EVENT_LABELS[e.event] ?? e.event}
                      {e.reason && ` — ${e.reason}`}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            {delivery && isDeliveryUnsettled(delivery.status) && watching && (
              <p className="text-xs text-muted-foreground">Checking every few seconds for up to three minutes.</p>
            )}
          </div>
        </div>

        {samplesLoading ? (
          <Skeleton className="h-[640px] rounded-xl" />
        ) : (
          sample && <EmailPreview sample={sample} />
        )}
      </div>
    </Card>
  );
};
