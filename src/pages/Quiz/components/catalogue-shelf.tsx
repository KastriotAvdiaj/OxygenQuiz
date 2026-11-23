import { useQuery } from "@tanstack/react-query";
import type { FilterRule } from "@/lib/filtering";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { catalogueQueryOptions } from "../catalogue-query";
import { QuizCard } from "./quiz-card";

/** Cards on the shelf: NN/g's carousels are judged within 3–4 swipes, so the row stays short. */
const SHELF_SIZE = 8;
/** Fewer than this and a row reads as a gap, not a shelf. */
const SHELF_MIN = 4;

/**
 * "New picks": the newest picked quizzes, in one sideways row above the full grid
 * (docs/quiz/quiz-discovery.md, "The shelf"). The page decides *when* it shows — only on the
 * unfiltered first page, and only when the grid has more than one page, since on a catalogue that
 * fits one page the shelf would only repeat it. It is not "Oxygen Picks": the grid below already
 * is the picked catalogue, so a picks row would repeat that too.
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
  if (quizzes.length < SHELF_MIN) return null;

  return (
    <section aria-labelledby="new-picks-heading" className="mb-8 sm:mb-10">
      <h2 id="new-picks-heading" className="mb-3 text-base font-semibold text-foreground">
        New picks
      </h2>
      {/* Scroll-snap row; the next card peeks at the edge to say there is more. Bleeds to the
          page edge on phones, where the page padding would otherwise clip it mid-card. */}
      <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] sm:-mx-6 sm:px-6 md:-mx-8 md:px-8 lg:mx-0 lg:px-0">
        {quizzes.map((quiz, index) => (
          <li key={quiz.id} className="w-[72%] shrink-0 snap-start min-[480px]:w-[260px] sm:w-[280px]">
            <QuizCard quiz={quiz} onClick={onSelect} eager={index < 4} />
          </li>
        ))}
      </ul>
    </section>
  );
}
