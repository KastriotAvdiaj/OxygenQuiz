import { useMemo, useState } from "react";

import { SegmentedControl } from "@/components/ui";
import type { QuizQuestionAnalyticsRow } from "@/types/analytics-types";
import type { QuizQuestionDTO } from "@/types/quiz-types";

import { QuestionPerformanceRow } from "./question-performance-row";
import type { NeedsFixingItem } from "@/features/reports/api/reports";
import {
  MIN_ANSWERS_FOR_RATE,
  SIGNED_IN_ONLY_NOTE,
  anyRateIsShowable,
  needsALook,
  rateState,
} from "./thresholds";

type SortKey = "order" | "hardest" | "slowest";

export interface QuestionPerformanceTableProps {
  questions: QuizQuestionDTO[];
  /** Empty when analytics are unavailable — the table still lists the questions. */
  analytics: QuizQuestionAnalyticsRow[];
  /** Questions with an upheld report nobody has fixed (docs/media/moderation.md §4). */
  needsFixing?: NeedsFixingItem[];
  /** Where to fix a flagged question — the Questions page, filtered to it. */
  fixHref?: (question: QuizQuestionDTO["question"]) => string;
}

/**
 * The quiz's questions and how each one performs, in one list.
 *
 * Replaces both the Questions tab (content) and the Analytics per-question table (performance),
 * which listed the same questions twice. It also replaces the Questions tab's grid/list view
 * toggle: the masonry grid existed to fit content cards, and an expandable row already collapses
 * to one line and opens to the full card.
 *
 * <b>Rows stay independently open</b> rather than being an accordion with one open at a time.
 * The task this page exists for is comparing two weak questions, and a control that shuts one
 * when you open the other makes exactly that impossible.
 */
