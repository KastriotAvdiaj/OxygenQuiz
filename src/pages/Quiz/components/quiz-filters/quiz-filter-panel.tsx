import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type {
  QuestionCategory,
  QuestionDifficulty,
  QuestionLanguage,
} from "@/types/question-types";
import { cn } from "@/utils/cn";
import { isUnspecifiedLookup } from "@/pages/Dashboard/Pages/Question/Entities/lookup-visibility";
import { FacetAccordionContext } from "./facet-accordion";
import {
  FacetSection,
  type FacetOption,
} from "./facet-section";
import type { QuizFacetKey, QuizFilterSelections } from "./use-quiz-filter-state";

interface QuizFilterPanelProps {
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  languages: QuestionLanguage[];
  selections: QuizFilterSelections;
  onToggle: (facet: QuizFacetKey, id: number) => void;
  onClearAll: () => void;
  activeCount: number;
  /**
   * Offer the seeded "Unspecified" row as a facet. Off by default: it is an internal default,
   * and a public quiz can never carry it, so for a player it only ever filters to nothing.
   * Callers pass `useCanSelectUnspecifiedLookup()` — the dashboard selects' rule, catalog admins
   * only (lookup-visibility.ts). A prop rather than the hook here, so the panel stays
   * previewable without a signed-in user.
   */
  showUnspecified?: boolean;
  /**
   * When true (desktop sidebar), the panel fills its parent's height and scrolls
   * its facet list internally — the header stays pinned and the panel never grows
   * past the viewport. Left false for the mobile drawer, which scrolls
   * as a whole.
   */
  fillHeight?: boolean;
  /**
   * Drop the card — border, fill, padding and shadow — and lay the panel straight onto its
   * parent. For the mobile drawer: the drawer is already the filters' surface, and a card
   * inside it was a box in a box that only took width away from the facets.
   */
  frameless?: boolean;
  /**
   * Extra sections rendered after the three quiz facets, inside the same divided
   * column — for lists that filter on more than the quiz itself (the play history
   * adds status and a date range). Include their selections in `activeCount` and
   * clear them from `onClearAll`; the panel only renders them.
   */
  children?: React.ReactNode;
  /**
   * Rendered above the "Filters" header, inside the same card — the dashboard play history
   * puts its search field here.
   */
  leading?: React.ReactNode;
  className?: string;
}

/**
 * The faceted quiz filter panel: one collapsible checkbox section per facet
 * (category / difficulty / language), each searchable when long, with selected
 * options pinned on top. Selections are OR within a facet, AND across facets
 * (each facet serializes to one `in` rule).
 *
 * Size contract: the panel's height is bounded by the layout, never by the data.
 * Every facet list caps itself and scrolls internally (`FACET_LIST_MAX_HEIGHT`),
 * so seeding another twenty categories changes what's inside a facet, not the
 * footprint of the panel or the length of the page. The
 * facets are an accordion (one open at a time), so at most one
 * capped list is ever expanded. The outer dvh cap below is the second line of
 * defence, for a short viewport where even that doesn't fit.
 */
export function QuizFilterPanel({
  categories,
  difficulties,
  languages,
  selections,
  onToggle,
  onClearAll,
  activeCount,
  showUnspecified = false,
  fillHeight = false,
  frameless = false,
  children,
  leading,
  className,
}: QuizFilterPanelProps) {
  const categoryOptions = useMemo<FacetOption[]>(
    () =>
      categories
        .filter((c) => showUnspecified || !isUnspecifiedLookup(c.name))
        .map((c) => ({ id: c.id, label: c.name })),
    [categories, showUnspecified]
  );
  const difficultyOptions = useMemo<FacetOption[]>(
    () =>
      difficulties
        .filter((d) => showUnspecified || !isUnspecifiedLookup(d.level))
        .map((d) => ({ id: d.id, label: d.level })),
    [difficulties, showUnspecified]
  );
  const languageOptions = useMemo<FacetOption[]>(
    () =>
      languages
        .filter((l) => showUnspecified || !isUnspecifiedLookup(l.language))
        .map((l) => ({ id: l.id, label: l.language })),
    [languages, showUnspecified]
  );

  // One facet open at a time (see FacetAccordionContext).
  const [openId, setOpenId] = useState<string | null>(null);
  const accordion = useMemo(() => ({ openId, setOpenId }), [openId]);

  const facets: {
    key: QuizFacetKey;
    title: string;
    options: FacetOption[];
  }[] = [
    { key: "categoryIds", title: "Category", options: categoryOptions },
    { key: "difficultyIds", title: "Difficulty", options: difficultyOptions },
    { key: "languageIds", title: "Language", options: languageOptions },
  ];

  return (
    <FacetAccordionContext.Provider value={accordion}>
      <div
        className={cn(
          // Adapts to the viewport: full width inside the mobile drawer, natural
          // width in the desktop sidebar column. An opaque surface: it used to be
          // translucent (`bg-card/50` + blur), which let /choose-quiz's background
          // blobs (removed 2026-09-28) show through as a blue smear behind the filter
          // text. Kept opaque so any future page decoration can't do that again
          // (docs/development/decorative-shapes.md — text never sits on a shape).
          !frameless &&
            "w-full rounded-xl border border-border bg-background p-5 shadow-sm lg:w-auto sm:p-6 font-app",
          frameless && "w-full font-app",
          // Sidebar: hugs its content when short (collapsed), but never grows past
          // the viewport — it caps at the page height and scrolls its body
          // internally, so it can't spill onto the footer.
          // dvh, not vh: cap against the *visible* viewport (mobile browser chrome
          // makes 100vh over-measure); the vh class is the older-browser fallback.
          // 10rem, not 7rem: /choose-quiz's Back button (h-9 + gap-6) sits above the panel in
          // the same sticky column, so the panel gives up that height.
          fillHeight &&
            "flex max-h-[calc(100vh-10rem)] supports-[height:100dvh]:max-h-[calc(100dvh-10rem)] flex-col overflow-hidden",
          className
        )}
      >
        {leading}
        <div className="mb-1 flex shrink-0 items-center justify-between">
          {/* font-quiz on the headings, like the quiz cards beside them, so the filters follow the
              quiz zone even for someone who picked a different app font. */}
          <h3 className="font-quiz text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Filters
          </h3>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
            >
              <X className="h-3 w-3" />
              Clear all
            </button>
          )}
        </div>

        <div
          className={cn(
            // Full-strength divider: at 60% the hairline dropped out between some rows when the
            // browser scaled the page (a phone emulator, a zoom level) — one separator missing.
            "divide-y divide-border",
            // Full-height sidebar: the facet column takes the leftover height and
            // scrolls the *headers* on a viewport too short for one open facet. Each
            // facet list already caps itself, so this outer scrollbar is a fallback
            // rather than the primary mechanism — min-h-0 is what lets it shrink
            // (docs/RESPONSIVE.md), and overscroll-contain stops a flick here from
            // scrolling the page behind it.
            fillHeight &&
              "-mr-2 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-2 scrollbar-thin"
          )}
        >
          {facets.map((facet) => (
            <FacetSection
              key={facet.key}
              title={facet.title}
              options={facet.options}
              selectedIds={selections[facet.key]}
              onToggle={(id) => onToggle(facet.key, id)}
              // Collapsed by default — the panel opens tidy and the user expands
              // only the facet they want.
              defaultOpen={false}
            />
          ))}
          {children}
        </div>
      </div>
    </FacetAccordionContext.Provider>
  );
}
