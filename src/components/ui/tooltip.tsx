import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

import { cn } from "@/utils/cn";

/**
 * Tooltip — Radix for behaviour *and* motion, the same as `popover.tsx` and `dropdown-menu.tsx`.
 *
 * Radix is what gives this collision flipping, Escape dismissal, showing on keyboard focus,
 * `aria-describedby` wiring, and correct behaviour inside other Radix layers (the dashboard
 * rail's tooltips also render inside the mobile `Sheet`; anything in a `DialogContent` sits under
 * a layer that put `pointer-events: none` on the body).
 *
 * <b>Why not framer-motion (it was, briefly).</b> Radix positions the popper one frame *after*
 * mounting it: until floating-ui has measured, the wrapper is parked at `translate(0, -200%)` and
 * the transform-origin variable is empty. Radix covers that gap only for CSS — it sets
 * `animation: none` on the content until placed. A framer spring is JS, so it started on mount,
 * from the parked spot and the wrong origin, then jumped to the real position mid-animation: the
 * "pops up, then glitches for a split second" flash. The `tailwindcss-animate` classes below wait
 * for placement, and Radix's Presence holds the node for the exit animation, so neither
 * `forceMount` nor an open-state mirror is needed any more.
 *
 * <b>Roomy, with an arrow</b> (2026-12-08). It was `px-2 py-1 text-xs` with no arrow — cramped,
 * and a long explanation read like small print. Now `text-sm`, `px-3 py-2`, 1.5 line height,
 * `max-w-xs` so a sentence wraps into a short paragraph, and an arrow at the trigger.
 *
 * The arrow had been dropped (2026-10-27) because its border never met the box's: the box's own
 * bottom border ran straight across the arrow's base, a seam. `TooltipArrow` fixes that in the
 * drawing: its fill reaches 1px up, over the box's border, so the edge opens where the arrow
 * leaves it, and its stroke runs down the two slanted sides only, in the border colour. One
 * outline, no join. The fill and stroke are theme tokens (`fill-background`, `stroke-border`), so
 * nothing is read at runtime. Radix places it: centred on the trigger, kept off the rounded
 * corners (`arrowPadding`), turned for whichever side the tooltip lands on.
 *
 * `drop-shadow`, not `box-shadow`: a filter shades the content and the arrow together, so the
 * arrow doesn't sit flat on a shadowed box. Callers style nothing; `className` is for size.
 */

const TooltipProvider = TooltipPrimitive.Provider;

type TooltipProps = React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Root>;

/** Opens immediately on hover by default; pass `delayDuration` to slow one down. */
const Tooltip = ({ delayDuration = 0, ...props }: TooltipProps) => (
  <TooltipPrimitive.Root delayDuration={delayDuration} {...props} />
);

const TooltipTrigger = TooltipPrimitive.Trigger;

/** 14 × 7: a right angle at the tip. Radix measures it to place it and to push the tooltip clear. */
const ARROW_W = 14;
const ARROW_H = 7;

/**
 * Drawn pointing down; Radix turns it for the other sides. Radix pins it to the box's padding
 * edge, so here the box's 1px border is y = 0–1. The fill starts at y = 0, over that border, so
 * the border opens under the arrow; the stroke follows the slanted sides from the border's centre
 * line (y = 0.5) to the tip, 7px past the box.
 */
const TooltipArrow = () => (
  <TooltipPrimitive.Arrow asChild width={ARROW_W} height={ARROW_H}>
    <svg
      width={ARROW_W}
      height={ARROW_H}
      viewBox={`0 0 ${ARROW_W} ${ARROW_H}`}
      overflow="visible"
      aria-hidden="true"
    >
      <polygon points={`0,0 ${ARROW_W},0 ${ARROW_W / 2},${ARROW_H + 0.5}`} className="fill-background" />
      <polyline
        points={`0,0.5 ${ARROW_W / 2},${ARROW_H + 0.5} ${ARROW_W},0.5`}
        className="fill-none stroke-border"
        strokeWidth={1}
      />
    </svg>
  </TooltipPrimitive.Arrow>
);

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 4, children, ...props }, ref) => (
  <TooltipPrimitive.Content
    ref={ref}
    sideOffset={sideOffset}
    arrowPadding={10}
    className={cn(
      "z-50 max-w-xs rounded-lg border border-border bg-background px-3 py-2 text-sm leading-normal text-foreground drop-shadow-md",
      // Enter/exit: 150ms fade + slight zoom, grown from the side it actually landed on. Under
      // reduced motion it only fades (arrive, don't travel — docs/development/motion.md).
      "origin-[--radix-tooltip-content-transform-origin] animate-in fade-in-0 zoom-in-95 duration-150",
      "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
      "motion-reduce:zoom-in-100 motion-reduce:data-[state=closed]:zoom-out-100",
      className,
    )}
    {...props}
  >
    {children}
    <TooltipArrow />
  </TooltipPrimitive.Content>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
