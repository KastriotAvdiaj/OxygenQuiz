import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useMyMatchStats } from "@/pages/Quiz/Multiplayer/api/matches";
import { cardEntrance } from "@/pages/Quiz/components/catalogue-motion";
import { useUserQuizStats } from "@/pages/UserRelated/Profile/api/get-user-quiz-stats";
import type { HistoryDay } from "./history-days";

/** What both history tabs are built from — docs/quiz/user-stats-history.md, "The dashboard's rows". */

/**
 * A surface on this page: the summary, the list, the empty state. The edge is `foreground/15`, not the
 * default border — on the dashboard's `bg-muted` that one is invisible in light mode (1.01:1) — and the
 * bottom one is thicker, the buttons' lift, so a white panel on a pale page has a shape.
 */
export const HISTORY_PANEL =
  "rounded-xl border border-b-4 border-foreground/15 bg-card dark:border-foreground/30";

/** Every row in the list: divided from the next by a line, tinted under the pointer. Not a card of its own. */
export const HISTORY_ROW = "transition-colors duration-150 hover:bg-muted/50";

/** The pager, as the panel's foot. */
export const HISTORY_PAGER = "mt-0 border-t border-foreground/10 py-4 dark:border-foreground/20";

/**
 * The list's one surface: how many plays and how they're sorted at the top, then whatever is listed.
 * One panel with divided rows rather than a card per row (docs/quiz/user-stats-history.md, "The
 * dashboard's rows"): loose cards, a floating sort menu and headings on the page read as unfinished.
 */
