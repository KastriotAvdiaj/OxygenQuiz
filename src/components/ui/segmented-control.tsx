import * as React from "react";
import { motion, PresenceContext, type Transition } from "framer-motion";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/utils/cn";

const PILL_TRANSITION: Transition = { duration: 0.25, ease: [0.22, 1, 0.36, 1] };
const NO_TRAVEL: Transition = { duration: 0 };

export type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  disabled?: boolean;
  /**
   * Why this option can't be picked. Supplying it both disables the segment and explains itself
   * on hover and focus — a greyed-out control with no reason attached is only marginally better
   * than one that silently does nothing.
   *
   * It uses `aria-disabled` rather than the `disabled` attribute, because a truly disabled button
   * receives no pointer events and so can never show a tooltip. The click is blocked in the
   * handler instead, and the segment stays keyboard-reachable so the reason is available to
   * someone who isn't using a mouse.
   */
  disabledReason?: string;
};

type SegmentedControlProps<T extends string> = {
  value: T;
  onValueChange: (value: T) => void;
  options: SegmentedOption<T>[];
  className?: string;
  "aria-label"?: string;
};

/**
 * Compact inline choice between a few options (radiogroup semantics).
 * Muted track with a raised white "active" segment — the professional
 * counterpart to a dropdown when there are only 2–3 choices.
 *
 * The raised segment is one `layoutId` pill that slides to the choice, as in `tabs.tsx`.
 */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  className,
  "aria-label": ariaLabel,
}: SegmentedControlProps<T>) {
  // Per control, so two on one page never slide a pill into each other.
  const pillLayoutId = React.useId();
  const reduceMotion = usePrefersReducedMotion();

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "isolate inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5",
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        const blocked = opt.disabled || opt.disabledReason !== undefined;

        const segment = (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            // `disabled` only when there is nothing to explain — see `disabledReason`.
            disabled={opt.disabled && opt.disabledReason === undefined}
            aria-disabled={blocked || undefined}
            onClick={() => !active && !blocked && onValueChange(opt.value)}
            className={cn(
              "relative rounded-md px-2.5 py-1 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-default disabled:opacity-50",
              blocked && "cursor-default opacity-50",
              active
                ? "font-medium text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              // No presence: a `layoutId` element that has moved once never tells a surrounding
              // AnimatePresence it is done leaving, so the screen it sits on would never go
              // (docs/development/motion.md, "A sliding pill and AnimatePresence").
              <PresenceContext.Provider value={null}>
                <motion.span
                  aria-hidden
                  layoutId={pillLayoutId}
                  // Moves only when the choice does — not when something above pushes the control down.
                  layoutDependency={value}
                  transition={reduceMotion ? NO_TRAVEL : PILL_TRANSITION}
                  // Inline so framer-motion can keep the corners round while the pill changes width.
                  style={{ borderRadius: 6 }}
                  className="absolute inset-0 z-0 bg-background shadow-sm"
                />
              </PresenceContext.Provider>
            )}
            {/* Above every segment's pill (the buttons make no stacking context of their own), so a
                pill passing through never covers a label. */}
            <span className="relative z-10 block">{opt.label}</span>
          </button>
        );

        if (opt.disabledReason === undefined) return segment;

        return (
          <TooltipProvider key={opt.value}>
            <Tooltip>
              <TooltipTrigger asChild>{segment}</TooltipTrigger>
              <TooltipContent className="max-w-xs">
                {opt.disabledReason}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        );
      })}
    </div>
  );
}
