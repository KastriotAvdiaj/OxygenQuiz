import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ArrowUpDown, Check, ChevronDown, LayoutGrid, Search, SlidersHorizontal, X } from "lucide-react";
import type { QuestionCategory, QuestionDifficulty, QuestionLanguage } from "@/types/question-types";
import { LiftedButton } from "@/common/LiftedButton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { difficultyChipTone, type DifficultyChipTone } from "@/pages/Dashboard/Pages/Quiz/components/difficulty-theme";
import { cn } from "@/utils/cn";
import { categoryIcon } from "./category-icon";
import { HorizontalScroller } from "./horizontal-scroller";
import { parseQuizPalette } from "./quiz-palette";
import { QuizSortSelect, type SortOption } from "./quiz-header";
import type { QuizFacetKey, QuizFilterSelections } from "./quiz-filters";

/**
 * The catalogue's controls (docs/quiz/quiz-discovery.md, "The page"), in three places since
 * 2026-12-22, because they do three jobs. They had been one pinned block of three rows, with two
 * search boxes and five menus of equal weight, which read as crowded and kept ~150px of the screen:
 *
 *  1. `CatalogueFilterBar` — the search and *Filters*. The only row that stays while scrolling.
 *  2. `CategoryChips` — the categories, as the way to browse. Scrolls away; the bar then grows a
 *     *Categories* button (`showCategoryMenu`), so changing category never needs a trip back up.
 *  3. `CatalogueResultsBar` — over the grid: how many, what is filtering them, and the sort.
 *
 * Colour: everything neutral but the difficulties, which wear their heat ramp (2026-12-23); the
 * primary tint only on what is selected. A chip says it is chosen
 * with a check and `aria-pressed` too, never by colour alone. On hover a category chip shows its
 * category's colour (`CATEGORY_HOVER_COLOURS`, a trial).
 */

/**
 * Category chips take their category's colour on hover (2026-11-26) — a trial: the page is
 * otherwise neutral, and this is the one place a palette shows. Set to `false` to drop it; nothing
 * else depends on it.
 */
export const CATEGORY_HOVER_COLOURS = true;

/** The catalogue's format filter. "all" sends no rule; the others filter server-side (QuizFilterFields: format). */
export type FormatFilter = "all" | "Classic" | "Associations";
export const FORMAT_OPTIONS: { value: Exclude<FormatFilter, "all">; label: string }[] = [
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
  /** "All" among the categories: every category off, the other facets untouched. */
  onClearCategories: () => void;
  /** The chips have scrolled out of view, so the bar offers the categories itself. */
  showCategoryMenu: boolean;

  /** Offered only to someone who can see boards (format-access.ts). */
  boardsAvailable: boolean;
  formatFilter: FormatFilter;
  onFormatChange: (next: FormatFilter) => void;

  sortBy: SortOption;
  onSortChange: (next: SortOption) => void;

  /** The live result count, or null while the next results are on their way. */
  resultCount: number | null;
  /** Choices made inside *Filters* — the starting English isn't one. */
  panelFilterCount: number;
}

