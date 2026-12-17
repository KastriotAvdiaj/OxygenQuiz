import { useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import type { FilterRule } from "@/lib/filtering";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { useMediaQuery } from "@/hooks/use-media-query";
import { boardsShelfQueryOptions, newPicksQueryOptions } from "../catalogue-query";
import { shelfCardEntrance, shelfEntrance } from "./catalogue-motion";
import { HorizontalScroller } from "./horizontal-scroller";
import { QuizCard } from "./quiz-card";

/** Cards on a shelf: NN/g's carousels are judged within 3–4 swipes, so the row stays short. */
const SHELF_SIZE = 8;

/**
 * A shelf that mounts this long after the page did is *arriving late* — fetched cold, or shown
 * again after the filters were cleared — and opens from zero height so the grid under it slides
 * instead of jumping (catalogue-motion.ts, `shelfEntrance`). One cached on arrival mounts in the
 * page's first render, well inside this.
 */
const ARRIVAL_WINDOW_MS = 50;

/** Shared by both shelves: what the page passes down so a shelf can tell how it is arriving. */
type ShelfTiming = {
  /** `performance.now()` when the page mounted. */
  pageMountedAt: number;
};

/**
 * A row of cards above the catalogue grid (docs/quiz/quiz-discovery.md, "The page"): a heading,
 * an optional line under it, an optional "See all", and the cards in a sideways scroller with
 * edge fades and hover arrows instead of a scrollbar (horizontal-scroller.tsx).
 *
 * Each shelf sits in its own panel (2026-11-29), so the two read as separate blocks and both as
 * apart from the grid below: the app's `rounded-xl`, a hairline border, and a flat muted surface
 * (`bg-muted/60`). The cards on it are white (`bg-card`) with a resting shadow, so they stand off
 * the panel. A gradient here for an evening (2026-11-29) blended into the cards' own colour at the
 * light corner, and the cards lost their edges.
 */
function Shelf({
  id,
  title,
  description,
  seeAll,
  quizzes,
  onSelect,
  pageMountedAt,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  seeAll?: { label: string; onClick: () => void };
  quizzes: QuizSummaryDTO[];
  onSelect: (quiz: QuizSummaryDTO) => void;
} & ShelfTiming) {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  // Decided once, on mount — framer-motion only reads `initial` then anyway.
  const [arrivedLate] = useState(() => performance.now() - pageMountedAt > ARRIVAL_WINDOW_MS);
  return (
    // The wrapper is what opens and closes (height), so it carries the gap under the panel as
    // padding — a margin outside it would snap. overflow-hidden only matters mid-animation.
    <motion.div
      {...shelfEntrance(arrivedLate, reduceMotion)}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      className="overflow-hidden pb-6 sm:pb-8"
    >
      <section
        aria-labelledby={`${id}-heading`}
        className="relative overflow-hidden rounded-xl border border-border bg-muted/60 p-4 dark:border-foreground/10 dark:bg-muted/50 sm:p-5"
      >
        <div className="mb-3 flex items-end gap-3">
          <div className="min-w-0">
            <h2 id={`${id}-heading`} className="text-base font-semibold text-foreground">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {seeAll && (
            <button
              type="button"
              onClick={seeAll.onClick}
              className="group ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
            >
              {seeAll.label}
              <ArrowRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          )}
        </div>
        {/* Inside the panel; the next card peeks at its edge to say there is more. */}
        <HorizontalScroller
          label={title.toLowerCase()}
          arrowSize="lg"
          viewportClassName="snap-x snap-mandatory gap-4 py-1"
        >
          {quizzes.map((quiz, index) => (
            <motion.div
              key={quiz.id}
              {...shelfCardEntrance(index, arrivedLate, reduceMotion)}
              className="w-[72%] shrink-0 snap-start min-[480px]:w-[260px] sm:w-[280px]"
            >
              <QuizCard quiz={quiz} onClick={onSelect} eager={index < 4} />
            </motion.div>
          ))}
        </HorizontalScroller>
      </section>
    </motion.div>
  );
}

/**
 * "New picks": the newest picked quizzes. The page decides *when* it shows — only on the
 * unfiltered first page, and only when the grid has more than one page, since on a catalogue
 * that fits one page it would only repeat it. Not "Oxygen Picks": the grid below already is the
 * picked catalogue.
 *
 * `filters` carries the language the grid starts on, so the shelf and the grid agree.
 */
export function NewPicksShelf({
  filters,
  onSelect,
  pageMountedAt,
}: {
  filters: FilterRule[];
  onSelect: (quiz: QuizSummaryDTO) => void;
} & ShelfTiming) {
  // keepPreviousData: the filter that hides the shelf also changes this key, and without it the
  // shelf would empty and vanish in one frame instead of closing.
  const { data } = useQuery({ ...newPicksQueryOptions(filters), placeholderData: keepPreviousData });
  const quizzes = (data?.items ?? []).slice(0, SHELF_SIZE);
  // Fewer than four and a row reads as a gap, not a shelf.
  if (quizzes.length < 4) return null;
  return (
    <Shelf
      id="new-picks"
      title="New picks"
      quizzes={quizzes}
      onSelect={onSelect}
      pageMountedAt={pageMountedAt}
    />
  );
}

/**
 * Associations boards, introduced (2026-11-26; titled "Try Associations boards" since 11-29 — an
 * invitation rather than a label): the new quiz format gets its own row, with a line
 * saying what it is and *See all boards* to the grid's Boards filter. Shown only to someone who
 * can see boards (format-access.ts — admins while the format is in preview), so releasing the
 * format shows it to everyone with no change here. One board is enough to show it.
 *
 * The language filter is left off: boards are few, and the point is to find one.
 */
export function BoardsShelf({
  onSelect,
  onSeeAll,
  pageMountedAt,
}: {
  onSelect: (quiz: QuizSummaryDTO) => void;
  onSeeAll: () => void;
} & ShelfTiming) {
  const { data } = useQuery(boardsShelfQueryOptions());
  const boards = (data?.items ?? []).slice(0, SHELF_SIZE);
  if (boards.length === 0) return null;
  return (
    <Shelf
      id="boards"
      title="Try Associations boards"
      description="Four columns of hidden clues, one answer each, and a final answer that ties them together."
      seeAll={{ label: "See all boards", onClick: onSeeAll }}
      quizzes={boards}
      onSelect={onSelect}
      pageMountedAt={pageMountedAt}
    />
  );
}
