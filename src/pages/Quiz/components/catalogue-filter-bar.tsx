import { useState, type ReactNode } from "react";
import { Check, ChevronDown, Search, SlidersHorizontal, X, ArrowRight } from "lucide-react";
import type { QuestionCategory, QuestionDifficulty, QuestionLanguage } from "@/types/question-types";
import { LiftedButton } from "@/common/LiftedButton";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/utils/cn";
import { categoryIcon } from "./category-icon";
import { CatalogueScopeSwitch, type CatalogueChoice } from "./catalogue-scope-switch";
import { QuizSortSelect, type SortOption } from "./quiz-header";
import type { QuizFacetKey, QuizFilterSelections } from "./quiz-filters";

/** The catalogue's format filter. "all" sends no rule; the others filter server-side (QuizFilterFields: format). */
export type FormatFilter = "all" | "Classic" | "Associations";
const FORMAT_OPTIONS: { value: FormatFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "Classic", label: "Quizzes" },
  { value: "Associations", label: "Boards" },
];

interface CatalogueFilterBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;

  /** Already stripped of the seeded "Unspecified" rows where the viewer may not pick them. */
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  languages: QuestionLanguage[];
  selections: QuizFilterSelections;
  onToggle: (facet: QuizFacetKey, id: number) => void;
  /** "All" on the category row: every category off, the other facets untouched. */
  onClearCategories: () => void;

  catalogue: CatalogueChoice;
  onCatalogueChange: (next: CatalogueChoice) => void;

  /** Offered only to someone who can see boards (format-access.ts). */
  boardsAvailable: boolean;
  formatFilter: FormatFilter;
  onFormatChange: (next: FormatFilter) => void;

  sortBy: SortOption;
  onSortChange: (next: SortOption) => void;

  /** The live result count, or null while the next results are on their way. */
  resultCount: number | null;
  /** Filters the visitor chose (search included) — the starting English doesn't count. */
  activeFilterCount: number;
  onClearFilters: () => void;
}

/**
 * The catalogue's one filter bar (docs/quiz/filtering.md, "The catalogue's filter bar"), in place
 * of the sidebar it replaced on 2026-11-23 — at the catalogue's size a sidebar was more control
 * than content, and it took a quarter of the width from the cards.
 *
 * Three rows, pinned to the top of the scroll container as one block:
 *  1. Search, Picked / Community, the format (when boards are available), sort — and below `lg`,
 *     the *Filters* button that opens the rest in a bottom sheet.
 *  2. The categories as chips (icon + name), scrolling sideways. Multi-select; "All" clears them.
 *  3. Difficulty and language as menus (from `lg`), then the live count and *Clear*.
 *
 * Colour follows the page's rule: everything neutral, the primary tint only on what is selected
 * (a chosen chip, a menu with choices in it). A chip says it is chosen with a check and
 * `aria-pressed` too, never by colour alone.
 */
export function CatalogueFilterBar(props: CatalogueFilterBarProps) {
  const {
    searchQuery,
    onSearchChange,
    categories,
    difficulties,
    languages,
    selections,
    onToggle,
    onClearCategories,
    catalogue,
    onCatalogueChange,
    boardsAvailable,
    formatFilter,
    onFormatChange,
    sortBy,
    onSortChange,
    resultCount,
    activeFilterCount,
    onClearFilters,
  } = props;

  const sheetCount = selections.difficultyIds.length + selections.languageIds.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <SearchField value={searchQuery} onChange={onSearchChange} />
        <CatalogueScopeSwitch value={catalogue} onValueChange={onCatalogueChange} />
        {boardsAvailable && (
          <SegmentedControl
            aria-label="Format"
            value={formatFilter}
            onValueChange={onFormatChange}
            options={FORMAT_OPTIONS}
            className="hidden lg:inline-flex"
          />
        )}
        <div className="ml-auto flex items-center gap-2">
          <QuizSortSelect value={sortBy} onValueChange={onSortChange} className="hidden w-[170px] sm:flex" />
          <FiltersSheet {...props} count={sheetCount} />
        </div>
      </div>

      <CategoryChips
        categories={categories}
        selected={selections.categoryIds}
        onToggle={(id) => onToggle("categoryIds", id)}
        onClear={onClearCategories}
      />

      <div className="flex items-center gap-2">
        <div className="hidden items-center gap-2 lg:flex">
          <FacetMenu
            label="Difficulty"
            options={difficulties.map((d) => ({ id: d.id, label: d.level }))}
            selected={selections.difficultyIds}
            onToggle={(id) => onToggle("difficultyIds", id)}
          />
          <FacetMenu
            label="Language"
            options={languages.map((l) => ({ id: l.id, label: l.language }))}
            selected={selections.languageIds}
            onToggle={(id) => onToggle("languageIds", id)}
          />
        </div>
        <ResultCount count={resultCount} />
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}

