import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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
 *  - **Arrows on both sides** while the pointer is over a row that overflows (or an arrow has
 *    keyboard focus); each scrolls by most of a screenful. On touch there is no hover: the row is
 *    swiped, and the fades still say which way.
 *
 * **An arrow at the end stays where it is, disabled** (2026-11-26). It used to vanish once there was
 * nothing more that way, and the next click of someone clicking through landed on the chip or card
 * that had been under it. Now it dims and swallows the click. Not infinite: a looping row hides
 * where it ends, repeats "All" among the categories, and an eight-card shelf would show the same
 * cards again.
 *
 * `viewportClassName` styles the scrolling element (gaps, padding, bleeding to the page edge);
 * `className` the frame the fades and arrows are positioned in. The fades fade into
 * `--scroller-surface`, the page background unless a container sets it — the shelves' cards do.
 */
export function HorizontalScroller({
  children,
  label,
  className,
  viewportClassName,
  arrowSize = "sm",
}: {
  children: ReactNode;
  /** What the row holds, for the arrows' names: "categories", "new picks". */
  label: string;
  /** `lg` for rows of cards — a bigger target over a bigger row. */
  arrowSize?: "sm" | "lg";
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
  useEffect(() => {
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

  return (
    <div className={cn("group/scroller relative min-w-0", className)}>
      <div
        ref={viewport}
        onScroll={measure}
        className={cn(
          "flex overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          viewportClassName
        )}
      >
        {children}
      </div>

      <EdgeFade side="left" visible={edges.left} />
      <EdgeFade side="right" visible={edges.right} />
      {overflows && (
        <>
          <EdgeArrow side="left" enabled={edges.left} size={arrowSize} label={label} onClick={() => scrollBy(-1)} />
          <EdgeArrow side="right" enabled={edges.right} size={arrowSize} label={label} onClick={() => scrollBy(1)} />
        </>
      )}
    </div>
  );
}

function EdgeFade({ side, visible }: { side: "left" | "right"; visible: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-y-0 w-14 from-[var(--scroller-surface,hsl(var(--background)))] to-transparent transition-opacity duration-200",
        side === "left" ? "left-0 bg-gradient-to-r" : "right-0 bg-gradient-to-l",
        visible ? "opacity-100" : "opacity-0"
      )}
    />
  );
}

function EdgeArrow({
  side,
  enabled,
  size,
  label,
  onClick,
}: {
  side: "left" | "right";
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
        "absolute top-1/2 z-10 inline-flex -translate-y-1/2 items-center justify-center rounded-lg",
        "border border-border bg-background text-foreground shadow-md transition-[opacity,transform,color] duration-200",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-foreground/15",
        size === "lg" ? "h-11 w-11" : "h-8 w-8",
        side === "left" ? (size === "lg" ? "left-2" : "left-1") : size === "lg" ? "right-2" : "right-1",
        // Hidden until the row is hovered or an arrow focused; but once shown, an arrow keeps its
        // place and takes clicks whether or not it can scroll.
        "pointer-events-none opacity-0 group-hover/scroller:pointer-events-auto focus-visible:pointer-events-auto",
        enabled
          ? "cursor-pointer group-hover/scroller:opacity-100 focus-visible:opacity-100 hover:scale-105 hover:border-foreground/25"
          : "cursor-default text-muted-foreground/50 group-hover/scroller:opacity-60"
      )}
    >
      <Icon className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} aria-hidden="true" />
    </button>
  );
}
