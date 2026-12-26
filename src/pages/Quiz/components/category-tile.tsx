import type { CSSProperties } from "react";
import { cn } from "@/utils/cn";
import { categoryIcon } from "./category-icon";
import { parseQuizPalette } from "./quiz-palette";

/** A category's own colour, a runtime value: an inline custom property (CLAUDE.md). */
export const categoryColour = (palette?: string | null) =>
  ({ "--category": parseQuizPalette(palette ?? undefined)[0] }) as CSSProperties;

/**
 * A category as a small picture in a list: its icon, softly in its colour. **The one place a
 * category's colour is used** (docs/entities/category-palettes.md §2): in a list it tells rows apart,
 * while on a button or a dialog it would compete with the blue that means "press this".
 *
 * Decoration — the category's name is written beside it. Size it with `className`.
 */
export const CategoryTile = ({
  category,
  icon,
  palette,
  className,
}: {
  category: string;
  /** The icon picked for the category, if any. */
  icon?: string | null;
  palette?: string | null;
  className?: string;
}) => {
  const Icon = categoryIcon(category, icon);
  return (
    <span
      aria-hidden="true"
      style={categoryColour(palette)}
      className={cn(
        "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--category)_14%,transparent)] text-[color-mix(in_srgb,var(--category)_80%,hsl(var(--foreground)))]",
        className
      )}
    >
      <Icon className="h-1/2 w-1/2" />
    </span>
  );
};
