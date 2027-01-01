import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, MessageCircle, X } from "lucide-react";
import { BlobLoader, Button } from "@/components/ui";
import { useNotifications } from "@/common/Notifications";
import { apiErrorMessage } from "@/lib/Api-client";
import { cn } from "@/utils/cn";
import { MESSAGE_REPORT_REASONS } from "@/features/reports/api/reports";
import { useMessageReports, useResolveMessageReport, type MessageReport } from "@/features/messages/api/messages";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * The reports page's Messages tab (docs/auth/messages.md, "Reporting"): what someone reported from a
 * private conversation, oldest first, with the few messages before it and nothing else of it.
 */
export function MessageReports() {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const { data, isLoading } = useMessageReports(status);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setStatus((s) => (s === "open" ? "resolved" : "open"))}
          className="rounded text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {status === "open" ? "Show decided reports" : "Back to open reports"}
        </button>
      </div>
      {isLoading ? (
        <div className="flex justify-center py-16">
          <BlobLoader size="lg" />
        </div>
      ) : !data?.length ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <MessageCircle className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-muted-foreground">
            {status === "open" ? "No reported messages waiting." : "No reported messages decided yet."}
          </p>
        </div>
      ) : (
        <motion.ul layout className="space-y-3">
          <AnimatePresence initial={false}>
            {data.map((r) => (
              <motion.li
                key={r.id}
                layout
                aria-label={`${r.sender}, reported by ${r.reporter}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="space-y-3 rounded-lg border border-border p-3 text-sm"
              >
                <Summary report={r} />
                {r.status === "Open" ? <Decision report={r} /> : <Outcome report={r} />}
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </div>
  );
}

const Summary = ({ report: r }: { report: MessageReport }) => (
  <>
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="font-semibold">
        {MESSAGE_REPORT_REASONS.find((x) => x.value === r.reason)?.label ?? r.reason}
      </span>
      <span>
        <span className="text-muted-foreground">sent by </span>
        {r.sender}
        {r.senderUpheld > 0 && (
          <span className="font-medium text-red-600 dark:text-red-400"> · {r.senderUpheld} upheld before</span>
        )}
      </span>
      <span>
        <span className="text-muted-foreground">reported by </span>
        {r.reporter}
      </span>
      <span className="text-xs text-muted-foreground">{dateTime(r.createdAt)}</span>
    </div>
    {r.details && <p className="whitespace-pre-line [overflow-wrap:anywhere]">“{r.details}”</p>}
    {r.messages.length > 0 && (
      <ol className="max-h-80 space-y-1 overflow-y-auto rounded-md bg-muted/50 p-2">
        {r.messages.map((m, i) => {
          const reported = i === r.messages.length - 1;
          return (
            <li
              key={i}
              className={cn(
                "rounded px-2 py-1 [overflow-wrap:anywhere]",
                reported && "bg-red-600/10 ring-1 ring-inset ring-red-600/40",
              )}
            >
              <span className="font-medium">{m.from}</span>{" "}
              <span className="text-xs text-muted-foreground">{dateTime(m.sentAt)}</span>
              {reported && <span className="text-xs font-medium text-red-600 dark:text-red-400"> · Reported</span>}
              <span className="block whitespace-pre-line">{m.text}</span>
            </li>
          );
        })}
      </ol>
    )}
  </>
);

const Outcome = ({ report: r }: { report: MessageReport }) => (
  <p className="rounded-md bg-muted/50 px-3 py-2">
    <span className="font-medium">{r.outcome}</span>
    {r.resolvedAt && <span className="text-muted-foreground"> · {dateTime(r.resolvedAt)}</span>}
    {r.resolutionNote && <span className="mt-1 block text-muted-foreground">“{r.resolutionNote}”</span>}
  </p>
);

const Decision = ({ report }: { report: MessageReport }) => {
  const resolve = useResolveMessageReport();
  const { addNotification } = useNotifications();
  const [note, setNote] = useState("");

  const decide = (outcome: "Upheld" | "Rejected") =>
    resolve.mutate(
      { id: report.id, outcome, note: note.trim() || undefined },
      {
        onSuccess: () =>
          addNotification({
            type: "success",
            title: outcome === "Upheld" ? `Upheld: ${report.sender} is warned` : "Report rejected",
          }),
        onError: (e) => addNotification({ type: "error", title: "That didn't work", message: apiErrorMessage(e) }),
      },
    );

  return (
    <div className="space-y-2">
      <input
        aria-label="Note (shown to both of them if upheld, otherwise to the reporter)"
        placeholder="Note (shown to both of them if upheld, otherwise to the reporter)"
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={resolve.isPending} onClick={() => decide("Upheld")}>
          <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          Uphold and warn {report.sender}
        </Button>
        <Button size="sm" variant="outline" disabled={resolve.isPending} onClick={() => decide("Rejected")}>
          <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          Reject
        </Button>
        <span className="text-xs text-muted-foreground">Either way this copy of the messages is deleted.</span>
      </div>
    </div>
  );
};