function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative w-full sm:w-auto sm:min-w-[16rem] sm:flex-1 lg:max-w-md">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        type="text"
        role="searchbox"
        aria-label="Search quizzes"
        placeholder="Search quizzes…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-9 text-sm text-foreground placeholder:text-muted-foreground transition-colors hover:border-foreground/25 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/30 dark:border-foreground/15"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * The category row. Chips scroll sideways rather than wrap, so the bar keeps one height
 * however many categories there are; the fade on the right says there is more.
 */
function CategoryChips({
  categories,
  selected,
  onToggle,
  onClear,
}: {
  categories: QuestionCategory[];
  selected: number[];
  onToggle: (id: number) => void;
  onClear: () => void;
}) {
  return (
    <div className="relative -mx-4 sm:-mx-6 md:-mx-8 lg:mx-0">
      <div
        role="group"
        aria-label="Categories"
        className="flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:px-6 md:px-8 lg:px-0 [&::-webkit-scrollbar]:hidden"
      >
        <Chip pressed={selected.length === 0} onClick={onClear}>
          All
        </Chip>
        {categories.map((category) => {
          const Icon = categoryIcon(category.name);
          return (
            <Chip
              key={category.id}
              pressed={selected.includes(category.id)}
              onClick={() => onToggle(category.id)}
              icon={<Icon className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {category.name}
            </Chip>
          );
        })}
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent lg:w-8"
      />
    </div>
  );
}

function Chip({
  pressed,
  onClick,
  icon,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        pressed
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border bg-background text-foreground hover:border-foreground/25 hover:bg-muted/60 dark:border-foreground/15"
      )}
    >
      {pressed && icon ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
}

type FacetMenuOption = { id: number; label: string };

/** A facet as a menu of checkboxes. It stays open while choices are toggled (multi-select). */
function FacetMenu({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: FacetMenuOption[];
  selected: number[];
  onToggle: (id: number) => void;
}) {
  const count = selected.length;
  const summary =
    count === 0 ? null : count === 1 ? options.find((o) => o.id === selected[0])?.label : `${count}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            count > 0
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-background text-foreground hover:border-foreground/25 dark:border-foreground/15"
          )}
        >
          {label}
          {summary && <span className="font-semibold">: {summary}</span>}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[10rem]">
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.id}
            checked={selected.includes(option.id)}
            onCheckedChange={() => onToggle(option.id)}
            onSelect={(e) => e.preventDefault()}
          >
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ResultCount({ count }: { count: number | null }) {
  return (
    <span role="status" aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
      {count === null ? "Searching…" : `${count.toLocaleString()} ${count === 1 ? "quiz" : "quizzes"}`}
    </span>
  );
}

/**
 * Below `lg`: difficulty, language, format and sort in a bottom sheet (Baymard's mobile pattern),
 * applied live, closed by a button that carries the live count.
 */
function FiltersSheet({
  difficulties,
  languages,
  selections,
  onToggle,
  boardsAvailable,
  formatFilter,
  onFormatChange,
  sortBy,
  onSortChange,
  resultCount,
  count,
}: CatalogueFilterBarProps & { count: number }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors lg:hidden",
            count > 0
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-background text-foreground hover:border-foreground/25 dark:border-foreground/15"
          )}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Filters
          {count > 0 && <span className="font-semibold tabular-nums">{count}</span>}
        </button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="max-h-[85dvh] overflow-y-auto rounded-t-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6 font-app"
      >
        <SheetHeader className="mb-4 text-left">
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>

        <div className="space-y-6">
          <SheetSection title="Difficulty">
            {difficulties.map((d) => (
              <Chip
                key={d.id}
                pressed={selections.difficultyIds.includes(d.id)}
                onClick={() => onToggle("difficultyIds", d.id)}
              >
                {d.level}
              </Chip>
            ))}
          </SheetSection>

          <SheetSection title="Language">
            {languages.map((l) => (
              <Chip
                key={l.id}
                pressed={selections.languageIds.includes(l.id)}
                onClick={() => onToggle("languageIds", l.id)}
              >
                {l.language}
              </Chip>
            ))}
          </SheetSection>

          {boardsAvailable && (
            <SheetSection title="Format">
              <SegmentedControl
                aria-label="Format"
                value={formatFilter}
                onValueChange={onFormatChange}
                options={FORMAT_OPTIONS}
              />
            </SheetSection>
          )}

          <SheetSection title="Sort by">
            <QuizSortSelect value={sortBy} onValueChange={onSortChange} />
          </SheetSection>
        </div>

        <LiftedButton outerClassName="mt-6 w-full" className="flex w-full items-center justify-center gap-2" onClick={() => setOpen(false)}>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          {resultCount === null
            ? "Show quizzes"
            : `Show ${resultCount.toLocaleString()} ${resultCount === 1 ? "quiz" : "quizzes"}`}
        </LiftedButton>
      </SheetContent>
    </Sheet>
  );
}

function SheetSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}
