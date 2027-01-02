import { type ReactNode } from "react";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { difficultyChipTone } from "@/pages/Dashboard/Pages/Quiz/components/difficulty-theme";
import { cn } from "@/utils/cn";
import { quizBadge, quizSizeLabel, type DifficultyRank } from "./card-model";

/**
 * The rendered pieces of a quiz card.
 *
 * `quiz-card.tsx` owns layout — what is shown and in what order. The behavioural and
 * accessibility-carrying pieces live here (the interactive frame, the difficulty meter) and the
 * derived data lives in `card-model.ts`, so a redesign of the layout can't quietly drop the focus
 * ring or the spoken label.
 */

/** "13 questions" / "Associations board" — the same words the card shows (`quizSizeLabel`). */
function sizeText(quiz: QuizSummaryDTO): string {
  const { count, label } = quizSizeLabel(quiz);
  return count === null ? label : `${count} ${label}`;
}

/**
 * The interactive frame: a real `<button>`, so the card is keyboard-reachable and gets a focus
 * ring, and the whole card is one target (NN/g's card rule). Flat since 2026-11-23: a hairline
 * border on the card surface, no coloured edge, and (2026-11-29) a faint resting shadow so the card
 * keeps its edge on a muted panel as well as on the page. Hover raises it a pixel, gives the border
 * a tint of the primary and a deeper shadow; the primary ring is for keyboard focus only.
 *
 * The hover transform is CSS on this element — the grid's framer-motion wrapper sits outside, so
 * its inline transform can't override it.
 */
export function QuizCardFrame({
  quiz,
  onSelect,
  children,
}: {
  quiz: QuizSummaryDTO;
  onSelect: () => void;
  children: ReactNode;
}) {
  const badge = quizBadge(quiz);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`${quiz.title} — ${quiz.category}, ${quiz.difficulty}, ${sizeText(quiz)}, by ${quiz.user}${badge ? `, ${badge.toLowerCase()}` : ""}`}
      className={cn(
        "group flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl text-left font-app",
        "border border-border bg-card dark:border-foreground/15",
        "shadow-[0_1px_2px_hsl(var(--foreground)/0.05),0_2px_8px_-3px_hsl(var(--foreground)/0.10)]",
        "transition-[transform,box-shadow,border-color] duration-200 motion-reduce:transition-none",
        "hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_6px_20px_-8px_hsl(var(--foreground)/0.18)]",
        "active:translate-y-0 active:shadow-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      )}
    >
      {children}
    </button>
  );
}

/**
 * Difficulty as four bars and its word. The filled bars wear the level's colour, the filter chips'
 * own (2026-12-26); the word stays muted, so a grid of cards isn't a grid of coloured labels. Never
 * colour alone (WCAG 1.4.1): how many bars are filled says it, and so does the word.
 * Falls back to the raw label alone when the difficulty isn't one of the seeded levels, so an
 * unexpected value from the API shows up rather than an empty meter.
 */
export function DifficultyMeter({
  difficulty,
  rank,
}: {
  difficulty: string;
  rank: DifficultyRank | null;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {rank !== null && (
        <span aria-hidden="true" className="flex items-end gap-[2px]">
          {[1, 2, 3, 4].map((step) => (
            <span
              key={step}
              className={cn(
                "w-1 rounded-full",
                step === 1 ? "h-[5px]" : step === 2 ? "h-[8px]" : step === 3 ? "h-[11px]" : "h-[14px]",
                step <= rank ? difficultyChipTone(rank - 1, 4).dot : "bg-foreground/15"
              )}
            />
          ))}
        </span>
      )}
      <span>{difficulty}</span>
    </span>
  );
}
