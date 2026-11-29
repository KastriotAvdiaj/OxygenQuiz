import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, Search, SlidersHorizontal, X } from "lucide-react";
import type { QuestionCategory, QuestionDifficulty, QuestionLanguage } from "@/types/question-types";
import { LiftedButton } from "@/common/LiftedButton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/utils/cn";
import { categoryIcon } from "./category-icon";
import { HorizontalScroller } from "./horizontal-scroller";
import { parseQuizPalette } from "./quiz-palette";
import { QuizSortSelect, type SortOption } from "./quiz-header";
import type { QuizFacetKey, QuizFilterSelections } from "./quiz-filters";

/**
 * Category chips take their category's colour on hover (2026-11-26) — a trial: the page is
 * otherwise neutral, and this is the one place a palette shows. Set to `false` to drop it; nothing
 * else depends on it.
 */
export const CATEGORY_HOVER_COLOURS = true;

/** The catalogue's format filter. "all" sends no rule; the others filter server-side (QuizFilterFields: format). */
export type FormatFilter = "all" | "Classic" | "Associations";
const FORMAT_OPTIONS: { value: FormatFilter; label: string }[] = [
  { value: "all", label: "Any format" },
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
  /** Replace a facet's selection — Difficulty and Language are single-choice here. */
  onSetFacet: (facet: QuizFacetKey, ids: number[]) => void;
  /** "All" on the category row: every category off, the other facets untouched. */
  onClearCategories: () => void;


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
 * The catalogue's one filter bar (docs/quiz/quiz-discovery.md, "The page"), in place of the
 * sidebar it replaced on 2026-11-23 — at the catalogue's size a sidebar was more control than
 * content, and it took a quarter of the width from the cards.
 *
 * Three rows, pinned to the top of the scroll container as one block:
 *  1. The search — large, on `bg-muted`, the first thing to reach for — and sort; below `lg`, the
 *     *Filters* button that opens the rest in a bottom sheet.
 *  2. The categories: a search button that opens into a field, then the chips (icon + name) in a
 *     sideways scroller. Multi-select; "All" clears them.
 *  3. Difficulty, Language and — for whoever can see boards — the format (from `lg`) as the app's
 *     `Select`, single-choice, then the live count and *Clear filters*.
 *
 * Picked / Community is not here: it chooses which catalogue you are in, a level above any filter,
 * so it is the page's tabs, beside its title (Quiz-Selection.tsx, catalogue-scope-switch.tsx).
 *
 * Colour: everything neutral; the primary tint only on what is selected (a chosen chip, a select
 * with a value). A chip says it is chosen with a check and `aria-pressed` too, never by colour
 * alone. On hover a category chip shows its category's colour (`CATEGORY_HOVER_COLOURS`, a trial).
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
    onSetFacet,
    onClearCategories,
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
        <div className="ml-auto flex items-center gap-2">
          <QuizSortSelect value={sortBy} onValueChange={onSortChange} className="hidden w-[170px] sm:flex" />
          <FiltersSheet {...props} count={sheetCount} />
        </div>
      </div>

      <CategoryRow
        categories={categories}
        selected={selections.categoryIds}
        onToggle={(id) => onToggle("categoryIds", id)}
        onClear={onClearCategories}
      />

      <div className="flex items-center gap-2">
        <div className="hidden items-center gap-2 lg:flex">
          <FacetSelect
            label="Difficulty"
            anyLabel="Any difficulty"
            options={difficulties.map((d) => ({ id: d.id, label: d.level }))}
            selected={selections.difficultyIds}
            onChange={(ids) => onSetFacet("difficultyIds", ids)}
          />
          <FacetSelect
            label="Language"
            anyLabel="Any language"
            options={languages.map((l) => ({ id: l.id, label: l.language }))}
            selected={selections.languageIds}
            onChange={(ids) => onSetFacet("languageIds", ids)}
          />
          {boardsAvailable && <FormatSelect value={formatFilter} onChange={onFormatChange} />}
        </div>
        <ResultCount count={resultCount} />
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
    <div className="relative w-full sm:w-auto sm:min-w-[18rem] sm:flex-1 lg:max-w-xl">
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        type="text"
        role="searchbox"
        aria-label="Search quizzes"
        placeholder="Search quizzes…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        // Large and on bg-muted (2026-11-29): the search is the main way into the catalogue, and a
        // hairline field the height of the chips read as one more filter. It goes to the page's
        // background on focus, with the primary ring, so where you are typing is plain.
        className="h-11 w-full rounded-xl border border-transparent bg-muted pl-11 pr-10 text-base text-foreground placeholder:text-muted-foreground transition-colors hover:border-foreground/15 focus:border-primary/50 focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Lower-cased, accents dropped — "gjeografi" finds "Gjeografí", "e" finds "ë". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/**
 * The category row: the category search on the left, outside the scroller, so it never moves and
 * opening it narrows the row rather than shifting the chips; then the chips. Only what is
 * scrolled out of view is faded, and arrows appear on hover (horizontal-scroller.tsx).
 *
 * The search filters the chips, not the quizzes. A chosen category stays chosen while hidden by
 * the search — the count below still says what is filtered.
 */
function CategoryRow({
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
  const [query, setQuery] = useState("");
  const needle = fold(query.trim());
  const shown = needle ? categories.filter((c) => fold(c.name).includes(needle)) : categories;

  return (
    <div className="-mx-4 flex items-center gap-2 pl-4 sm:-mx-6 sm:pl-6 md:-mx-8 md:pl-8 lg:mx-0 lg:pl-0">
      <CategorySearch query={query} onQueryChange={setQuery} />
      <HorizontalScroller
        label="categories"
        className="flex-1"
        viewportClassName="gap-2 py-0.5 pr-4 sm:pr-6 md:pr-8 lg:pr-0"
      >
        <div role="group" aria-label="Categories" className="flex gap-2">
          {!needle && (
            <Chip pressed={selected.length === 0} onClick={onClear}>
              All
            </Chip>
          )}
          {shown.map((category) => (
            <CategoryChip
              key={category.id}
              category={category}
              pressed={selected.includes(category.id)}
              onClick={() => onToggle(category.id)}
            />
          ))}
          {needle && shown.length === 0 && (
            <span className="flex h-8 items-center whitespace-nowrap px-1 text-sm text-muted-foreground">
              No categories match “{query.trim()}”
            </span>
          )}
        </div>
      </HorizontalScroller>
    </div>
  );
}

/**
 * A round search button that opens into a field (2026-11-26). The width animates from the
 * button's 2rem to the field's, so the field grows out of the button rather than replacing it.
 * Escape, or leaving it empty, closes it; the X clears and closes.
 */
function CategorySearch({ query, onQueryChange }: { query: string; onQueryChange: (q: string) => void }) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const wide = useMediaQuery("(min-width: 640px)");

  const close = () => {
    onQueryChange("");
    setOpen(false);
  };

  return (
    <motion.div
      initial={false}
      animate={{ width: open ? (wide ? "13rem" : "10rem") : "2rem" }}
      transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
      className={cn(
        "relative flex h-8 shrink-0 items-center overflow-hidden rounded-full border bg-background",
        open
          ? "border-primary/50 ring-2 ring-primary/20"
          : "border-border hover:border-foreground/25 dark:border-foreground/15"
      )}
    >
      {open ? (
        <>
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          <input
            ref={input}
            autoFocus
            type="text"
            role="searchbox"
            aria-label="Search categories"
            placeholder="Categories…"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
            }}
            onBlur={() => {
              if (!query.trim()) close();
            }}
            className="h-full w-full bg-transparent pl-7 pr-7 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <button
            type="button"
            aria-label="Close category search"
            // mousedown, not click: the input's blur would close the field first and the press
            // would land on nothing.
            onMouseDown={(e) => {
              e.preventDefault();
              close();
            }}
            onClick={close}
            className="absolute right-1 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </>
      ) : (
        <TooltipProvider>
          <Tooltip delayDuration={200}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Search categories"
                onClick={() => setOpen(true)}
                className="inline-flex h-full w-full cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Search categories</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </motion.div>
  );
}

function CategoryChip({
  category,
  pressed,
  onClick,
}: {
  category: QuestionCategory;
  pressed: boolean;
  onClick: () => void;
}) {
  const Icon = categoryIcon(category.name);
  const hue = CATEGORY_HOVER_COLOURS ? parseQuizPalette(category.colorPaletteJson)[0] : undefined;
  return (
    <Chip pressed={pressed} onClick={onClick} hue={hue} icon={<Icon className="h-3.5 w-3.5" aria-hidden="true" />}>
      {category.name}
    </Chip>
  );
}

function Chip({
  pressed,
  onClick,
  icon,
  hue,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  icon?: ReactNode;
  /** A category's colour, shown on hover while the chip isn't chosen. */
  hue?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      style={hue ? ({ "--cat": hue } as CSSProperties) : undefined}
      className={cn(
        "group/chip inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-medium transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        pressed
          ? "border-primary/40 bg-primary/10 text-primary"
          : hue
            ? "border-border bg-background text-foreground hover:border-[color-mix(in_srgb,var(--cat)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--cat)_12%,transparent)] dark:border-foreground/15"
            : "border-border bg-background text-foreground hover:border-foreground/25 hover:bg-muted/60 dark:border-foreground/15"
      )}
    >
      {pressed && icon ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : icon ? (
        <span
          className={cn(
            "inline-flex transition-colors duration-150",
            hue && "group-hover/chip:text-[var(--cat)]"
          )}
        >
          {icon}
        </span>
      ) : null}
      {children}
    </button>
  );
}

type FacetOption = { id: number; label: string };

/** "No choice" in a facet select: Radix's Select can't hold an empty string as a value. */
const ANY = "any";

/**
 * A facet as the app's `Select` (minimal, as the sort beside it), one choice or any
 * (2026-11-26 — it was a checkbox menu). A facet that arrives with several ids (a remembered
 * language choice from before) shows "N languages" until one is picked.
 */
function FacetSelect({
  label,
  anyLabel,
  options,
  selected,
  onChange,
}: {
  label: string;
  anyLabel: string;
  options: FacetOption[];
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  const value = selected.length === 1 ? String(selected[0]) : selected.length === 0 ? ANY : "many";
  return (
    <Select value={value} onValueChange={(v) => onChange(v === ANY ? [] : [Number(v)])}>
      <SelectTrigger
        variant="minimal"
        aria-label={label}
        className={cn(
          "w-auto min-w-[9.5rem] gap-2",
          selected.length > 0 && "border-primary/40 bg-primary/10 text-primary"
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent variant="minimal">
        <SelectItem variant="minimal" value={ANY}>
          {anyLabel}
        </SelectItem>
        {selected.length > 1 && (
          <SelectItem variant="minimal" value="many" disabled>
            {`${selected.length} ${label.toLowerCase() === "language" ? "languages" : "chosen"}`}
          </SelectItem>
        )}
        {options.map((option) => (
          <SelectItem variant="minimal" key={option.id} value={String(option.id)}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The format, as the same `Select` as the facets beside it (2026-11-29 — it was a segmented control). */
function FormatSelect({ value, onChange }: { value: FormatFilter; onChange: (next: FormatFilter) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as FormatFilter)}>
      <SelectTrigger
        variant="minimal"
        aria-label="Format"
        className={cn("w-auto min-w-[9.5rem] gap-2", value !== "all" && "border-primary/40 bg-primary/10 text-primary")}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent variant="minimal">
        {FORMAT_OPTIONS.map((option) => (
          <SelectItem variant="minimal" key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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
 * applied live, closed by a button that carries the live count. Difficulty and language are one
 * choice each, as in the bar's selects: tapping the chosen chip again goes back to any.
 */
function FiltersSheet({
  difficulties,
  languages,
  selections,
  onSetFacet,
  boardsAvailable,
  formatFilter,
  onFormatChange,
  sortBy,
  onSortChange,
  resultCount,
  count,
}: CatalogueFilterBarProps & { count: number }) {
  const [open, setOpen] = useState(false);
  const pick = (facet: QuizFacetKey, current: number[], id: number) =>
    onSetFacet(facet, current.length === 1 && current[0] === id ? [] : [id]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors lg:hidden",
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
                pressed={selections.difficultyIds.length === 1 && selections.difficultyIds[0] === d.id}
                onClick={() => pick("difficultyIds", selections.difficultyIds, d.id)}
              >
                {d.level}
              </Chip>
            ))}
          </SheetSection>

          <SheetSection title="Language">
            {languages.map((l) => (
              <Chip
                key={l.id}
                pressed={selections.languageIds.length === 1 && selections.languageIds[0] === l.id}
                onClick={() => pick("languageIds", selections.languageIds, l.id)}
              >
                {l.language}
              </Chip>
            ))}
          </SheetSection>

          {boardsAvailable && (
            <SheetSection title="Format">
              <FormatSelect value={formatFilter} onChange={onFormatChange} />
            </SheetSection>
          )}

          <SheetSection title="Sort by">
            <QuizSortSelect value={sortBy} onValueChange={onSortChange} />
          </SheetSection>
        </div>

        <LiftedButton
          outerClassName="mt-6 w-full"
          className="flex w-full items-center justify-center gap-2"
          onClick={() => setOpen(false)}
        >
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
