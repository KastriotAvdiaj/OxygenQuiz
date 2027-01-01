import { useCallback, useRef } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PaginationControls } from "@/components/ui/pagination-control";
import { ArchiveX } from "lucide-react";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import type {
  QuestionCategory,
  QuestionDifficulty,
  QuestionLanguage,
} from "@/types/question-types";
import type { Pagination } from "@/types/common-types";
import type { SelectedQuiz } from "../../hooks/use-lobby-connection";
import { cn } from "@/utils/cn";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  QuizToolbar,
} from "@/pages/Quiz/components/quiz-header";
import {
  type QuizFacetKey,
  type QuizFilterSelections,
} from "@/pages/Quiz/components/quiz-filters";
import { motion, AnimatePresence } from "framer-motion";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { LobbyQuizCard, LobbyQuizGrid, LobbyQuizGridSkeleton } from "./lobby-quiz-card";
import { QuizPickerFilters } from "./quiz-picker-filters";

/** The two lists a host picks from: the public catalogue, or their own quizzes (any status). */
export type LobbyQuizScope = "public" | "mine";

/** The host picks what is played; anyone else suggests it to them, in the chat. */
export type QuizPickerPurpose = "pick" | "suggest";

const COPY = {
  pick: {
    title: "Select a Quiz",
    public: "Everyone in the lobby plays the one you pick.",
    mine: "Unlisted and Drafts too: everyone in the lobby can play the one you pick.",
  },
  suggest: {
    title: "Suggest a Quiz",
    public: "It goes in the chat, where the host can pick it.",
    mine: "Unlisted and Drafts too: the host can play it with this lobby while you're here. It stays private everywhere else.",
  },
} as const;

export interface QuizSelectionDialogViewProps {
  isOpen: boolean;
  onClose: () => void;
  selectedQuiz: SelectedQuiz | null;
  purpose?: QuizPickerPurpose;

  scope: LobbyQuizScope;
  onScopeChange: (scope: LobbyQuizScope) => void;

  searchQuery: string;
  onSearchChange: (value: string) => void;
  resultCount: number;
  onClearFilters: () => void;

  facetCount: number;
  /** Whether "Unspecified" is offered as a facet (catalog admins only). */
  showUnspecified?: boolean;
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  languages: QuestionLanguage[];
  selections: QuizFilterSelections;
  onSetFacet: (facet: QuizFacetKey, ids: number[]) => void;

  isLoading: boolean;
  /** The next results are on their way; the current ones stay, dimmed. */
  isRefreshing?: boolean;
  quizzes: QuizSummaryDTO[];
  onSelectQuiz: (quiz: QuizSummaryDTO) => void;

  pagination?: Pagination;
  onPageChange: (page: number) => void;
}

/**
 * Presentational half of QuizSelectionDialog: the search/filter toolbar, quiz grid, and
 * pagination. Split out of the hook-wired component (useSearchQuizzes + 3 facet-data queries)
 * so it can be previewed in Storybook with no backend — same pattern as MultiplayerGame /
 * QuizInterface.
 */
export const QuizSelectionDialogView = ({
  isOpen,
  onClose,
  selectedQuiz,
  purpose = "pick",
  scope,
  onScopeChange,
  searchQuery,
  onSearchChange,
  resultCount,
  onClearFilters,
  facetCount,
  showUnspecified = false,
  categories,
  difficulties,
  languages,
  selections,
  onSetFacet,
  isLoading,
  isRefreshing = false,
  quizzes,
  onSelectQuiz,
  pagination,
  onPageChange,
}: QuizSelectionDialogViewProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const reduceMotion = usePrefersReducedMotion();

  const hasActiveFilters = Boolean(searchQuery) || facetCount > 0;

  const handlePageChange = useCallback(
    (newPage: number) => {
      scrollRef.current?.scrollTo({ top: 0 });
      onPageChange(newPage);
    },
    [onPageChange]
  );

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* One height whatever it holds: three results, thirty, or none while a filter is changed, and
          the dialog stays where it is under the pointer. */}
      <DialogContent className="flex h-[min(46rem,90dvh)] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden rounded-lg p-0 sm:max-w-2xl lg:max-w-5xl">
        <div className="p-4 sm:p-6 pb-2 space-y-4 flex flex-col shrink-0">
          <DialogHeader className="space-y-2">
            {/* pr-8: the dialog's ✕ has that corner. */}
            <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
              <DialogTitle className="text-xl sm:text-2xl font-bold font-quiz tracking-wider text-foreground">
                {COPY[purpose].title}
              </DialogTitle>
              {/* Replaced a static "Public Only" badge. Your own Unlisted and Draft quizzes are
                  hostable (QuizHub.SelectQuiz allows an owner any status), and this is the
                  only place a host can reach them — the catalogue never lists them. */}
              <SegmentedControl
                aria-label="Which quizzes to show"
                value={scope}
                onValueChange={onScopeChange}
                options={[
                  { value: "public", label: "Public" },
                  { value: "mine", label: "My quizzes" },
                ]}
              />
            </div>
            <DialogDescription className="text-left text-sm text-muted-foreground">
              {COPY[purpose][scope]}
            </DialogDescription>
          </DialogHeader>

          <QuizToolbar
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            resultCount={resultCount}
            activeFilterCount={(searchQuery ? 1 : 0) + facetCount}
            onClearFilters={onClearFilters}
            filterAction={
              <QuizPickerFilters
                categories={categories}
                difficulties={difficulties}
                languages={languages}
                showUnspecified={showUnspecified}
                selections={selections}
                onSetFacet={onSetFacet}
              />
            }
          />
        </div>

        {/* Scrollable quiz list */}
        <div
          ref={scrollRef}
          aria-busy={isRefreshing}
          // pt-2: a hovered card rises a pixel or two, and the scroller would clip it.
          className="min-h-0 flex-1 overflow-y-auto p-4 pt-2 scrollbar-thin sm:p-6 sm:pt-2"
        >
          {isLoading ? (
            <LobbyQuizGridSkeleton />
          ) : quizzes.length === 0 ? (
            <motion.div
              className="flex h-40 flex-col items-center justify-center gap-3 text-sm sm:text-base text-muted-foreground"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <ArchiveX className="h-8 w-8 sm:h-10 sm:w-10 opacity-50" />
              <span>
                {scope === "mine" && !hasActiveFilters
                  ? "You haven't made any quizzes yet"
                  : "No quizzes found"}
              </span>
              {hasActiveFilters && (
                <button
                  onClick={onClearFilters}
                  className="text-xs text-primary hover:underline font-medium"
                >
                  Clear filters
                </button>
              )}
            </motion.div>
          ) : (
            <div className={cn("transition-opacity duration-200", isRefreshing && "opacity-60")}>
              <LobbyQuizGrid>
                <AnimatePresence mode="popLayout">
                  {quizzes.map((quiz) => (
                    <motion.div
                      key={quiz.id}
                      layout={!reduceMotion}
                      initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.97 }}
                      transition={{ duration: 0.2 }}
                    >
                      <LobbyQuizCard
                        quiz={quiz}
                        selected={selectedQuiz?.id === quiz.id.toString()}
                        own={scope === "mine"}
                        onSelect={onSelectQuiz}
                      />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </LobbyQuizGrid>
            </div>
          )}
        </div>

        {pagination && pagination.totalPages > 1 && (
          <div className="border-t border-border/60 px-4 sm:px-6 py-2.5">
            <PaginationControls
              pagination={pagination}
              onPageChange={handlePageChange}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
