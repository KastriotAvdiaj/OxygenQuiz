import { useState, useCallback, useEffect } from "react";
import { useSearchQuizzes } from "@/pages/Dashboard/Pages/Quiz/api/search-quizzes";
import { type FilterQuery } from "@/lib/filtering";
import { pagedResponseToPagination } from "@/lib/pagination-query";
import { toSelectedQuiz, type QuizSummaryDTO, type SelectedQuiz } from "@/types/quiz-types";
import { SORT_RULES, DEFAULT_SORT } from "@/pages/Quiz/components/quiz-header";
import { useDebounce } from "@/hooks/use-debounce";
import { useQuestionCategoryData } from "@/pages/Dashboard/Pages/Question/Entities/Categories/api/get-question-categories";
import { useQuestionDifficultyData } from "@/pages/Dashboard/Pages/Question/Entities/Difficulty/api/get-question-difficulties";
import { useQuestionLanguageData } from "@/pages/Dashboard/Pages/Question/Entities/Language/api/get-question-language";
import { useQuizFilterState } from "@/pages/Quiz/components/quiz-filters";
import { QuizSelectionDialogView, type LobbyQuizScope, type QuizPickerPurpose } from "./quiz-selection-dialog-view";
import { useCanSelectUnspecifiedLookup } from "@/pages/Dashboard/Pages/Question/Entities/lookup-visibility";

// Matches the /choose-quiz page size, so an identical filter/sort/page state reuses its
// React-Query cache entry (key includes the full query object).
const PAGE_SIZE = 12;

interface QuizSelectionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectQuiz: (quiz: SelectedQuiz) => void;
  selectedQuiz: SelectedQuiz | null;
  purpose: QuizPickerPurpose;
}

export const QuizSelectionDialog = ({
  isOpen,
  onClose,
  onSelectQuiz,
  selectedQuiz,
  purpose,
}: QuizSelectionDialogProps) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  /**
   * Which quizzes to choose from. A player who isn't the host suggests from the same two lists
   * (`IQuizService.CanSuggestQuizAsync`, multiplayer.md §4.6). "mine" is how a host runs their own Unlisted (or
   * Draft) quiz for friends: the catalogue never lists those, but the hub lets an owner host any
   * quiz of theirs — the API counterpart is `IQuizService.CanHostQuizAsync`, called from
   * `QuizHub.SelectQuiz`. Lobby membership is then the participants' access grant
   * (docs/quiz/quiz-visibility.md, "Unlisted via multiplayer lobby").
   */
  const [scope, setScope] = useState<LobbyQuizScope>("public");
  // Read before the facets: they start on English (default-language.ts), as /choose-quiz does.
  // Undefined until loaded — the default appears once they arrive.
  const { data: languages } = useQuestionLanguageData({});

  const debouncedSearch = useDebounce(searchQuery, 400);

  // One category, difficulty and language each → `in` filter rules.
  const {
    selections,
    setFacet,
    clear: clearFacets,
    filters,
    activeCount: facetCount,
    selectionKey,
  } = useQuizFilterState(undefined, undefined, languages);
  const showUnspecified = useCanSelectUnspecifiedLookup();

  const { data: categories = [] } = useQuestionCategoryData({});
  const { data: difficulties = [] } = useQuestionDifficultyData({});

  // No sort control in the dialog — space is tight, so it always uses the
  // "variety" default (same as /choose-quiz; docs/quiz/quiz-discovery.md).
  const query: FilterQuery = {
    page: pageNumber,
    pageSize: PAGE_SIZE,
    search: debouncedSearch || undefined,
    sort: [SORT_RULES[DEFAULT_SORT]],
    filters,
  };

  const { data: quizData, isLoading, isPlaceholderData } = useSearchQuizzes({
    scope,
    query,
    queryConfig: {
      // The results stay while the next arrive — within one list. The other list's quizzes under
      // this tab would be the wrong ones, and pressable.
      placeholderData: (previous, previousQuery) =>
        previousQuery?.queryKey[2] === scope ? previous : undefined,
    },
  });

  const quizzes = quizData?.items ?? [];
  const pagination = quizData ? pagedResponseToPagination(quizData) : undefined;

  // Reset to the first page whenever the filter/search criteria change.
  useEffect(() => {
    setPageNumber(1);
  }, [debouncedSearch, selectionKey]);

  // Page reset in the handler, not the Effect above: a different list starts at page 1, and doing
  // it here means the first request for the new scope is already the right one.
  const handleScopeChange = useCallback((next: LobbyQuizScope) => {
    setScope(next);
    setPageNumber(1);
  }, []);

  const clearFilters = useCallback(() => {
    setSearchQuery("");
    clearFacets();
  }, [clearFacets]);

  const handleQuizSelect = useCallback(
    (quiz: QuizSummaryDTO) => {
      onSelectQuiz(toSelectedQuiz(quiz));
      onClose();
    },
    [onSelectQuiz, onClose]
  );

  return (
    <QuizSelectionDialogView
      isOpen={isOpen}
      onClose={onClose}
      selectedQuiz={selectedQuiz}
      purpose={purpose}
      scope={scope}
      onScopeChange={handleScopeChange}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      resultCount={quizData?.totalItems ?? quizzes.length}
      onClearFilters={clearFilters}
      facetCount={facetCount}
      showUnspecified={showUnspecified}
      categories={categories}
      difficulties={difficulties}
      languages={languages ?? []}
      selections={selections}
      onSetFacet={setFacet}
      isLoading={isLoading}
      isRefreshing={isPlaceholderData}
      quizzes={quizzes}
      onSelectQuiz={handleQuizSelect}
      pagination={pagination}
      onPageChange={setPageNumber}
    />
  );
};
