import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { rule, type FilterRule } from "@/lib/filtering";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { catalogueQueryOptions } from "../catalogue-query";
import { HorizontalScroller } from "./horizontal-scroller";
import { QuizCard } from "./quiz-card";

/** Cards on a shelf: NN/g's carousels are judged within 3–4 swipes, so the row stays short. */
const SHELF_SIZE = 8;

/**
 * A row of cards above the catalogue grid (docs/quiz/quiz-discovery.md, "The page"): a heading,
 * an optional line under it, an optional "See all", and the cards in a sideways scroller with
 * edge fades and hover arrows instead of a scrollbar (horizontal-scroller.tsx).
 *
 * Each shelf sits in its own panel (2026-11-29), so the two read as separate blocks and both as
 * apart from the grid below: the app's `rounded-xl`, a hairline border, and a soft gradient — a
 * wash of the primary from the top-left corner into the muted surface and out to the page at the
 * far corner. The primary at 10% and less: a tint, not a colour block.
 */
function Shelf({
  id,
  title,
  description,
  seeAll,
  quizzes,
  onSelect,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  seeAll?: { label: string; onClick: () => void };
  quizzes: QuizSummaryDTO[];
  onSelect: (quiz: QuizSummaryDTO) => void;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="relative mb-6 overflow-hidden rounded-xl border border-border bg-[linear-gradient(135deg,hsl(var(--primary)/0.10)_0%,hsl(var(--muted)/0.55)_45%,hsl(var(--background))_100%)] p-4 dark:border-foreground/10 dark:bg-[linear-gradient(135deg,hsl(var(--primary)/0.14)_0%,hsl(var(--muted)/0.6)_45%,hsl(var(--background))_100%)] sm:mb-8 sm:p-5"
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
          <div key={quiz.id} className="w-[72%] shrink-0 snap-start min-[480px]:w-[260px] sm:w-[280px]">
            <QuizCard quiz={quiz} onClick={onSelect} eager={index < 4} />
          </div>
        ))}
      </HorizontalScroller>
    </section>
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
}: {
  filters: FilterRule[];
  onSelect: (quiz: QuizSummaryDTO) => void;
}) {
  const { data } = useQuery(
    catalogueQueryOptions({ page: 1, sortBy: "newest", filters, catalogue: "picked" })
  );
  const quizzes = (data?.items ?? []).slice(0, SHELF_SIZE);
  // Fewer than four and a row reads as a gap, not a shelf.
  if (quizzes.length < 4) return null;
  return <Shelf id="new-picks" title="New picks" quizzes={quizzes} onSelect={onSelect} />;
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
}: {
  onSelect: (quiz: QuizSummaryDTO) => void;
  onSeeAll: () => void;
}) {
  const { data } = useQuery(
    catalogueQueryOptions({
      page: 1,
      sortBy: "newest",
      filters: [rule.eq("format", "Associations")],
      catalogue: "picked",
    })
  );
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
    />
  );
}