export const HistoryPanel = ({
  count,
  action,
  children,
}: {
  /** "105 plays" — undefined while it isn't known yet. */
  count?: string;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <div className={`${HISTORY_PANEL} overflow-hidden`}>
    <div className="flex min-h-14 items-center justify-between gap-4 border-b border-foreground/10 px-4 py-2.5 dark:border-foreground/20">
      <p role="status" className="text-sm font-semibold tabular-nums">
        {count}
      </p>
      {action}
    </div>
    {children}
  </div>
);

/** One share of a `SplitBar`: a complete class string for its colour. */
type Share = { label: string; count: number; bar: string };

/**
 * What each tab opens with: how much you've played, large, then how it went as one split bar
 * (docs/quiz/user-stats-history.md, "The summary"). One panel, not a row of equal cards — equal
 * cards say every number matters the same, and none of these but the first is why you came.
 */
const HistorySummary = ({
  total,
  totalLabel,
  totalHint,
  headline,
  shares,
  aside,
}: {
  total: number;
  totalLabel: string;
  totalHint: string;
  /** What the bar says in words: "31% correct". */
  headline: string;
  shares: Share[];
  aside?: { value: string; label: string };
}) => {
  const shown = shares.filter((s) => s.count > 0);
  return (
    <section
      aria-label="Summary"
      className={`${HISTORY_PANEL} mb-6 flex animate-in flex-col gap-5 p-5 fade-in-0 duration-200 motion-reduce:animate-none md:flex-row md:items-center md:gap-8`}
    >
      <div className="flex items-center gap-4">
        <span className="text-5xl font-bold leading-none tabular-nums text-primary lg:text-6xl">
          {total.toLocaleString()}
        </span>
        <span>
          <span className="block text-lg font-semibold leading-tight">{totalLabel}</span>
          <span className="block text-sm text-muted-foreground">{totalHint}</span>
        </span>
      </div>

      {shown.length > 0 && (
        <>
          <div className="min-w-0 flex-1 md:border-l md:pl-8 md:dark:border-foreground/20">
            <p className="mb-2 text-sm font-semibold">{headline}</p>
            {/* The counts under it say the same in text, so the bar itself is decoration. */}
            <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
              {shown.map((s) => (
                <span key={s.label} style={{ flexGrow: s.count }} className={`min-w-1 basis-0 ${s.bar}`} />
              ))}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {shown.map((s) => (
                <li key={s.label} className="flex items-center gap-1.5 tabular-nums">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${s.bar}`} />
                  {s.count.toLocaleString()} {s.label}
                </li>
              ))}
            </ul>
          </div>

          {aside && (
            <p className="flex items-baseline gap-2 md:block md:border-l md:pl-8 md:dark:border-foreground/20">
              <span className="text-2xl font-bold tabular-nums">{aside.value}</span>
              <span className="text-sm text-muted-foreground md:block">{aside.label}</span>
            </p>
          )}
        </>
      )}
    </section>
  );
};

const SummarySkeleton = () => (
  <SkeletonGroup label="Loading your stats" className="mb-6">
    <Skeleton className="h-44 rounded-xl bg-card md:h-[110px]" />
  </SkeletonGroup>
);

/** Single-player plays only, as the list under it. Supplementary: a failed fetch shows nothing. */
export const SinglePlayerSummary = ({ userId }: { userId: string }) => {
  const { data: stats, isLoading } = useUserQuizStats(userId, "SinglePlayer");
  if (isLoading) return <SummarySkeleton />;
  if (!stats || stats.quizzesPlayed === 0) return null;

  return (
    <HistorySummary
      total={stats.quizzesPlayed}
      totalLabel={stats.quizzesPlayed === 1 ? "quiz played" : "quizzes played"}
      totalHint={`${stats.distinctQuizzesPlayed.toLocaleString()} different`}
      headline={`${Math.round(stats.accuracyPercent)}% of answers correct`}
      shares={[
        { label: "correct", count: stats.totalCorrectAnswers, bar: "bg-emerald-500" },
        // Not red: a missed question isn't an error (the same rule as the rows' score tile).
        { label: "missed", count: stats.totalQuestionsAnswered - stats.totalCorrectAnswers, bar: "bg-foreground/15" },
      ]}
      aside={{ value: `${Math.round(stats.averageAnswerTimeSeconds)}s`, label: "per answer" }}
    />
  );
};

export const MultiplayerSummary = () => {
  const { data: stats, isLoading } = useMyMatchStats();
  if (isLoading) return <SummarySkeleton />;
  if (!stats || stats.played === 0) return null;

  return (
    <HistorySummary
      total={stats.played}
      totalLabel={stats.played === 1 ? "match played" : "matches played"}
      totalHint={`against ${stats.opponents.toLocaleString()} ${stats.opponents === 1 ? "player" : "players"}`}
      headline={`${Math.round((stats.won / stats.played) * 100)}% of matches won`}
      shares={[
        { label: "won", count: stats.won, bar: "bg-emerald-500" },
        { label: "tied", count: stats.tied, bar: "bg-foreground/15" },
        { label: "lost", count: stats.played - stats.won - stats.tied, bar: "bg-red-400" },
      ]}
    />
  );
};

/**
 * The panel's rows under day headings; a day with no label (a list not in date order) has no heading.
 * The caller keys this on the items it shows, so a new page or filter arrives with the same wave.
 */
export function HistoryDays<T>({
  days,
  itemKey,
  children,
}: {
  days: HistoryDay<T>[];
  itemKey: (item: T) => string;
  children: (item: T) => ReactNode;
}) {
  // Synchronous, unlike usePrefersReducedMotion — an entrance starts on the first frame (motion.md).
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  let index = 0;

  return (
    <div className="divide-y divide-foreground/10 dark:divide-foreground/20">
      {days.map((day) => (
        <section key={day.key} aria-label={day.label || undefined}>
          {/* A strip across the panel, in full colour: as grey text on the page it was 3.9:1. */}
          {day.label && (
            <h2 className="border-b border-foreground/10 bg-muted/60 px-4 py-2 text-sm font-semibold dark:border-foreground/20">
              {day.label}
            </h2>
          )}
          <ul className="divide-y divide-foreground/10 dark:divide-foreground/15">
            {day.items.map((item) => (
              <motion.li key={itemKey(item)} {...cardEntrance(index++, 1, reduceMotion)}>
                {children(item)}
              </motion.li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Nothing played yet: what will be here, and the button that starts it. */
export const HistoryEmpty = ({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: React.ElementType;
  title: string;
  text: string;
  action: ReactNode;
}) => (
  <div className={`${HISTORY_PANEL} flex flex-col items-center px-6 py-14 text-center`}>
    <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
      <Icon className="h-7 w-7" aria-hidden="true" />
    </span>
    <p className="text-lg font-semibold">{title}</p>
    <p className="mb-5 mt-1 text-sm text-muted-foreground">{text}</p>
    {action}
  </div>
);
