import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, History } from "lucide-react";

import { Spinner } from "@/components/ui";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

import type { AiRecentGeneration } from "../../../api/generate-ai-quiz";
import { describeDraftAge } from "../../draft-notices";

/** Shown before "Show all": a week at the daily quota can be thirty-odd rows. */
export const RECENT_SHOWN = 5;

export interface RecentGenerationsProps {
  generations: AiRecentGeneration[];
  /** Fetches the generation and puts its questions in the review. */
  onOpen: (id: string) => void;
  /** The one being fetched, while it is. */
  openingId?: string | null;
  /** Why the last one didn't open — it was deleted, or the request failed. */
  openError?: string | null;
  disabled?: boolean;
}

/**
 * The author's generations from the last week, under the wizard's form — the way back to one
 * whose notification was deleted, whose draft was discarded, or that was never opened at all
 * (docs/quiz/ai-quiz-generation-flow.md §3c, "Coming back to one later").
 *
 * Nothing when there are none: a heading over an empty list would be a section about nothing.
 */
export const RecentGenerations = ({
  generations,
  onOpen,
  openingId = null,
  openError = null,
  disabled = false,
}: RecentGenerationsProps) => {
  const [showAll, setShowAll] = useState(false);
  const reduceMotion = usePrefersReducedMotion();

  if (generations.length === 0) return null;

  const shown = showAll ? generations : generations.slice(0, RECENT_SHOWN);
  const hidden = generations.length - RECENT_SHOWN;

  return (
    <section
      aria-labelledby="recent-generations-heading"
      className="mt-6 animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none"
    >
      <h2
        id="recent-generations-heading"
        className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted-foreground"
      >
        <History className="h-4 w-4" aria-hidden="true" />
        Recent generations
      </h2>

      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {shown.map((generation, index) => {
            const opening = openingId === generation.id;
            return (
              <motion.li
                key={generation.id}
                // Rows past the first five grow in when "Show all" is pressed and shrink away
                // when it is pressed again; the first five are there from the start.
                initial={index < RECENT_SHOWN ? false : reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                animate={reduceMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
              >
                <button
                  type="button"
                  onClick={() => onOpen(generation.id)}
                  disabled={disabled || openingId !== null}
                  className="group flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60 dark:border-foreground/30"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {generation.topic ?? "From your material"}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {describeDraftAge(Date.parse(generation.createdAt))}
                      {!generation.opened && " · Not opened yet"}
                    </span>
                  </span>
                  {opening ? (
                    <Spinner size="sm" />
                  ) : (
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-muted-foreground transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      {openError && (
        <p
          role="alert"
          className="mt-2 text-xs text-destructive animate-in fade-in-0 duration-150 motion-reduce:animate-none"
        >
          {openError}
        </p>
      )}

      {/* The empty-state hint style (CLAUDE.md, buttons): a quiet link-styled control, since
          the page's real button is Generate above. */}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll((all) => !all)}
          aria-expanded={showAll}
          className="mt-2 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          {showAll ? "Show fewer" : `Show all ${generations.length}`}
        </button>
      )}
    </section>
  );
};
