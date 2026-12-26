import { useState, useCallback, useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { QuizCard } from "./components/quiz-card";
import { DEFAULT_SORT, type SortOption } from "./components/quiz-header";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, SearchX } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { QuizStartModal } from "./components/quiz-start-modal";
import {
  useSharedQuiz,
  sharedQuizToSummary,
} from "./Sessions/api/get-shared-quiz";
import { QuizSummaryDTO } from "@/types/quiz-types";
import { useDisclosure } from "@/hooks/use-disclosure";
import { useDebounce } from "@/hooks/use-debounce";
import { rule } from "@/lib/filtering";
import { pagedResponseToPagination } from "@/lib/pagination-query";
import { PaginationControls } from "@/components/ui/pagination-control";
import { useQuestionCategoryData } from "../Dashboard/Pages/Question/Entities/Categories/api/get-question-categories";
import { useQuestionDifficultyData } from "../Dashboard/Pages/Question/Entities/Difficulty/api/get-question-difficulties";
import { useQuestionLanguageData } from "../Dashboard/Pages/Question/Entities/Language/api/get-question-language";
import {
  CATEGORY_PARAM,
  findCategoryByName,
  DEFAULT_LANGUAGE_NAME,
  useQuizFilterState,
  type QuizFacetKey,
} from "./components/quiz-filters";
import { scrollAppToTop } from "@/lib/app-scroll";
import { quizPlayPath } from "./quiz-play-path";
import { useFormatAvailable } from "../Dashboard/Pages/Quiz/format-access";
import { CatalogueScopeSwitch, type CatalogueChoice } from "./components/catalogue-scope-switch";
import { CATALOGUE_PAGE_SIZE, DEFAULT_CATALOGUE, catalogueQueryOptions } from "./catalogue-query";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  cardEntrance,
  controlsEntrance,
  useCatalogueColumns,
} from "./components/catalogue-motion";
import { QuizGridSkeleton } from "./components/quiz-card/quiz-card-skeleton";
import { CATALOGUE_GRID_CLASS } from "./components/quiz-card/grid";
import {
  AppliedFilterChip,
  CatalogueFilterBar,
  CatalogueResultsBar,
  CategoryChips,
  FORMAT_OPTIONS,
  type FilterChip,
  type FormatFilter,
} from "./components/catalogue-filter-bar";
import { BoardsShelf, NewPicksShelf } from "./components/catalogue-shelf";
import { cn } from "@/utils/cn";
import { isUnspecifiedLookup } from "@/pages/Dashboard/Pages/Question/Entities/lookup-visibility";

// Single-player only: multiplayer hosts pick their quiz inside the lobby
// (Multiplayer/components/lobby/quiz-selection-dialog.tsx), which keeps its own
// QuizToolbar + QuizFilterPanel. The old ?mode=multiplayer branch here was dead code.

