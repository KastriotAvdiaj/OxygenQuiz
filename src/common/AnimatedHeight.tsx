import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/utils/cn";

const DURATION_MS = 250;
/** easeOutQuint — the app's entrance curve (`catalogue-motion.ts`). */
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Glides to its content's new height whenever that changes, so what's below slides instead of
 * jumping (docs/development/motion.md). For content that swaps or grows in place — something that
 * only opens and closes is an `AnimatePresence` height animation instead.
 *
 * The height itself stays `auto`: the animation plays over it (Web Animations API) and leaves
 * nothing behind, so there is no measured pixel height to go stale. An exiting child must be out of
 * the flow (`AnimatePresence mode="popLayout"`), or the box waits for it to leave before closing.
 *
 * Clips vertically only, with 4px spare at the bottom for a card's edge or a focus ring.
 */
export const AnimatedHeight = ({ children, className }: { children: ReactNode; className?: string }) => {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content) return;

    let height = content.offsetHeight;
    let running: Animation | null = null;

    // Fires after layout and before paint, so the new height is never seen un-animated.
    const observer = new ResizeObserver(() => {
      const next = content.offsetHeight;
      if (next === height) return;
      // Interrupted half-way: carry on from what's on screen, not from where it was heading.
      const from = running?.playState === "running" ? box.offsetHeight : height;
      height = next;
      running?.cancel();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      running = box.animate([{ height: `${from}px` }, { height: `${next}px` }], { duration: DURATION_MS, easing: EASING });
    });
    observer.observe(content);

    return () => {
      observer.disconnect();
      running?.cancel();
    };
  }, []);

  return (
    <div ref={outer} className={cn("-mb-1 [overflow-y:clip]", className)}>
      {/* flow-root: a child's margin stays inside the measured height. */}
      <div ref={inner} className="flow-root pb-1">
        {children}
      </div>
    </div>
  );
};