export const QuestionPerformanceTable = ({
  questions,
  analytics,
  needsFixing,
  fixHref,
}: QuestionPerformanceTableProps) => {
  const fixById = new Map((needsFixing ?? []).filter((f) => f.questionId != null).map((f) => [f.questionId!, f]));
  const [sort, setSort] = useState<SortKey>("order");
  const [openIds, setOpenIds] = useState<Set<number>>(new Set());

  const statsById = useMemo(
    () => new Map(analytics.map((row) => [row.questionId, row])),
    [analytics]
  );

  /**
   * Whether each sort can actually do anything, and — where it can't — why.
   *
   * "Hardest first" ranks on correct rate, and a rate is withheld until a question has
   * `MIN_ANSWERS_FOR_RATE` graded answers. On a quiz with a handful of plays that is every
   * question, so the comparator used to fall through to `orderInQuiz` for every pair and produce
   * a list identical to "Quiz order" — the tab lit up and nothing moved. A control that can only
   * no-op should say so rather than pretend.
   *
   * "Slowest first" has no such floor: `averageTimeSeconds` is real from the first answer, so it
   * is only dead when literally nothing has been answered.
   */
  const hardestReason = useMemo(() => {
    const rows = questions.map((q) => statsById.get(q.questionId));
    if (anyRateIsShowable(rows)) return undefined;
    return `Sorting by difficulty needs at least one question with ${MIN_ANSWERS_FOR_RATE} graded answers. Until then every question's correct rate is withheld, so there is nothing to rank.`;
  }, [questions, statsById]);

  const slowestReason = useMemo(() => {
    const answered = questions.some(
      (q) => (statsById.get(q.questionId)?.timesAnswered ?? 0) > 0
    );
    return answered
      ? undefined
      : "Sorting by time needs at least one answered question.";
  }, [questions, statsById]);

  const sortOptions = useMemo(
    () => [
      { value: "order" as const, label: "Quiz order" },
      {
        value: "hardest" as const,
        label: "Hardest first",
        disabledReason: hardestReason,
      },
      {
        value: "slowest" as const,
        label: "Slowest first",
        disabledReason: slowestReason,
      },
    ],
    [hardestReason, slowestReason]
  );

  // The *effective* sort, derived rather than stored: if the data stops supporting the chosen
  // key — a refetch, or an admin opening a quiz whose stats are 404ing — the list falls back to
  // quiz order without an Effect racing the render to reset the state (CLAUDE.md, "Derive during
  // render instead of storing"). The chosen key is kept, so the tab re-selects itself the moment
  // the data supports it again.
  const effectiveSort: SortKey =
    (sort === "hardest" && hardestReason) || (sort === "slowest" && slowestReason)
      ? "order"
      : sort;

  // Sorting is a pure function of the questions and the chosen key; holding a sorted copy in
  // state would need re-syncing on every refetch.
  const ordered = useMemo(() => {
    const rows = [...questions];

    if (effectiveSort === "hardest") {
      // Questions without enough answers sort last regardless of their apparent rate — a 0%
      // built from one answer is not the hardest question, it is the least-known one, and
      // floating it to the top is precisely the false alarm MIN_ANSWERS_FOR_RATE prevents.
      return rows.sort((a, b) => {
        const sa = statsById.get(a.questionId);
        const sb = statsById.get(b.questionId);
        const aRated = rateState(sa).kind === "rated";
        const bRated = rateState(sb).kind === "rated";
        if (aRated !== bRated) return aRated ? -1 : 1;
        if (!aRated) return a.orderInQuiz - b.orderInQuiz;
        return sa!.correctRate - sb!.correctRate;
      });
    }

    if (effectiveSort === "slowest") {
      return rows.sort((a, b) => {
        const sa = statsById.get(a.questionId)?.averageTimeSeconds ?? 0;
        const sb = statsById.get(b.questionId)?.averageTimeSeconds ?? 0;
        return sb - sa;
      });
    }

    return rows.sort((a, b) => a.orderInQuiz - b.orderInQuiz);
  }, [questions, effectiveSort, statsById]);

  const flaggedCount = useMemo(
    () => questions.filter((q) => needsALook(statsById.get(q.questionId))).length,
    [questions, statsById]
  );

  const toggle = (questionId: number) =>
    setOpenIds((open) => {
      const next = new Set(open);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });

  if (questions.length === 0) {
    return (
      <p className="py-8 text-center text-muted-foreground">
        This quiz has no questions yet.
      </p>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="text-lg font-semibold">Questions</h2>
          <p className="text-xs text-muted-foreground">
            {flaggedCount > 0
              ? `${flaggedCount} of ${questions.length} are answered correctly less than half the time.`
              : SIGNED_IN_ONLY_NOTE}
          </p>
        </div>
        <SegmentedControl
          value={effectiveSort}
          onValueChange={(value) => setSort(value as SortKey)}
          options={sortOptions}
          aria-label="Sort questions"
        />
      </div>

      {/* Column headings for the numeric columns only — the row itself is a button, not a
          <tr>, because the expanded half is a two-column panel that no table cell can hold. */}
      <div className="hidden items-center gap-3 px-3 text-xs uppercase tracking-wider text-muted-foreground md:flex">
        <span className="w-6">#</span>
        <span className="min-w-0 flex-1">Question</span>
        <span className="w-32">Type</span>
        <span className="w-40">Correct rate</span>
        <span className="w-16 text-right">Avg. time</span>
        <span className="w-16 text-right">Answered</span>
        <span className="w-4" aria-hidden />
      </div>

      {/* <b>From `xl` the rows scroll in here, not the page.</b> Opening a row used to grow the
          whole card, pushing the left column's context and the column headings off screen, and
          the page scrolled under the reader. Now the list has its own scroll area and the
          heading, sort control and column labels above it stay put. `overscroll-contain` stops
          a scroll that hits the list's end from carrying on into the page.

          The height is the viewport minus what sits above and below the list on this page
          (dashboard header, gutters, breadcrumb, the headings above, the footer and the card's
          own padding) — 27rem — and never under 16rem, so a short laptop still shows a few rows.
          22rem was too little: the page still scrolled by a few rows' worth and the card ended
          flush with the window's bottom edge. `pb-1` keeps the last row's border off the list's
          own bottom edge when it is scrolled to the end. Below `xl`
          the page is one column and scrolls as a whole: a scroll area inside a scrolling page
          traps the thumb on a phone. docs/quiz/quiz-analytics-page.md, "Layout". */}
      <div className="space-y-2 xl:-mr-2 xl:max-h-[max(16rem,calc(100dvh-27rem))] xl:overflow-y-auto xl:overscroll-contain xl:pb-1 xl:pr-2">
        {ordered.map((entry) => (
          <QuestionPerformanceRow
            key={entry.questionId}
            order={entry.orderInQuiz}
            question={entry.question}
            stats={statsById.get(entry.questionId)}
            isOpen={openIds.has(entry.questionId)}
            onToggle={() => toggle(entry.questionId)}
            timeLimitInSeconds={entry.timeLimitInSeconds}
            fix={fixById.get(entry.questionId)}
            fixHref={fixHref?.(entry.question)}
          />
        ))}
      </div>
    </section>
  );
};
