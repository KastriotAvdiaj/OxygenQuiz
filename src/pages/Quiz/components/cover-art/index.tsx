import { cn } from "@/utils/cn";
import { COVER_H, COVER_W } from "./paint";
import { categoryCoverDrawing } from "./rules";

/**
 * A category's cover drawing (docs/quiz/quiz-card.md, "Category covers"): the card's cover for a
 * quiz without an image. Line art in the cover's ink with one detail in the primary, on a faint
 * disc that every drawing shares. Renders nothing for a category without one.
 */
export function CategoryCover({ category, className }: { category: string; className?: string }) {
  const Drawing = categoryCoverDrawing(category);
  if (!Drawing) return null;
  return (
    <svg
      viewBox={`0 0 ${COVER_W} ${COVER_H}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={cn("pointer-events-none select-none text-muted-foreground", className)}
    >
      <circle cx="160" cy="100" r="76" fill="currentColor" fillOpacity={0.07} />
      <Drawing />
    </svg>
  );
}