export function CatalogueFilterBar(props: CatalogueFilterBarProps) {
  const { searchQuery, onSearchChange, categories, selections, onToggle, onClearCategories, showCategoryMenu } = props;
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  // An open menu stays, even when a choice shortens the page and brings the chips back into view.
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex items-center">
      <SearchField
        value={searchQuery}
        onChange={onSearchChange}
        categories={categories.filter((c) => !selections.categoryIds.includes(c.id))}
        onPickCategory={(id) => {
          // The text was the category's name, not a search: leaving it would find nothing in it.
          onSearchChange("");
          onToggle("categoryIds", id);
        }}
      />
      {/* Beside the search, not across the page from it. The categories join on the outside, so
          Filters never moves. */}
      <div className="flex items-center pl-2 sm:pl-3">
        <Filters {...props} />
        <AnimatePresence initial={false}>
          {(showCategoryMenu || menuOpen) && categories.length > 0 && (
            <motion.div
              key="categories"
              initial={{ width: reduceMotion ? "auto" : 0, opacity: 0 }}
              animate={{ width: "auto", opacity: 1 }}
              exit={{ width: reduceMotion ? "auto" : 0, opacity: 0 }}
              transition={{ duration: reduceMotion ? 0.15 : 0.22, ease: "easeOut" }}
              // Clips only sideways while it grows; the margin keeps the button's focus ring whole.
              className="-my-1 -mr-1 overflow-hidden py-1 pl-2 pr-1"
            >
              <CategoryMenu
                open={menuOpen}
                onOpenChange={setMenuOpen}
                categories={categories}
                selected={selections.categoryIds}
                onToggle={(id) => onToggle("categoryIds", id)}
                onClear={onClearCategories}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** A button in the bar, beside the search and as tall as it. Tinted while it has something chosen. */
const barButton = (active: boolean) =>
  cn(
    "inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition-colors sm:px-4",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
    active
      ? "border-primary/40 bg-primary/10 text-primary"
      : "border-foreground/15 bg-background text-foreground hover:border-foreground/25"
  );

/** Lower-cased, accents dropped — "gjeografi" finds "Gjeografí", "e" finds "ë". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

const MAX_SUGGESTIONS = 5;

/**
 * The page's one search. The text finds quizzes by title and description, live, in the grid; the
 * categories whose names match are offered under the field, because the API doesn't search those and
 * someone typing "geography" wants the category. Until 2026-12-22 the categories had a second search
 * box of their own, a row down, that looked the same and found something else.
 *
 * A combobox: arrows move through the suggestions, Enter takes one, Escape closes them. Nothing is
 * highlighted until an arrow is pressed, so Enter on plain text never picks a category by surprise.
 */
function SearchField({
  value,
  onChange,
  categories,
  onPickCategory,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The ones that can still be chosen. */
  categories: QuestionCategory[];
  onPickCategory: (id: number) => void;
}) {
  const listId = useId();
  const roomy = useMediaQuery("(min-width: 640px)");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const needle = fold(value.trim());
  const matches =
    needle.length < 2 ? [] : categories.filter((c) => fold(c.name).includes(needle)).slice(0, MAX_SUGGESTIONS);
  const showing = open && matches.length > 0;

  const pick = (id: number) => {
    setOpen(false);
    setActive(-1);
    onPickCategory(id);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!showing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      // -1 is the field itself, so the arrows go round through it.
      setActive((i) => ((i + 1 + step + matches.length + 1) % (matches.length + 1)) - 1);
    } else if (e.key === "Enter" && matches[active]) {
      e.preventDefault();
      pick(matches[active].id);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="relative min-w-0 flex-1 sm:max-w-xl" onBlur={() => setOpen(false)}>
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        type="text"
        role="combobox"
        aria-label="Search quizzes and categories"
        aria-autocomplete="list"
        aria-expanded={showing}
        aria-controls={showing ? listId : undefined}
        aria-activedescendant={showing && matches[active] ? `${listId}-${active}` : undefined}
        placeholder={roomy ? "Search quizzes or categories…" : "Search quizzes…"}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        // Large (2026-11-29): the search is the main way into the catalogue, and a field the height
        // of the chips read as one more filter.
        className="h-11 w-full rounded-xl border border-foreground/15 bg-background pl-11 pr-10 text-base text-foreground placeholder:text-muted-foreground transition-colors hover:border-foreground/25 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      <AnimatePresence>
        {showing && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-x-0 top-full z-30 mt-1.5 rounded-xl border border-foreground/15 bg-popover p-1.5 shadow-lg"
          >
            <p id={`${listId}-label`} className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">
              Categories
            </p>
            <ul id={listId} role="listbox" aria-labelledby={`${listId}-label`}>
              {matches.map((category, i) => {
                const Icon = categoryIcon(category.name, category.icon);
                return (
                  <li
                    key={category.id}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    // Keeps the focus in the field, whose blur would close the list before the click.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(category.id)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors hover:bg-muted",
                      i === active && "bg-muted"
                    )}
                  >
                    <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    {category.name}
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface CategoriesProps {
  categories: QuestionCategory[];
  selected: number[];
  onToggle: (id: number) => void;
  onClear: () => void;
}

/** "All", then a chip per category. Several can be chosen. */
const CategoryOptions = ({ categories, selected, onToggle, onClear }: CategoriesProps) => (
  <>
    <Chip pressed={selected.length === 0} onClick={onClear}>
      All
    </Chip>
    {categories.map((category) => (
      <CategoryChip
        key={category.id}
        category={category}
        pressed={selected.includes(category.id)}
        onClick={() => onToggle(category.id)}
      />
    ))}
  </>
);

/**
 * The category row, under the pinned bar: the way to browse. `onOutOfView` says when it has scrolled
 * behind the bar, which is when the bar offers the same choices as a menu.
 */
export function CategoryChips({
  onOutOfView,
  ...options
}: CategoriesProps & { onOutOfView: (hidden: boolean) => void }) {
  const row = useRef<HTMLDivElement>(null);

  // The scroll position is the outside system. The margin is the pinned bar's height: a chip row
  // behind the bar is as gone as one above the screen.
  useEffect(() => {
    const el = row.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => onOutOfView(!entry.isIntersecting), {
      rootMargin: "-68px 0px 0px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onOutOfView]);

  return (
    <div ref={row} className="-mx-4 sm:-mx-6 md:-mx-8 lg:mx-0">
      <HorizontalScroller
        label="categories"
        arrows="beside"
        arrowsClassName="pr-4 sm:pr-6 md:pr-8 lg:pr-0"
        viewportClassName="gap-2 px-4 py-0.5 sm:px-6 md:px-8 lg:px-0.5"
      >
        <div role="group" aria-label="Categories" className="flex gap-2">
          <CategoryOptions {...options} />
        </div>
      </HorizontalScroller>
    </div>
  );
}

/** The same categories, wrapped in a popover — the pinned bar's way to them. */
function CategoryMenu({
  open,
  onOpenChange,
  ...options
}: CategoriesProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { categories, selected } = options;
  const only = selected.length === 1 ? categories.find((c) => c.id === selected[0]) : undefined;
  const label = only?.name ?? (selected.length > 1 ? `${selected.length} categories` : "Categories");
  const Icon = only ? categoryIcon(only.name, only.icon) : LayoutGrid;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={selected.length ? `Categories: ${label}` : label} className={barButton(selected.length > 0)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
          {/* A phone has room for the icon only, beside a search that can still be typed in. */}
          <span className="hidden max-w-[10rem] truncate sm:inline">{label}</span>
          <ChevronDown className="hidden h-4 w-4 opacity-60 sm:block" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} collisionPadding={16} className="w-[min(30rem,calc(100vw-2rem))] rounded-xl border-foreground/15 shadow-lg">
        <div role="group" aria-label="Categories" className="flex max-h-[50dvh] flex-wrap gap-2 overflow-y-auto p-0.5">
          <CategoryOptions {...options} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** One applied filter, as the results bar and the empty state show it. */
export type FilterChip = { key: string; label: string; onClear: () => void };

export function AppliedFilterChip({ chip }: { chip: FilterChip }) {
  return (
    <button
      type="button"
      onClick={chip.onClear}
      aria-label={`Remove filter ${chip.label}`}
      className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/25 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-foreground/15"
    >
      {chip.label}
      <X className="h-3 w-3 opacity-60" aria-hidden="true" />
    </button>
  );
}

/**
 * Over the grid: how many quizzes, each filter that made it so (one press removes it), and the sort.
 * **Every** filter shows, the starting English included: with the menus behind *Filters* this is the
 * only place that says why a quiz isn't here.
 */
export function CatalogueResultsBar({
  resultCount,
  chips,
  onClearAll,
  sortBy,
  onSortChange,
}: {
  resultCount: number | null;
  chips: FilterChip[];
  /** Given only when the visitor has chosen something to clear. */
  onClearAll?: () => void;
  sortBy: SortOption;
  onSortChange: (next: SortOption) => void;
}) {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  return (
    <div className="mb-3 flex min-h-9 items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <span role="status" aria-live="polite" className="mr-1 text-sm tabular-nums text-muted-foreground">
          {resultCount === null
            ? "Searching…"
            : `${resultCount.toLocaleString()} ${resultCount === 1 ? "quiz" : "quizzes"}`}
        </span>
        <AnimatePresence initial={false} mode="popLayout">
          {chips.map((chip) => (
            <motion.span
              key={chip.key}
              layout={!reduceMotion}
              initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.9 }}
              transition={{ duration: 0.18 }}
              className="inline-flex"
            >
              <AppliedFilterChip chip={chip} />
            </motion.span>
          ))}
          {onClearAll && (
            <motion.button
              key="clear"
              layout={!reduceMotion}
              type="button"
              onClick={onClearAll}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="h-7 cursor-pointer whitespace-nowrap rounded-md px-1.5 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Clear all
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      {/* On a phone the sort is in the Filters sheet. */}
      <div className="hidden shrink-0 items-center gap-2 sm:flex">
        <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        <QuizSortSelect value={sortBy} onValueChange={onSortChange} className="w-[150px]" />
      </div>
    </div>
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
  const Icon = categoryIcon(category.name, category.icon);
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
  tone,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  icon?: ReactNode;
  /** A category's colour, shown on hover while the chip isn't chosen. */
  hue?: string;
  /** A difficulty's colours, in place of the neutral and primary ones. */
  tone?: DifficultyChipTone;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      style={hue ? ({ "--cat": hue } as CSSProperties) : undefined}
      className={cn(
        // rounded-lg, the app's corner for anything pressed; a full pill until 2026-12-23.
        "group/chip inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-medium transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        tone
          ? pressed
            ? tone.chosen
            : tone.rest
          : pressed
          ? "border-primary/40 bg-primary/10 text-primary"
          : hue
            ? "border-border bg-background text-foreground hover:border-[color-mix(in_srgb,var(--cat)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--cat)_12%,transparent)] dark:border-foreground/15"
            : "border-border bg-background text-foreground hover:border-foreground/25 hover:bg-muted/60 dark:border-foreground/15"
      )}
    >
      {/* The check fades in over the icon, in the same cell: a difficulty's dot is smaller than
          it, and swapping one for the other would resize the chip and move the ones after it. */}
      {icon && (
        <span className="grid place-items-center [&>*]:[grid-area:1/1]">
          <span
            className={cn(
              "inline-flex transition-[color,opacity] duration-150",
              pressed && "opacity-0",
              hue && "group-hover/chip:text-[var(--cat)]"
            )}
          >
            {icon}
          </span>
          <Check
            className={cn("h-3.5 w-3.5 transition-opacity duration-150", !pressed && "opacity-0")}
            aria-hidden="true"
          />
        </span>
      )}
      {children}
    </button>
  );
}

/**
 * Difficulty, language and format: a popover under its button from `lg`, a bottom sheet below it
 * (Baymard's mobile pattern), where the sort joins them. Applied live either way.
 */
function Filters(props: CatalogueFilterBarProps) {
  const { panelFilterCount: count, sortBy, onSortChange, resultCount } = props;
  const [open, setOpen] = useState(false);
  const wide = useMediaQuery("(min-width: 1024px)");

  const trigger = (
    <button type="button" className={barButton(count > 0)}>
      <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
      Filters
      {count > 0 && <span className="font-semibold tabular-nums">{count}</span>}
    </button>
  );

  if (wide)
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent align="start" sideOffset={8} collisionPadding={16} aria-label="Filters" className="w-96 rounded-xl border-foreground/15 p-5 shadow-lg">
          <FilterChoices {...props} />
        </PopoverContent>
      </Popover>
    );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="bottom"
        className="max-h-[85dvh] overflow-y-auto rounded-t-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6"
      >
        <SheetHeader className="mb-4 text-left">
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>

        <FilterChoices {...props}>
          <FilterSection title="Sort by">
            <QuizSortSelect value={sortBy} onValueChange={onSortChange} />
          </FilterSection>
        </FilterChoices>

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

/** One choice each: pressing the chosen chip again goes back to any. */
function FilterChoices({
  difficulties,
  languages,
  selections,
  onSetFacet,
  boardsAvailable,
  formatFilter,
  onFormatChange,
  children,
}: CatalogueFilterBarProps & { children?: ReactNode }) {
  const isOnly = (ids: number[], id: number) => ids.length === 1 && ids[0] === id;
  // The ramp goes by position, easiest first, so the order can't be left to the API.
  const byWeight = [...difficulties].sort((a, b) => a.weight - b.weight);
  const facets = [
    {
      title: "Difficulty",
      key: "difficultyIds" as const,
      options: byWeight.map((d, i) => ({ id: d.id, label: d.level, tone: difficultyChipTone(i, byWeight.length) })),
    },
    {
      title: "Language",
      key: "languageIds" as const,
      options: languages.map((l) => ({ id: l.id, label: l.language, tone: undefined })),
    },
  ];

  return (
    <div className="space-y-6">
      {facets.map(({ title, key, options }) => (
        <FilterSection key={key} title={title}>
          {options.map((option) => {
            const pressed = isOnly(selections[key], option.id);
            return (
              <Chip
                key={option.id}
                pressed={pressed}
                tone={option.tone}
                icon={option.tone && <span className={cn("h-2 w-2 rounded-full", option.tone.dot)} />}
                onClick={() => onSetFacet(key, pressed ? [] : [option.id])}
              >
                {option.label}
              </Chip>
            );
          })}
        </FilterSection>
      ))}

      {boardsAvailable && (
        <FilterSection title="Format">
          {FORMAT_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              pressed={formatFilter === option.value}
              onClick={() => onFormatChange(formatFilter === option.value ? "all" : option.value)}
            >
              {option.label}
            </Chip>
          ))}
        </FilterSection>
      )}

      {children}
    </div>
  );
}

function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-2.5">
      <h3 id={id} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
