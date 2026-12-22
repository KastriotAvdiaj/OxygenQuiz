import { useId, useMemo } from "react";
import { cn } from "@/utils/cn";
import { CLAY_DEFS, CLAY_DRAWINGS, categoryCoverKey } from "./rules";

/**
 * A category's cover drawing (docs/quiz/quiz-card.md, "Category covers"): the card's cover for a
 * quiz without an image. Clay objects — blue clay in the primary, with white and grey clay parts,
 * each sitting on a darker edge like a `LiftedButton`, lit from the top left, a soft shadow under
 * it. Renders nothing for a category without one.
 *
 * The drawings are plain SVG files (`clay/*.svg`, imported `?raw`) so they can be opened and edited
 * as SVG. Every one paints with the gradients in `clay/defs.svg`, and a grid shows many covers at
 * once, so each cover prefixes every id it carries (`id="blue"` → `id="c-r3-blue"`) — otherwise
 * the first cover's gradients would paint them all, and one removed from the page would blank the
 * rest. The markup is ours and static; nothing user-written reaches it.
 */
export function CategoryCover({
  category,
  className,
  fit = "slice",
}: {
  category: string;
  className?: string;
  /** `slice` fills the box, cropping; `meet` shows the whole drawing. */
  fit?: "slice" | "meet";
}) {
  const key = categoryCoverKey(category);
  const prefix = `c${useId().replace(/[^a-zA-Z0-9]/g, "")}-`;
  const markup = useMemo(
    () =>
      key
        ? (CLAY_DEFS + CLAY_DRAWINGS[key])
            .replace(/id="([^"]+)"/g, `id="${prefix}$1"`)
            .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
        : null,
    [key, prefix]
  );
  if (!markup) return null;
  return (
    <svg
      viewBox="0 0 320 200"
      preserveAspectRatio={`xMidYMid ${fit}`}
      aria-hidden="true"
      className={cn("pointer-events-none select-none", className)}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
