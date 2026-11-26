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
 *  - **An arrow at that edge**, shown while the pointer is over the row (or an arrow has keyboard
 *    focus), scrolls by most of a screenful. On touch there is no hover: the row is swiped, and
 *    the fades still say which way.
 *
 * `viewportClassName` styles the scrolling element (gaps, padding, bleeding to the page edge);
 * `className` the frame the fades and arrows are positioned in.
 */
export function HorizontalScroller({
  children,
  label,
  className,
  viewportClassName,
}: {
  children: ReactNode;
  /** What the row holds, for the arrows' names: "categories", "new picks". */
  label: string;
  className?: string;
  viewportClassName?: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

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
      <EdgeArrow side="left" visible={edges.left} label={label} onClick={() => scrollBy(-1)} />
      <EdgeArrow side="right" visible={edges.right} label={label} onClick={() => scrollBy(1)} />
    </div>
  );
}

function EdgeFade({ side, visible }: { side: "left" | "right"; visible: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-y-0 w-14 from-background to-transparent transition-opacity duration-200",
        side === "left" ? "left-0 bg-gradient-to-r" : "right-0 bg-gradient-to-l",
        visible ? "opacity-100" : "opacity-0"
      )}
    />
  );
}

function EdgeArrow({
  side,
  visible,
  label,
  onClick,
}: {
  side: "left" | "right";
  visible: boolean;
  label: string;
  onClick: () => void;
}) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? `Scroll ${label} left` : `Scroll ${label} right`}
      // Out of the tab order and hidden while there is nothing that way; otherwise revealed by
      // hovering the row, or by focusing the arrow itself.
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      className={cn(
        "absolute top-1/2 z-10 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full",
        "border border-border bg-background text-foreground shadow-md transition-[opacity,transform] duration-200",
        "hover:scale-105 hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        "dark:border-foreground/15",
        side === "left" ? "left-1" : "right-1",
        visible
          ? "pointer-events-none opacity-0 group-hover/scroller:pointer-events-auto group-hover/scroller:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
          : "pointer-events-none opacity-0"
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
