import { createContext, useContext, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronUp, ShieldAlert } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { useNotifications } from "@/common/Notifications";
import { cn } from "@/utils/cn";
import { reasonLabel, undoFixed, useMarkFixed, type NeedsFixingItem } from "../api/reports";

/**
 * Something a moderator upheld a report on, that nobody has fixed yet (docs/media/moderation.md
 * §4, "Needs fixing"): what was wrong — the reasons, what reporters said, the moderator's note —
 * and **Mark as fixed**, once the question or quiz has been edited. Marking the last thing in a
 * held quiz fixed brings the quiz back.
 *
 * Shown on the quiz page (each flagged question's row, the quiz's own reports in its banner) and
 * on the question bank's cards. Never says who reported it.
 */
export function NeedsFixingNotice({
  item,
  editHref,
  editLabel = "Edit in Questions",
  className,
  collapsed,
  onToggle,
}: {
  item: NeedsFixingItem;
  /** Where to make the fix, when it isn't already beside the notice (the quiz page). */
  editHref?: string;
  editLabel?: string;
  className?: string;
  /**
   * Folded to its first line (the question bank's cards). Leave both out for a notice that is
   * always open (the quiz page, where the row itself opens and closes).
   */
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const reasons = item.reasons.map(reasonLabel).join(" · ");
  const collapsible = onToggle != null;

  // Everything under the first line. `pt-2` rather than the box's own spacing, so the gap folds
  // away with the rest and the box shrinks to exactly its first line.
  const body = (
    <div className="space-y-2 pt-2">
      {item.details.length > 0 && (
        <div className="pl-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reporters said</p>
          <ul className="mt-1 space-y-1">
            {item.details.map((d) => (
              <li key={d} className="border-l-2 border-destructive/30 pl-2 italic">
                {d}
              </li>
            ))}
          </ul>
        </div>
      )}
      {item.moderatorNotes.length > 0 && (
        <p className="pl-6">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Moderator: </span>
          {item.moderatorNotes.join(" ")}
        </p>
      )}
      {/* Where to fix it on the left, the act of marking it on the right. */}
      <div className="flex flex-wrap items-center justify-end gap-3 pl-6 pt-1">
        {editHref && (
          <Link
            to={editHref}
            className="mr-auto inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {editLabel}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
        {item.canMarkFixed ? (
          <MarkFixedButton item={item} />
        ) : (
          <span className="text-xs text-muted-foreground">Its author marks it fixed once it's changed.</span>
        )}
      </div>
    </div>
  );

  // One box that only changes height: hiding folds away everything under the first line — same
  // width, colours and corners either way — rather than swapping the box for a badge, which
  // jumped (2026-12-03).
  return (
    <div
      role="note"
      className={cn(
        "rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm animate-in fade-in duration-200 motion-reduce:animate-none",
        className,
      )}
    >
      <p className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <span className="flex-1">
          <strong>Needs fixing.</strong> A moderator upheld {item.reasons.length === 1 ? "a report" : "reports"}:{" "}
          {reasons}.
        </span>
        {collapsible && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            className="-mr-1 -mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronUp
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none",
                collapsed && "rotate-180",
              )}
              aria-hidden="true"
            />
            {collapsed ? "Show" : "Hide"}
          </button>
        )}
      </p>
      {collapsible ? (
        <AnimatePresence initial={false}>
          {!collapsed && (
            <motion.div
              key="body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.25, ease: [0.4, 0, 0.2, 1] }}
              className="overflow-hidden"
            >
              {body}
            </motion.div>
          )}
        </AnimatePresence>
      ) : (
        body
      )}
    </div>
  );
}

/**
 * *Mark as fixed*, asked first — it can bring a held quiz back to everyone — and undoable for a
 * few minutes from the toast that confirms it (`undoFixed`).
 */
