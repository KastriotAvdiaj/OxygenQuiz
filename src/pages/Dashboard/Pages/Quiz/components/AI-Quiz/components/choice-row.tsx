import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

import { cn } from "@/utils/cn";

/**
 * A row to pick — the same bordered row as the question types in `QuestionTypeOptions`, so a
 * choice made here looks like every other choice on this screen. A chevron instead of a tick
 * circle: picking one *acts* (it generates), it doesn't toggle.
 */
export const ChoiceRow = ({
  title,
  detail,
  onClick,
  disabled,
  muted = false,
}: {
  title: string;
  detail?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  muted?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={cn(
      // The question-type rows' measurements: 44px, docs/RESPONSIVE.md's band for primary choices.
      // `min-w-0`: a flex item's minimum width is its content's by default, so a long title
      // ("Historia e futbollit në Kosovë") held the row at full text width on a phone and pushed
      // it, and the link beside it, out past the card. With it, `truncate` below gets to work.
      "flex min-h-11 w-full min-w-0 flex-1 items-center justify-between gap-3 rounded-lg border-2 px-3 py-2.5",
      "text-left text-sm leading-tight transition-colors",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "disabled:cursor-not-allowed disabled:opacity-60",
      muted
        ? "border-dashed border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
        : "border-border text-foreground hover:border-primary hover:bg-primary/10",
    )}
  >
    <span className="min-w-0">
      {/* Then an ellipsis — but late: on a phone one line left "Historia e futb…", and two
          still cut "Adopt a Git branching strategy" once the row also names its source. The
          title is the thing being chosen. */}
      <span className={cn("block break-words line-clamp-3 sm:line-clamp-2", !muted && "font-medium")}>{title}</span>
      {detail && <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>}
    </span>
    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
  </button>
);
