import React, { useState, useEffect, useRef } from "react";
import { Plus } from "lucide-react";
import { QuestionType } from "@/types/question-types";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui";
import { LiftedButton } from "@/common/LiftedButton";
import { useDebounce } from "@/hooks/use-debounce";
import { useQuestionCategoryData } from "../../../../../Question/Entities/Categories/api/get-question-categories";
import { CategorySelect } from "../../../../../Question/Entities/Categories/Components/select-question-category";
import { useQuestionDifficultyData } from "../../../../../Question/Entities/Difficulty/api/get-question-difficulties";
import { DifficultySelect } from "../../../../../Question/Entities/Difficulty/Components/select-question-difficulty";
import { useQuestionLanguageData } from "../../../../../Question/Entities/Language/api/get-question-language";
import { LanguageSelect } from "../../../../../Question/Entities/Language/components/select-question-language";
import { QuestionTabContent } from "../../../../../Question/Components/QuestionsTabContent";
import { cn } from "@/utils/cn";
import { useQuiz } from "../../Quiz-questions-context";
import { useDisclosure } from "@/hooks/use-disclosure";

/** Quiet column heading for the filter strip — muted, not the shared selects' form label. */
const FilterLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
    {children}
  </span>
);

interface SelectQuestionComponentProps {
  triggerButton?: React.ReactElement;
  maxSelections?: number;
  preSelectedQuestionIds?: number[];
  title?: string;
  excludeQuestionIds?: number[];
  /**
   * Controlled open state. When provided, the parent owns the dialog's visibility (and,
   * unless a `triggerButton` is passed, the component renders no trigger of its own). This
   * lets the dialog be opened from elsewhere — e.g. an item in a menu that closes itself.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const SelectQuestionComponent: React.FC<SelectQuestionComponentProps> = ({
  maxSelections,
  title = "Choose questions",
  triggerButton,
  open: openProp,
  onOpenChange,
}) => {
  const disclosure = useDisclosure();
  const isControlled = openProp !== undefined;
  const isOpen = isControlled ? openProp : disclosure.isOpen;
  const setOpen = (next: boolean) => {
    if (isControlled) onOpenChange?.(next);
    else if (next) disclosure.open();
    else disclosure.close();
  };
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebounce(searchTerm, 500);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>([]);
  const [selectedDifficultyIds, setSelectedDifficultyIds] = useState<number[]>([]);
  const [selectedLanguageIds, setSelectedLanguageIds] = useState<number[]>([]);
  const [activeTab, setActiveTab] = useState(QuestionType.MultipleChoice);
  /**
   * Whose questions: your own (first — reusing your own is the common case) or the Public ones.
   * Never anyone else's private question, admins included; the server enforces it
   * (docs/quiz/question-bank.md, "Picking"), these tabs only choose which list to ask for.
   */
  const [source, setSource] = useState<"mine" | "public">("mine");

  const {
    tempSelectedQuestionsCount,
    commitTempSelection,
    clearTempSelection,
    setQuestionModalOpen,
  } = useQuiz();

  const [currentPage, setCurrentPage] = useState(1);
  const questionsPerPage = 5;

  const categoriesQuery = useQuestionCategoryData({});
  const difficultiesQuery = useQuestionDifficultyData({});
  const languagesQuery = useQuestionLanguageData({});

  const categories = categoriesQuery.data || [];
  const difficulties = difficultiesQuery.data || [];
  const languages = languagesQuery.data || [];

  const queryParams = {
    pageNumber: currentPage,
    pageSize: questionsPerPage,
    searchTerm: debouncedSearchTerm || undefined,
    categoryIds: selectedCategoryIds.length > 0 ? selectedCategoryIds : undefined,
    difficultyIds: selectedDifficultyIds.length > 0 ? selectedDifficultyIds : undefined,
    languageIds: selectedLanguageIds.length > 0 ? selectedLanguageIds : undefined,
    questionType: activeTab,
  };

  const hasFilters =
    searchTerm.length > 0 ||
    selectedCategoryIds.length > 0 ||
    selectedDifficultyIds.length > 0 ||
    selectedLanguageIds.length > 0;