function MarkFixedButton({ item }: { item: NeedsFixingItem }) {
  const [open, setOpen] = useState(false);
  const markFixed = useMarkFixed();
  const queryClient = useQueryClient();
  const addNotification = useNotifications((s) => s.addNotification);
  const target = { questionId: item.questionId, quizId: item.quizId };
  const what = item.questionId != null ? "question" : "quiz";

  const confirm = () =>
    markFixed.mutate(target, {
      onSuccess: (result) => {
        setOpen(false);
        addNotification({
          type: "success",
          title: "Marked as fixed",
          message: result.releasedQuizIds.length
            ? `Nothing else needed fixing, so ${result.releasedQuizIds.length === 1 ? "its quiz is" : `${result.releasedQuizIds.length} quizzes are`} no longer under review.`
            : undefined,
          timeout: 10_000,
          action: {
            label: "Undo",
            onClick: () =>
              undoFixed(queryClient, { ...target, fixedAt: result.fixedAt }).then(
                () => addNotification({ type: "info", title: "Undone — it needs fixing again" }),
                () => addNotification({ type: "error", title: "Couldn't undo that", message: "It may be too long ago." }),
              ),
          },
        });
      },
    });

  return (
    <ConfirmationDialog
      isOpen={open}
      onOpenChange={setOpen}
      triggerButton={
        <LiftedButton type="button" className="flex items-center gap-2 py-1 text-sm">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Mark as fixed
        </LiftedButton>
      }
      icon="info"
      title="Mark as fixed?"
      body={`Only once you've changed the ${what}. The reporters' point stops being flagged, and if nothing else in the quiz needs fixing, a quiz held for it is visible again.`}
      confirmButton={
        <LiftedButton
          type="button"
          size="sm"
          className="flex items-center gap-2"
          isPending={markFixed.isPending}
          disabled={markFixed.isPending}
          onClick={confirm}
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Mark as fixed
        </LiftedButton>
      }
    />
  );
}

/**
 * The flags for the questions a list is showing, fetched once for the page
 * (QuestionTabContent) and read by each card — four card types, one query.
 */
const NeedsFixingContext = createContext<ReadonlyMap<number, NeedsFixingItem>>(new Map());

export function NeedsFixingProvider({ items, children }: { items?: NeedsFixingItem[]; children: ReactNode }) {
  const byQuestion = new Map<number, NeedsFixingItem>();
  for (const item of items ?? []) if (item.questionId != null) byQuestion.set(item.questionId, item);
  return <NeedsFixingContext.Provider value={byQuestion}>{children}</NeedsFixingContext.Provider>;
}

/** The flag on one question, if it has one — for the card's red outline. */
export function useQuestionNeedsFixing(questionId: number): NeedsFixingItem | undefined {
  return useContext(NeedsFixingContext).get(questionId);
}

// A hidden notice stays hidden in this browser until the flag changes (a new uphold reopens it).
const hiddenKey = (item: NeedsFixingItem) => `oxygenquiz:needs-fixing-hidden:${item.questionId}:${item.upheldAt}`;
const readHidden = (item: NeedsFixingItem) => {
  try {
    return window.localStorage.getItem(hiddenKey(item)) === "1";
  } catch {
    return false;
  }
};
const writeHidden = (item: NeedsFixingItem, hidden: boolean) => {
  try {
    if (hidden) window.localStorage.setItem(hiddenKey(item), "1");
    else window.localStorage.removeItem(hiddenKey(item));
  } catch {
    /* storage refused: it stays hidden for this visit only */
  }
};

/**
 * The notice on a question bank card — nothing when the question needs no fixing. *Hide* folds it
 * to its first line and *Show* opens it again; the card keeps its red outline either way.
 */
export function QuestionNeedsFixing({ questionId, className }: { questionId: number; className?: string }) {
  const item = useQuestionNeedsFixing(questionId);
  const [hidden, setHidden] = useState<boolean | null>(null); // null: as stored
  if (!item) return null;
  const isHidden = hidden ?? readHidden(item);
  const set = (next: boolean) => {
    writeHidden(item, next);
    setHidden(next);
  };

  // The cards pass `!mt-3`: CardHeader's `space-y-1.5` outranks a plain margin.
  return (
    <NeedsFixingNotice item={item} collapsed={isHidden} onToggle={() => set(!isHidden)} className={className} />
  );
}

/** Classes for a card whose question needs fixing — a red outline, in both themes. */
export const NEEDS_FIXING_OUTLINE = "border-destructive ring-1 ring-destructive/40 dark:border-destructive";
