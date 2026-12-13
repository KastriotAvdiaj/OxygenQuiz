import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ExternalLink, Film, Headphones, ImageIcon, Scale, Trash2, X } from "lucide-react";
import { BlobLoader, Button } from "@/components/ui";
import { ConfirmationDialog } from "@/components/ui/dialog/confirmation-dialog/confirmation-dialog";
import { LiftedButton } from "@/common/LiftedButton";
import { useNotifications } from "@/common/Notifications";
import { apiErrorMessage } from "@/lib/Api-client";
import { cn } from "@/utils/cn";
import {
  useCopyrightNotices,
  useResolveCopyrightNotice,
  type CopyrightNotice,
  type NoticeMedia,
  type NoticeStatus,
} from "@/features/copyright/api/copyright";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * The reports page's Copyright tab (docs/media/copyright.md §3): rights holders' notices, oldest
 * first. Each one shows what the claimant sent and the media in the quiz they linked; the moderator
 * picks the piece the notice is about and removes it — everywhere it's used, blocked from coming
 * back — or rejects the notice with a reason. Both email the claimant.
 */
export function CopyrightNotices() {
  const [status, setStatus] = useState<NoticeStatus>("open");
  const { data, isLoading, isError } = useCopyrightNotices(status);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setStatus((s) => (s === "open" ? "resolved" : "open"))}
          className="rounded text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {status === "open" ? "Show decided notices" : "Back to open notices"}
        </button>
      </div>
      {isLoading ? (
        <div className="flex justify-center py-16">
          <BlobLoader size="lg" />
        </div>
      ) : isError ? (
        <p className="py-8 text-center text-red-500">Couldn't load copyright notices. Try again later.</p>
      ) : !data?.length ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <Scale className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-muted-foreground">{status === "open" ? "No copyright notices waiting." : "No notices decided yet."}</p>
        </div>
      ) : (
        <motion.ul layout className="space-y-3">
          <AnimatePresence initial={false}>
            {data.map((n) => (
              <motion.li
                key={n.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="rounded-lg border border-border p-3"
              >
                <NoticeSummary notice={n} />
                {n.status === "Open" ? <NoticeDecision notice={n} /> : <NoticeOutcome notice={n} />}
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </div>
  );
}

function NoticeSummary({ notice: n }: { notice: CopyrightNotice }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-xs text-muted-foreground">{n.reference}</span>
        <span className="font-semibold">
          {n.claimantName}
          {n.onBehalfOf && <span className="font-normal text-muted-foreground"> for {n.onBehalfOf}</span>}
        </span>
        <a href={`mailto:${n.claimantEmail}`} className="text-primary underline-offset-2 hover:underline">
          {n.claimantEmail}
        </a>
        <span className="text-xs text-muted-foreground">{dateTime(n.receivedAt)}</span>
      </div>
      <p className="whitespace-pre-line">
        <span className="text-muted-foreground">Their work: </span>
        {n.work}
      </p>
      <p className="flex flex-wrap items-center gap-1">
        <span className="text-muted-foreground">Where: </span>
        <a
          href={n.contentUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 break-all text-primary underline-offset-2 hover:underline"
        >
          {n.contentUrl}
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
        {n.quizId != null && (
          <span className="text-muted-foreground">
            — quiz{" "}
            <Link to={`/dashboard/quiz/${n.quizId}`} className="text-foreground underline-offset-2 hover:underline">
              {n.quizTitle ?? `#${n.quizId}`}
            </Link>
          </span>
        )}
      </p>
      {n.details && (
        <p className="whitespace-pre-line">
          <span className="text-muted-foreground">Details: </span>
          {n.details}
        </p>
      )}
      <p className="text-xs text-muted-foreground">Both statements made · signed “{n.signature}”</p>
    </div>
  );
}

function NoticeOutcome({ notice: n }: { notice: CopyrightNotice }) {
  return (
    <p className="mt-3 rounded-md bg-muted/50 px-3 py-2 text-sm">
      {n.outcome === "Removed" ? (
        <>
          <span className="font-medium">Removed</span>
          {n.questionId != null ? ` from question #${n.questionId}` : " (the quiz's cover)"}
          {n.author && <span className="text-muted-foreground"> · uploaded by {n.author}</span>}
        </>
      ) : (
        <span className="font-medium">Rejected</span>
      )}
      {n.resolvedAt && <span className="text-muted-foreground"> · {dateTime(n.resolvedAt)}</span>}
      {n.resolutionNote && <span className="mt-1 block text-muted-foreground">“{n.resolutionNote}”</span>}
    </p>
  );
}

type Choice = { questionId: number } | { cover: true } | null;

function NoticeDecision({ notice }: { notice: CopyrightNotice }) {
  const resolve = useResolveCopyrightNotice();
  const { addNotification } = useNotifications();
  const [choice, setChoice] = useState<Choice>(null);
  const [typedId, setTypedId] = useState("");
  const [holdQuiz, setHoldQuiz] = useState(false);
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const groupName = useId();

  // No quiz in the link (or none of its media is it): the moderator finds the question and types its id.
  const typed = /^\d+$/.test(typedId.trim()) ? { questionId: Number(typedId.trim()) } : null;
  const target = choice ?? typed;
  const busy = resolve.isPending;

  const run = (outcome: "Removed" | "Rejected") =>
    resolve.mutate(
      {
        id: notice.id,
        outcome,
        ...(outcome === "Removed" && target ? ("cover" in target ? { cover: true } : { questionId: target.questionId }) : {}),
        holdQuiz: outcome === "Removed" ? holdQuiz : undefined,
        note: note.trim() || undefined,
      },
      {
        onSuccess: () => {
          setConfirming(false);
          addNotification({
            type: "success",
            title: outcome === "Removed" ? "Media removed — the claimant and the author are told" : "Notice rejected — the claimant is told",
          });
        },
        onError: (e) => addNotification({ type: "error", title: "That didn't work", message: apiErrorMessage(e) }),
      },
    );

  return (
    <div className="mt-3 space-y-3">
      {notice.media.length > 0 && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium">What is it about?</legend>
          {notice.media.map((m) => {
            const value = m.isCover ? "cover" : String(m.questionId);
            const checked = choice != null && ("cover" in choice ? m.isCover : choice.questionId === m.questionId);
            return (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-md border p-2 transition-colors",
                  checked ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50",
                )}
              >
                <input
                  type="radio"
                  name={groupName}
                  value={value}
                  checked={checked}
                  onChange={() => {
                    setChoice(m.isCover ? { cover: true } : { questionId: m.questionId! });
                    setTypedId("");
                  }}
                />
                <MediaThumb media={m} />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate">{m.isCover ? `Cover of “${m.title}”` : m.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {m.mediaType} · {m.author || "unknown"}
                    {m.authorRemovals > 0 && (
                      <span className="font-medium text-red-600 dark:text-red-400">
                        {" "}
                        · {m.authorRemovals} earlier {m.authorRemovals === 1 ? "removal" : "removals"}
                      </span>
                    )}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">
          {notice.media.length > 0 ? "Or another question's id:" : "Find the question, then its id:"}
        </span>
        <input
          inputMode="numeric"
          value={typedId}
          onChange={(e) => {
            setTypedId(e.target.value);
            if (e.target.value) setChoice(null);
          }}
          className="w-28 rounded-md border border-input bg-background px-2 py-1 text-sm"
          aria-label="Question id"
        />
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={holdQuiz} onChange={(e) => setHoldQuiz(e.target.checked)} />
        Also hold {target && "cover" in target ? "the quiz" : "every quiz the question is in"}
      </label>

      <input
        aria-label="Note (sent to the claimant, and to the author if something is removed)"
        placeholder={rejecting ? "Why nothing was removed (sent to the claimant)" : "Note (sent to the claimant, and to the author if removed)"}
        value={note}
        maxLength={1000}
        onChange={(e) => setNote(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
      />

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="destructive" disabled={busy || !target} onClick={() => setConfirming(true)}>
          <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          Remove media…
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => (rejecting && note.trim() ? run("Rejected") : setRejecting(true))}
        >
          <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {rejecting ? "Reject with this reason" : "Reject…"}
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {rejecting && !note.trim() && (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="text-xs text-muted-foreground"
          >
            Say in the note why nothing was removed — incomplete, not their work, or not on Oxygen Quiz.
          </motion.p>
        )}
      </AnimatePresence>

      <ConfirmationDialog
        isOpen={confirming}
        onOpenChange={setConfirming}
        icon="danger"
        title="Remove this media?"
        body="It's taken off every question and quiz that uses it — a video with its reveal and stop frame — deleted from storage, and the same file can't be uploaded again. The author is told why, and the claimant gets an email. This can't be undone."
        confirmButton={
          <LiftedButton
            size="sm"
            className="flex items-center gap-2 bg-red-600 text-white"
            liftColor="red-700"
            disabled={busy}
            onClick={() => run("Removed")}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Remove
          </LiftedButton>
        }
      />
    </div>
  );
}

function MediaThumb({ media }: { media: NoticeMedia }) {
  const still = media.mediaType === "Video" ? media.stopFrameUrl : media.mediaType === "Image" ? media.mediaUrl : null;
  if (still) return <img src={still} alt="" className="h-10 w-16 shrink-0 rounded object-cover" />;
  const Icon = media.mediaType === "Audio" ? Headphones : media.mediaType === "Video" ? Film : ImageIcon;
  return (
    <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded bg-muted">
      <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
    </span>
  );
}
