import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/utils/cn";

/**
 * A sideways-scrolling row with no scrollbar (2026-11-26): the catalogue's category chips and its
 * shelves. A visible scrollbar under a shelf drew more attention than the cards.
 *
 * What it says instead, and only when true:
 *  - **A fade at an edge** means there is more that way. Measured, not assumed — the old chip row
 *    always faded on the right, even when every chip already fitted, and read as "scroll for more"
 *    when there was none.
 *  - **Arrows** on a row that overflows; each scrolls by most of a screenful. On touch there are
 *    none: the row is swiped, and the fades still say which way. Where they go is `arrows`:
 *     - `over` (the shelves): one on each side, over the row, while the pointer is on it or an arrow
 *       has keyboard focus. A card is far bigger than the arrow, so it can still be pressed.
 *     - `beside` (the chips): a pair after the row, always shown (2026-12-23). A chip is about the
 *       arrow's own size, so an arrow over the row covered the first or last one: "All" could
 *       barely be pressed under the dimmed left arrow.
 *
 * **An arrow at the end stays where it is, disabled** (2026-11-26). It used to vanish once there was
 * nothing more that way, and the next click of someone clicking through landed on the chip or card
 * that had been under it (beside the row, the other arrow would move under the pointer). Now it
 * dims and swallows the click. Not infinite: a looping row hides
 * where it ends, repeats "All" among the categories, and an eight-card shelf would show the same
 * cards again.
 *
 * `viewportClassName` styles the scrolling element (gaps, padding, bleeding to the page edge);
 * `className` the frame the arrows are positioned in.
 *
 * The fades are a mask on the scrolling element (2026-11-29), not a gradient laid over it: the
 * content itself fades out, so whatever is behind the row shows through — the page, a panel, the
 * shelves' moving waves — with no colour to match.
 */
/** How far the content fades out at an edge with more beyond it, in px. */
const FADE = 56;

export function HorizontalScroller({
  children,
  label,
  className,
  viewportClassName,
  arrowSize = "sm",
  arrows = "over",
  arrowsClassName,
}: {
  children: ReactNode;
  /** What the row holds, for the arrows' names: "categories", "new picks". */
  label: string;
  /** `lg` for rows of cards — a bigger target over a bigger row. */
  arrowSize?: "sm" | "lg";
  /** `beside` for rows of small targets, which an arrow over the row would cover. */
  arrows?: "over" | "beside";
  /** The `beside` pair's own spacing, for a row that bleeds to the page edge. */
  arrowsClassName?: string;
  className?: string;
  viewportClassName?: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const overflows = edges.left || edges.right;

  const measure = useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    // 1px of slack: fractional widths leave scrollLeft a hair short of the end.
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  // Re-measure when the row or anything in it changes size (a chip filtered out, a font loading,
  // the window resizing). The scroll position itself is measured by the onScroll handler.
  // A layout effect, so the first measure lands before the first paint — measured after it, a row
  // that overflows painted one frame with no fade and then grew one (2026-12-10).
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    const mutations = new MutationObserver(() => {
      for (const child of Array.from(el.children)) observer.observe(child);
      measure();
    });
    mutations.observe(el, { childList: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [measure]);

  const scrollBy = (direction: -1 | 1) => {
    const el = viewport.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: "smooth" });
  };

  const fadeLeft = edges.left ? FADE : 0;
  const fadeRight = edges.right ? FADE : 0;
  const mask = `linear-gradient(to right, transparent 0, #000 ${fadeLeft}px, #000 calc(100% - ${fadeRight}px), transparent 100%)`;

  const beside = arrows === "beside";
  const pair = overflows && (
    <>
      <EdgeArrow side="left" beside={beside} enabled={edges.left} size={arrowSize} label={label} onClick={() => scrollBy(-1)} />
      <EdgeArrow side="right" beside={beside} enabled={edges.right} size={arrowSize} label={label} onClick={() => scrollBy(1)} />
    </>
  );

  return (
    <div className={cn("group/scroller relative min-w-0", beside && "flex items-center", className)}>
      <div
        ref={viewport}
        onScroll={measure}
        style={{ maskImage: mask, WebkitMaskImage: mask }}
        className={cn(
          "flex min-w-0 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          beside && "flex-1",
          viewportClassName
        )}
      >
        {children}
      </div>

      {beside
        ? pair && (
            <div
              className={cn(
                "hidden shrink-0 gap-1 pl-2 animate-in fade-in duration-200 [@media(hover:hover)]:flex",
                arrowsClassName
              )}
            >
              {pair}
            </div>
          )
        : pair}
    </div>
  );
}

function EdgeArrow({
  side,
  beside,
  enabled,
  size,
  label,
  onClick,
}: {
  side: "left" | "right";
  /** In the pair after the row, rather than over the row's edge. */
  beside: boolean;
  /** False at the end of the row: the arrow stays, dimmed, and takes the click itself. */
  enabled: boolean;
  size: "sm" | "lg";
  label: string;
  onClick: () => void;
}) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      // aria-disabled, not disabled: a disabled button lets the click through to whatever is under
      // it in some browsers, and this one exists to catch it.
      aria-disabled={!enabled}
      onClick={enabled ? onClick : undefined}
      aria-label={side === "left" ? `Scroll ${label} left` : `Scroll ${label} right`}
      tabIndex={enabled ? 0 : -1}
      className={cn(
        // rounded-lg, the app's usual corner (LiftedButton's) — not a circle (2026-11-29).
        "inline-flex items-center justify-center rounded-lg",
        "border border-border bg-background text-foreground transition-[opacity,transform,color,border-color] duration-200",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-foreground/15",
        size === "lg" ? "h-11 w-11" : "h-8 w-8",
        enabled ? "cursor-pointer hover:border-foreground/25" : "cursor-default text-muted-foreground/50",
        beside
          ? !enabled && "opacity-60"
          : [
              "absolute top-1/2 z-10 -translate-y-1/2 shadow-md",
              side === "left" ? (size === "lg" ? "left-2" : "left-1") : size === "lg" ? "right-2" : "right-1",
              // Hidden until the row is hovered or an arrow focused; but once shown, an arrow keeps
              // its place and takes clicks whether or not it can scroll.
              "pointer-events-none opacity-0 group-hover/scroller:pointer-events-auto focus-visible:pointer-events-auto",
              enabled
                ? "group-hover/scroller:opacity-100 focus-visible:opacity-100 hover:scale-105"
                : "group-hover/scroller:opacity-60",
            ]
      )}
    >
      <Icon className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} aria-hidden="true" />
    </button>
  );
}