  const clearAllFilters = () => {
    setSearchTerm("");
    setSelectedCategoryIds([]);
    setSelectedDifficultyIds([]);
    setSelectedLanguageIds([]);
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearchTerm, selectedCategoryIds, selectedDifficultyIds, selectedLanguageIds, activeTab, source]);

  // The context's modal flag is what actually enables selection — CommonSelectQuestionCard
  // disables every checkbox while it's false. It must track the dialog's real visibility, not
  // the act of clicking a trigger: in controlled mode the parent owns `open` and flips it
  // directly (the pool dialog is opened from a Popover menu item, which never calls
  // handleOpen), so tying the flag to handleOpen alone left the dialog open with every
  // question un-selectable.
  const syncedOpen = useRef(isOpen);
  useEffect(() => {
    if (syncedOpen.current === isOpen) return;
    syncedOpen.current = isOpen;
    setQuestionModalOpen(isOpen);
    // setQuestionModalOpen is re-created on every provider render, so depending on it here
    // would re-run this effect forever. `isOpen` is the only real input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Closing goes through the same effect, which is also what clears the temp selection.
  const handleOpen = () => setOpen(true);
  const handleClose = () => setOpen(false);
  const handleAddSelectedQuestions = () => { commitTempSelection(); handleClose(); };
  const handleCancel = () => { clearTempSelection(); handleClose(); };

  return (
    <>
      {triggerButton ? (
        // Preserve any onClick the caller put on the trigger (e.g. closing a parent menu),
        // then open the pool dialog.
        React.cloneElement(triggerButton as React.ReactElement<any>, {
          onClick: (e: React.MouseEvent) => {
            triggerButton.props?.onClick?.(e);
            handleOpen();
          },
        })
      ) : isControlled ? null : (
        <LiftedButton onClick={handleOpen} liftColor="muted" className="h-fit bg-muted text-foreground border border-foreground/20" type="button">
          <Plus className="h-4 w-4" />
          Choose questions
        </LiftedButton>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={handleCancel} />

          <div className="relative bg-background rounded-xl shadow-2xl max-w-3xl w-full mx-4 max-h-[90vh] flex flex-col border dark:border-foreground/20">

            {/* ── Header ── */}
            <div className="flex items-center justify-between px-6 py-4 border-b dark:border-foreground/10 shrink-0">
              <div>
                <h2 className="text-base font-semibold text-foreground">{title}</h2>
                {maxSelections && (
                  <p className="text-xs text-muted-foreground mt-0.5">Maximum {maxSelections} questions</p>
                )}
              </div>
              <div className="flex items-center gap-3">
                {tempSelectedQuestionsCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-2.5 py-1 text-xs font-medium text-primary">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                    {tempSelectedQuestionsCount} selected{maxSelections && ` / ${maxSelections}`}
                  </span>
                )}
                <button
                  onClick={handleCancel}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/10 hover:text-foreground transition-colors"
                  aria-label="Close dialog"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* ── Inline filter toolbar ──
                The three dropdowns use the shared entity selects. The native `<select>`s they
                replaced weren't only inconsistent: they mapped straight over the raw lookup
                arrays and so bypassed `useCanSelectUnspecifiedLookup`, listing the seeded
                "Unspecified" rows as filter options for every user (see lookup-visibility.ts).
                The search box stays local — see the note on it below. */}
            <div className="px-6 py-3 border-b dark:border-foreground/10 bg-muted/30 shrink-0 flex flex-col gap-2">
              {/* Search — a plain input rather than the shared `Input`.
                  The `minimal` variant at its default size is a ~44px underlined field and
                  dwarfs this row. There *is* a compact form of it — `.minimal-input--compact`
                  in global.css, used by `lib/Search-Input.tsx` — but that component pairs the
                  field with an explicit search button because the dashboard panels run
                  server-side queries on submit. Here the term is debounced and filters as you
                  type, so there's nothing to submit. Worth revisiting if the compact modifier
                  is ever exposed without the button. */}
              <div className="relative flex items-center gap-2">
                <div className="relative flex-1">
                  <svg className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                    xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
                  </svg>
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search questions..."
                    className="h-8 w-full rounded-md border border-foreground/20 bg-background pl-8 pr-8 text-xs placeholder:text-muted-foreground focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/20 dark:border-foreground/30"
                  />
                  {searchTerm && (
                    <button type="button" onClick={() => setSearchTerm("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M18 6 6 18"/><path d="m6 6 12 12"/>
                      </svg>
                    </button>
                  )}
                </div>
                {hasFilters && (
                  <button type="button" onClick={clearAllFilters}
                    className="shrink-0 text-xs text-red-500 hover:text-red-600 px-2 py-1 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30 border border-red-100 dark:border-red-900/30 transition-colors">
                    Clear all
                  </button>
                )}
              </div>

              {/* 3-column filter dropdowns. `mode="filter"` is the variant built for exactly
                  this: undefined means "all", so there's no sentinel value to translate.

                  Labels are rendered here rather than through each select's `label` prop.
                  The shared components hardcode `text-sm font-medium text-foreground`, which
                  reads as a form field; in a dense filter strip these are quiet column
                  headings. Keeping the override local avoids adding a `labelClassName`
                  escape hatch to three shared components for one caller's taste. */}
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-0.5">
                  <FilterLabel>Category</FilterLabel>
                  <CategorySelect
                    mode="filter"
                    categories={categories}
                    value={selectedCategoryIds[0]}
                    onChange={(id) => setSelectedCategoryIds(id ? [id] : [])}
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <FilterLabel>Difficulty</FilterLabel>
                  <DifficultySelect
                    mode="filter"
                    difficulties={difficulties}
                    value={selectedDifficultyIds[0]}
                    onChange={(id) => setSelectedDifficultyIds(id ? [id] : [])}
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <FilterLabel>Language</FilterLabel>
                  <LanguageSelect
                    mode="filter"
                    languages={languages}
                    value={selectedLanguageIds[0]}
                    onChange={(id) => setSelectedLanguageIds(id ? [id] : [])}
                  />
                </div>
              </div>
            </div>

            {/* ── Scrollable content ── */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <Tabs
                value={source}
                onValueChange={(value) => setSource(value as "mine" | "public")}
                className="w-full"
              >
                <TabsList className="grid grid-cols-2 mb-3">
                  <TabsTrigger value="mine">Your questions</TabsTrigger>
                  <TabsTrigger value="public">Public questions</TabsTrigger>
                </TabsList>
              </Tabs>
              {/* The muted tabs: whose questions is the choice, what type narrows it. Two blue bars, one
                  over the other, read as two of the same control. */}
              <Tabs
                variant="muted"
                value={activeTab}
                onValueChange={(value) => setActiveTab(value as QuestionType)}
                className="w-full"
              >
                <TabsList className="grid h-auto grid-cols-2 mb-4 sm:h-10 sm:grid-cols-4" aria-label="Question type">
                  <TabsTrigger value={QuestionType.MultipleChoice}>Multiple Choice</TabsTrigger>
                  <TabsTrigger value={QuestionType.TrueFalse}>True/False</TabsTrigger>
                  <TabsTrigger value={QuestionType.TypeTheAnswer}>Type Answer</TabsTrigger>
                  {/* For everyone, unlike making one: a Public clip can be in anybody's quiz. */}
                  <TabsTrigger value={QuestionType.WhatHappensNext}>Video Question</TabsTrigger>
                </TabsList>

                <TabsContent value={QuestionType.MultipleChoice}>
                  <QuestionTabContent questionType={QuestionType.MultipleChoice} queryParams={queryParams} onPageChange={(p) => setCurrentPage(p)} page="user" scope={source} isModalOpen={isOpen} />
                </TabsContent>
                <TabsContent value={QuestionType.TrueFalse}>
                  <QuestionTabContent questionType={QuestionType.TrueFalse} queryParams={queryParams} onPageChange={(p) => setCurrentPage(p)} page="user" scope={source} isModalOpen={isOpen} />
                </TabsContent>
                <TabsContent value={QuestionType.TypeTheAnswer}>
                  <QuestionTabContent questionType={QuestionType.TypeTheAnswer} queryParams={queryParams} onPageChange={(p) => setCurrentPage(p)} page="user" scope={source} isModalOpen={isOpen} />
                </TabsContent>
                <TabsContent value={QuestionType.WhatHappensNext}>
                  <QuestionTabContent questionType={QuestionType.WhatHappensNext} queryParams={queryParams} onPageChange={(p) => setCurrentPage(p)} page="user" scope={source} isModalOpen={isOpen} />
                </TabsContent>
              </Tabs>
            </div>

            {/* ── Footer ── */}
            <div className="flex items-center justify-between px-6 py-4 border-t dark:border-foreground/10 bg-muted/20 shrink-0">
              <span className="text-sm text-muted-foreground">
                {tempSelectedQuestionsCount > 0 ? (
                  <span className="font-medium text-foreground">
                    {tempSelectedQuestionsCount} question{tempSelectedQuestionsCount !== 1 ? "s" : ""} selected
                  </span>
                ) : "No questions selected yet"}
                {maxSelections && ` (max: ${maxSelections})`}
              </span>
              <div className="flex gap-3">
                <Button onClick={handleCancel} variant="outline">Cancel</Button>
                <Button
                  onClick={handleAddSelectedQuestions}
                  type="button"
                  disabled={tempSelectedQuestionsCount === 0}
                  className={cn(
                    "transition-all duration-200",
                    tempSelectedQuestionsCount > 0
                      ? "bg-primary hover:bg-primary/90 text-primary-foreground"
                      : "opacity-50 cursor-not-allowed"
                  )}
                >
                  Add {tempSelectedQuestionsCount > 0 ? `${tempSelectedQuestionsCount} ` : ""}Question{tempSelectedQuestionsCount !== 1 ? "s" : ""}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default SelectQuestionComponent;