export function QuizSelection() {
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState("");
  // Defaults to "variety": the first page interleaves categories so new users see
  // the breadth of quizzes on offer (docs/quiz/quiz-discovery.md).
  const [sortBy, setSortBy] = useState<SortOption>(DEFAULT_SORT);
  const [pageNumber, setPageNumber] = useState(1);
  const [selectedQuiz, setSelectedQuiz] = useState<QuizSummaryDTO | null>(null);
  const { close, open, isOpen } = useDisclosure();

  /**
   * Arrived from a share link (`/play/shared/:token` redirects here).
   *
   * The quiz is Unlisted, so it is not in the catalogue behind this page and never will be —
   * the grid cannot be the source for it. It is resolved by token instead, and the same query
   * key was already fetched by the redirecting route, so this is a cache read rather than a
   * second request.
   *
   * The token is kept in the URL rather than in router state so a refresh still works: state
   * would vanish and leave the recipient staring at a catalogue that does not contain the quiz
   * someone sent them.
   */
  const [searchParams, setSearchParams] = useSearchParams();
  const sharedToken = searchParams.get("shared");
  const { data: sharedQuiz } = useSharedQuiz({
    token: sharedToken ?? "",
    queryConfig: { enabled: Boolean(sharedToken) },
  });

  // Debounce search so we don't fire a request on every keystroke.
  const debouncedSearch = useDebounce(searchQuery, 400);

  // Facet changes reset the page in the same render — resetting in an effect
  // fired one render late and briefly queried an out-of-range page.
  const resetPage = useCallback(() => setPageNumber(1), []);

  // Filter option lists (with ids) — the API filters by id, not by name.
  const { data: categoryData } = useQuestionCategoryData({});
  const categories = categoryData ?? [];
  const { data: difficulties = [] } = useQuestionDifficultyData({});
  const { data: languages = [] } = useQuestionLanguageData({});
  // The seeded "Unspecified" rows are never offered here, to anyone (2026-11-29; admins used to
  // get them). They're an internal default, not something a player browses by — a quiz filed
  // under one is still found by searching for it.
  const visibleCategories = categories.filter((c) => !isUnspecifiedLookup(c.name));
  const visibleDifficulties = difficulties.filter((d) => !isUnspecifiedLookup(d.level));
  const visibleLanguages = languages.filter((l) => !isUnspecifiedLookup(l.language));

  /**
   * Arrived via `?category=<name>` (category-param.ts) — e.g. the landing page's "Play a full …
   * quiz". Resolved once, on mount: the loader prefetches the categories whenever the param is
   * present, so they are already cached here. `id: null` = no category by that name;
   * `id: undefined` = categories couldn't be loaded, so we can't tell — then the param is
   * ignored silently rather than claiming the category doesn't exist.
   */
  const [arrival] = useState(() => {
    const name = searchParams.get(CATEGORY_PARAM)?.trim();
    if (!name) return null;
    if (!categoryData) return { name, id: undefined };
    const match = findCategoryByName(categoryData, name);
    // The stored spelling, not the link's: the note should say "Geography", not "geography".
    return { name: match?.name ?? name, id: match?.id ?? null };
  });

  // Multi-select facets (category / difficulty / language) → `in` filter rules.
  const {
    selections,
    toggle,
    setFacet,
    clear: clearFacets,
    filters,
    activeCount: facetCount,
    usingLanguageDefault,
    dropLanguageDefault,
  } = useQuizFilterState(
    resetPage,
    arrival?.id != null ? { categoryIds: [arrival.id] } : undefined,
    // Starts on English until the visitor picks languages (default-language.ts). The loader
    // has cached the languages, so the first query already carries the filter.
    languages
  );

  // Format: quizzes, Associations boards, or both. Offered only to someone who can see boards —
  // while the format is in preview that is admins (format-access.ts); for anyone else the server
  // returns no boards anyway, so the control would have nothing to separate.
  const boardsAvailable = useFormatAvailable("Associations");

  // Picked (the main catalogue) or community quizzes — docs/media/moderation.md.
  const [catalogue, setCatalogue] = useState<CatalogueChoice>(DEFAULT_CATALOGUE);
  const handleCatalogueChange = useCallback(
    (next: CatalogueChoice) => {
      setCatalogue(next);
      resetPage();
    },
    [resetPage]
  );
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("all");
  const handleFormatChange = useCallback(
    (next: FormatFilter) => {
      setFormatFilter(next);
      resetPage();
    },
    [resetPage]
  );

  // Search + filters + sort + paging, all server-side (/quiz/search, scope "public"). Built by
  // catalogue-query.ts, which the route loader uses too — so page 1 is already cached on arrival.
  //
  // keepPreviousData: while another page / filter / sort loads, the current cards stay on
  // screen, dimmed, instead of being swapped for a loader and back. `isLoading` is then only
  // true when there is nothing to show at all (a failed prefetch, or a `?category=` arrival).
  const {
    data: quizData,
    isLoading,
    isPlaceholderData,
  } = useQuery({
    ...catalogueQueryOptions({
      page: pageNumber,
      search: debouncedSearch,
      sortBy,
      filters:
        boardsAvailable && formatFilter !== "all" ? [...filters, rule.eq("format", formatFilter)] : filters,
      catalogue,
    }),
    placeholderData: keepPreviousData,
  });

  /**
   * The arrival's category exists but has no public quizzes: drop the filter and say so,
   * rather than landing someone on "No quizzes found". Set during render (React's
   * "adjust state while rendering" pattern), so the empty grid never paints — an Effect would
   * show it for a frame first. Only while the list is still exactly what the link asked for.
   */
  const [arrivalWasEmpty, setArrivalWasEmpty] = useState(false);
  const showingArrivalOnly =
    arrival?.id != null &&
    selections.categoryIds.length === 1 &&
    selections.categoryIds[0] === arrival.id &&
    selections.difficultyIds.length === 0 &&
    !debouncedSearch;
  if (!arrivalWasEmpty && showingArrivalOnly && quizData && quizData.totalItems === 0) {
    setArrivalWasEmpty(true);
    clearFacets({ remember: false });
  }

  /**
   * The same for the starting English (default-language.ts): no English quiz in this view, so
   * show every language and say so — not remembered, so English is tried again next visit.
   * Only while English is ours, not the visitor's, and nothing else narrows the list.
   */
  const [languageDefaultWasEmpty, setLanguageDefaultWasEmpty] = useState(false);
  if (
    usingLanguageDefault &&
    facetCount === 1 &&
    !debouncedSearch &&
    !isPlaceholderData &&
    quizData &&
    quizData.totalItems === 0
  ) {
    setLanguageDefaultWasEmpty(true);
    dropLanguageDefault();
  }

  // The note stays until the visitor filters or searches for something themselves.
  const arrivalNote =
    arrival &&
    (arrival.id === null || arrivalWasEmpty) &&
    facetCount === 0 &&
    !searchQuery
      ? `No ${arrival.name} quizzes yet — here's everything else.`
      : languageDefaultWasEmpty && facetCount === 0 && !searchQuery
        ? `No ${DEFAULT_LANGUAGE_NAME} quizzes here yet — here's every language.`
        : null;

  const quizzes = quizData?.items ?? [];
  const pagination = quizData ? pagedResponseToPagination(quizData) : undefined;

  /**
   * The entrance (catalogue-motion.ts) runs on arrival and again whenever the set of cards
   * changes. The grid is keyed by the cards it shows, not by the query: with keepPreviousData
   * the query changes first and the cards a moment later, and the wave belongs to the new cards.
   *
   * Reduced motion is read synchronously (useMediaQuery) — a hook that corrected itself after
   * the first frame would start the full entrance and then change its target mid-flight.
   */
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const columns = useCatalogueColumns();
  // When the page mounted — a shelf that mounts well after it is arriving late and opens from
  // zero height rather than landing on top of the grid (catalogue-shelf.tsx).
  const [pageMountedAt] = useState(() => performance.now());
  const resultsKey = quizzes.map((q) => q.id).join(",");

  // What the visitor chose — the starting English is ours, not theirs, so it doesn't count: it
  // neither hides the shelf nor offers "Clear filters".
  const chosenFilterCount =
    (searchQuery ? 1 : 0) +
    selections.categoryIds.length +
    selections.difficultyIds.length +
    (usingLanguageDefault ? 0 : selections.languageIds.length) +
    (boardsAvailable && formatFilter !== "all" ? 1 : 0);

  // What *Filters* itself holds — the button's number.
  const panelFilterCount =
    selections.difficultyIds.length +
    (usingLanguageDefault ? 0 : selections.languageIds.length) +
    (boardsAvailable && formatFilter !== "all" ? 1 : 0);

  // One removable chip per active filter value, for the results bar and the empty state.
  const filterChips: FilterChip[] = [];
  if (searchQuery)
    filterChips.push({
      key: "search",
      label: `“${searchQuery}”`,
      onClear: () => setSearchQuery(""),
    });
  const chipSources: {
    facet: QuizFacetKey;
    ids: number[];
    labelOf: (id: number) => string | undefined;
  }[] = [
    {
      facet: "categoryIds",
      ids: selections.categoryIds,
      labelOf: (id) => categories.find((c) => c.id === id)?.name,
    },
    {
      facet: "difficultyIds",
      ids: selections.difficultyIds,
      labelOf: (id) => difficulties.find((d) => d.id === id)?.level,
    },
    {
      facet: "languageIds",
      ids: selections.languageIds,
      labelOf: (id) => languages.find((l) => l.id === id)?.language,
    },
  ];
  for (const { facet, ids, labelOf } of chipSources) {
    for (const id of ids) {
      const label = labelOf(id);
      if (label)
        filterChips.push({
          key: `${facet}-${id}`,
          label,
          onClear: () => toggle(facet, id),
        });
    }
  }

  if (boardsAvailable && formatFilter !== "all")
    filterChips.push({
      key: "format",
      label: FORMAT_OPTIONS.find((o) => o.value === formatFilter)?.label ?? formatFilter,
      onClear: () => handleFormatChange("all"),
    });

  const resultCount = pagination?.totalItems ?? quizzes.length;
  const shownCount = isLoading || isPlaceholderData ? null : resultCount;
  // The category chips are behind the pinned bar or above it: the bar offers them instead.
  const [chipsOutOfView, setChipsOutOfView] = useState(false);

  /**
   * The "New picks" shelf (catalogue-shelf.tsx) shows only on the unfiltered first page of the
   * picked catalogue in its default order, and only when there is more than one page — on a
   * catalogue that fits one page it would just repeat the grid.
   */
  const showShelf =
    catalogue === "picked" &&
    pageNumber === 1 &&
    chosenFilterCount === 0 &&
    sortBy === DEFAULT_SORT &&
    !isLoading &&
    resultCount > CATALOGUE_PAGE_SIZE;

  /** The Associations row: the same unfiltered first page, for whoever can see boards. */
  const showBoardsShelf =
    boardsAvailable &&
    catalogue === "picked" &&
    pageNumber === 1 &&
    chosenFilterCount === 0 &&
    sortBy === DEFAULT_SORT;

  // Search is debounced, so its page reset happens when the debounced value lands.
  useEffect(() => {
    setPageNumber(1);
  }, [debouncedSearch]);

  const handleSortChange = useCallback((v: SortOption) => {
    setSortBy(v);
    setPageNumber(1);
  }, []);

  const clearFilters = useCallback(() => {
    setSearchQuery("");
    clearFacets();
    setFormatFilter("all");
    setPageNumber(1);
  }, [clearFacets]);

  // "All" on the category row: the categories off, the rest of the filters as they were.
  const clearCategories = useCallback(() => {
    for (const id of selections.categoryIds) toggle("categoryIds", id);
  }, [selections.categoryIds, toggle]);

  const handleQuizClick = useCallback(
    (quiz: QuizSummaryDTO) => {
      setSelectedQuiz(quiz);
      open();
    },
    [open]
  );

  useEffect(() => {
    if (!sharedQuiz) return;
    setSelectedQuiz(sharedQuizToSummary(sharedQuiz));
    open();
  }, [sharedQuiz, open]);

  const handleCloseModal = useCallback(() => {
    close();
    setSelectedQuiz(null);
    // Drop `?shared=` on dismiss, or the effect above reopens the dialog the moment anything
    // else re-renders this page — and the recipient could never reach the catalogue behind it.
    if (sharedToken) {
      const next = new URLSearchParams(searchParams);
      next.delete("shared");
      setSearchParams(next, { replace: true });
    }
  }, [close, sharedToken, searchParams, setSearchParams]);

  const handleStartQuiz = useCallback(
    (quizId: number) => {
      close();
      // The grant travels to the play route for a shared quiz. Without it, starting a session
      // on an Unlisted quiz you don't own is refused server-side — the quiz would resolve,
      // the dialog would open, and Play would fail. The format picks the play screen: a board
      // has its own (quizPlayPath).
      const format = selectedQuiz?.id === quizId ? selectedQuiz.format : undefined;
      navigate(quizPlayPath({ id: quizId, format }, sharedToken));
    },
    [navigate, close, sharedToken, selectedQuiz]
  );

  return (
    // font-app: clean sans body text everywhere on the page (the layout defaults to the playful
    // display font, which is kept for quiz titles). flex-1 (not min-h-full/h-full): the page is a
    // flex child of the layout's min-h-full column (docs/RESPONSIVE.md).
    //
    // bg-background since 2026-11-23: the cards are the surfaces, on a plain page — the old
    // tinted page under tinted controls is what made everything read as the same weight.
    //
    // A flex column all the way down (2026-11-28), so the empty state can take whatever height the
    // screen has left: it fills to the bottom of the viewport, and no further — there is nothing
    // under it to scroll to.
    <div className="flex flex-1 flex-col bg-background font-app tracking-normal text-foreground">
      <div className="relative mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-4 pb-10 pt-4 sm:px-6 sm:pb-14 sm:pt-6 md:px-8">
        {/* The heading row: Back, the title, and Picked / Community — which catalogue you are in,
            above every filter (catalogue-scope-switch.tsx). Beside the title from `sm`, under it
            and full width on a phone. */}
        <motion.div
          {...controlsEntrance(reduceMotion)}
          className="mb-4 flex flex-wrap items-center gap-3 sm:mb-5"
        >
          <button
            type="button"
            onClick={() => navigate("/choose-mode")}
            aria-label="Back to mode selection"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground dark:border-foreground/15"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Quizzes</h1>
          <div className="w-full sm:ml-auto sm:w-auto">
            <CatalogueScopeSwitch value={catalogue} onValueChange={handleCatalogueChange} />
          </div>
        </motion.div>

        {/* The one row that stays: search and Filters. The header hides on scrolling down (Header.tsx)
            and the bar takes the very top of the screen; scrolling up, the header slides back in and
            the bar moves down with it, so both can be used. (Its top is measured from under the
            layout's header padding, hence minus the height.) It bleeds to the page
            edges, and is only marked off from the page (the line under it) once cards pass below. */}
        <motion.div
          {...controlsEntrance(reduceMotion)}
          className={cn(
            "sticky top-[calc(var(--header-visible,0px)-var(--header-height,4rem))] z-20 -mx-4 border-b bg-background/95 px-4 py-3 backdrop-blur transition-[top,border-color] duration-300 ease-out motion-reduce:transition-none supports-[backdrop-filter]:bg-background/80 sm:-mx-6 sm:px-6 md:-mx-8 md:px-8",
            chipsOutOfView ? "border-border dark:border-foreground/10" : "border-transparent"
          )}
        >
          <CatalogueFilterBar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            categories={visibleCategories}
            difficulties={visibleDifficulties}
            languages={visibleLanguages}
            selections={selections}
            onToggle={toggle}
            onSetFacet={setFacet}
            onClearCategories={clearCategories}
            showCategoryMenu={chipsOutOfView}
            boardsAvailable={boardsAvailable}
            formatFilter={formatFilter}
            onFormatChange={handleFormatChange}
            sortBy={sortBy}
            onSortChange={handleSortChange}
            resultCount={shownCount}
            panelFilterCount={panelFilterCount}
          />
        </motion.div>

        <motion.div {...controlsEntrance(reduceMotion)} className="mb-6">
          <CategoryChips
            categories={visibleCategories}
            selected={selections.categoryIds}
            onToggle={(id) => toggle("categoryIds", id)}
            onClear={clearCategories}
            onOutOfView={setChipsOutOfView}
          />
        </motion.div>

        {arrivalNote && (
          <p
            role="status"
            className="mb-5 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground dark:border-foreground/15"
          >
            {arrivalNote}
          </p>
        )}

        {/* The shelves open and close (catalogue-motion.ts, "shelfEntrance"); AnimatePresence
            lets one close when a filter hides it, so the grid slides up instead of jumping. */}
        <AnimatePresence>
          {showShelf && (
            <NewPicksShelf
              key="new-picks"
              filters={filters}
              onSelect={handleQuizClick}
              pageMountedAt={pageMountedAt}
            />
          )}
          {showBoardsShelf && (
            <BoardsShelf
              key="boards"
              onSelect={handleQuizClick}
              onSeeAll={() => handleFormatChange("Associations")}
              pageMountedAt={pageMountedAt}
            />
          )}
        </AnimatePresence>

        {(showShelf || showBoardsShelf) && (
          <h2 className="mb-1 text-base font-semibold text-foreground">All picked quizzes</h2>
        )}

        <CatalogueResultsBar
          resultCount={shownCount}
          // The search's own text is in the field, a row up.
          chips={filterChips.filter((chip) => chip.key !== "search")}
          onClearAll={chosenFilterCount > 0 ? clearFilters : undefined}
          sortBy={sortBy}
          onSortChange={handleSortChange}
        />

        {/* Nothing to show yet — only when the loader's prefetch didn't cover this query (a
            `?category=` arrival, a failed prefetch). Cards in their own shape, so the real ones
            land where the skeleton stood. */}
        {isLoading ? (
          <QuizGridSkeleton count={CATALOGUE_PAGE_SIZE} />
        ) : quizzes.length === 0 ? (
          <EmptyResults
            filterChips={filterChips}
            onClearAll={chosenFilterCount > 0 ? clearFilters : undefined}
            reduceMotion={reduceMotion}
          />
        ) : (
          <div
            key={resultsKey}
            // auto-rows-fr + h-full wrappers stretch every card to its row's height. Dimmed while
            // the next results load over these (keepPreviousData) — no spinner, no skeleton.
            className={cn(
              CATALOGUE_GRID_CLASS,
              "transition-opacity duration-200 motion-reduce:transition-none",
              isPlaceholderData && "opacity-60"
            )}
            aria-busy={isPlaceholderData}
          >
            {quizzes.map((quiz, index) => (
              <motion.div key={quiz.id} {...cardEntrance(index, columns, reduceMotion)} className="h-full scroll-mt-20">
                <QuizCard quiz={quiz} onClick={handleQuizClick} eager={index < columns * 2} />
              </motion.div>
            ))}
          </div>
        )}

        <PaginationControls
          pagination={pagination}
          onPageChange={(newPage) => {
            setPageNumber(newPage);
            // The window never scrolls in this app — scroll the app-shell container instead.
            scrollAppToTop();
          }}
        />
      </div>

      {isOpen && selectedQuiz && (
        <QuizStartModal
          quiz={selectedQuiz as QuizSummaryDTO}
          isOpen={isOpen}
          onClose={handleCloseModal}
          onStartQuiz={handleStartQuiz}
        />
      )}
    </div>
  );
}

/**
 * No results: say which filters left nothing, let each be dropped in one tap, and offer to clear
 * them all — never a dead end (docs/quiz/filtering.md).
 */
function EmptyResults({
  filterChips,
  onClearAll,
  reduceMotion,
}: {
  filterChips: FilterChip[];
  onClearAll?: () => void;
  reduceMotion: boolean;
}) {
  return (
    <motion.div
      // flex-1: fills the page's remaining height (see the page's root); the min height keeps it a
      // card on a short screen, where the page then scrolls as it would anyway.
      className="flex min-h-[16rem] flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border px-6 py-14 text-center dark:border-foreground/15 sm:py-20"
      initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      <SearchX className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
      <p className="text-base font-semibold text-foreground">No quizzes match these filters</p>
      {filterChips.length > 0 && (
        <div className="flex max-w-xl flex-wrap justify-center gap-2">
          {filterChips.map((chip) => (
            <AppliedFilterChip key={chip.key} chip={chip} />
          ))}
        </div>
      )}
      {onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          className="text-sm font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
        >
          Clear all filters
        </button>
      )}
    </motion.div>
  );
}
