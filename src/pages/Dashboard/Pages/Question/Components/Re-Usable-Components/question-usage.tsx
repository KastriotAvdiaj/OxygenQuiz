import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Layers } from "lucide-react";
import { cn } from "@/utils/cn";
import { dashboardBaseOf, quizViewPath } from "@/pages/Dashboard/Pages/Quiz/quiz-paths";
import { useQuestionUsage, type QuestionUsage as Usage } from "../../api/get-question-usage";

/** What "in N deleted quizzes / older versions" adds up to, or nothing. */
export const historyNote = (u: Usage) => {
  const parts = [
    u.deletedQuizzes > 0 && `${u.deletedQuizzes} deleted ${u.deletedQuizzes === 1 ? "quiz" : "quizzes"}`,
    u.olderVersions > 0 && `an older version of ${u.olderVersions} ${u.olderVersions === 1 ? "quiz" : "quizzes"}`,
  ].filter(Boolean);
  return parts.length ? `Also in the history of ${parts.join(" and ")}.` : null;
};

/** How many quizzes show before *+N more* — a question in a dozen quizzes stays a line or two. */
export const USAGE_PREVIEW = 3;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Which quizzes a question is in — on its card in the question bank, and in its delete dialog
 * (docs/quiz/question-bank.md, "Deleting"). Chips that wrap, not a list: the first
 * {@link USAGE_PREVIEW}, then *+N more* (a long list pushed the card's actions far down,
 * 2026-12-03). A quiz of yours links to its page; someone else's public one to its listing;
 * someone else's Draft or Unlisted quiz is only counted. Public is the norm, so only Draft and
 * Unlisted are said on the chip; the author is in its tooltip.
 */
export function QuestionUsageList({ usage, className }: { usage: Usage; className?: string }) {
  const base = dashboardBaseOf(useLocation().pathname);
  const isAdminView = base === "/dashboard";
  const [showAll, setShowAll] = useState(false);
  const linkTo = (q: Usage["quizzes"][number]) =>
    q.isYours || isAdminView ? quizViewPath(q, base) : `/q/${q.id}`;
  const now = usage.quizzes.length + usage.otherQuizzes;
  const history = historyNote(usage);
  const shown = showAll ? usage.quizzes : usage.quizzes.slice(0, USAGE_PREVIEW);
  const hidden = usage.quizzes.length - shown.length;

  return (
    <div className={cn("space-y-1.5 text-sm", className)}>
      {now === 0 ? (
        <p className="text-muted-foreground">Not in any quiz.</p>
      ) : (
        <ul className="flex flex-wrap items-center gap-1.5">
          <AnimatePresence initial={false}>
            {shown.map((q) => (
              <motion.li
                key={q.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.15 }}
                className="max-w-full"
              >
                <Link
                  to={linkTo(q)}
                  title={[q.status, q.author ? `by ${q.author}` : "yours"].join(" · ")}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-muted dark:border-foreground/30"
                >
                  <span className="truncate">{q.title}</span>
                  {q.status !== "Public" && (
                    <span className="shrink-0 font-normal text-muted-foreground">{q.status}</span>
                  )}
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
          {(hidden > 0 || showAll) && usage.quizzes.length > USAGE_PREVIEW && (
            <li>
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                aria-expanded={showAll}
                className="rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showAll ? "Show less" : `+${hidden} more`}
              </button>
            </li>
          )}
          {usage.otherQuizzes > 0 && (
            <li className="text-xs text-muted-foreground">
              {usage.quizzes.length > 0 ? "and " : ""}
              {plural(usage.otherQuizzes, "private quiz", "private quizzes")} by other authors
            </li>
          )}
        </ul>
      )}
      {history && <p className="text-xs text-muted-foreground">{history}</p>}
    </div>
  );
}

/** "Used in" on a card — fetched when the card's details open (the accordion mounts it then). */
export function QuestionUsage({ questionId, className }: { questionId: number; className?: string }) {
  const { data, isLoading, isError } = useQuestionUsage(questionId);
  const count = data ? data.quizzes.length + data.otherQuizzes : 0;
  return (
    <section aria-label="Used in" className={cn("text-xs", className)}>
      <p className="mb-1.5 flex items-center gap-1.5 font-medium text-muted-foreground">
        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
        Used in{count > 0 && ` ${plural(count, "quiz", "quizzes")}`}
      </p>
      {isLoading ? (
        <div className="h-5 w-48 animate-pulse rounded bg-muted motion-reduce:animate-none" />
      ) : isError || !data ? (
        <p className="text-muted-foreground">Couldn&apos;t load where it&apos;s used.</p>
      ) : (
        <QuestionUsageList usage={data} />
      )}
    </section>
  );
}
