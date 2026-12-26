import * as React from "react";

/** One item each step while the pointer rests on a list's chevron. */
export const SCROLL_STEP_MS = 500;

/**
 * The chevrons at the ends of a long list: one item at a time, each step animated. For `Select` and
 * `SearchableSelect` alike. Radix's own moves one item every 50 ms with no animation — twenty a second,
 * too fast to read or stop on the one you want (2026-12-08; 200 ms until 2026-12-26, still quick to
 * stop on). Its handlers skip when ours call `preventDefault`, so this replaces it rather than running
 * beside it. The wheel and the keyboard are left as they are.
 *
 * `findList` gets the scrolling element from the chevron. The steps stop when the pointer leaves, when
 * the chevron unmounts, or at the end of the list.
 */
export function useSteadyScroll(direction: 1 | -1, findList: (chevron: HTMLElement) => HTMLElement | null | undefined) {
  const timer = React.useRef<number | null>(null);
  const stop = React.useCallback(() => {
    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  }, []);
  React.useEffect(() => stop, [stop]);

  const start = (e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault();
    if (timer.current !== null) return;
    const list = findList(e.currentTarget);
    if (!list) return;
    const step = () => {
      const atEnd =
        direction === 1 ? list.scrollTop + list.clientHeight >= list.scrollHeight - 1 : list.scrollTop <= 0;
      if (atEnd) return stop();
      const item = list.querySelector<HTMLElement>("[role=option]");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      list.scrollBy({ top: direction * (item?.offsetHeight ?? 32), behavior: reduce ? "auto" : "smooth" });
    };
    timer.current = window.setInterval(step, SCROLL_STEP_MS);
    step();
  };

  return { onPointerDown: start, onPointerMove: start, onPointerLeave: stop };
}
