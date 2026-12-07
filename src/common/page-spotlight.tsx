import { useEffect, useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

/** How far the sharp window reaches past the target, so its ring and edges stay clear. */
const SPOT_PAD = 10;
/** Between the window and the note. */
const NOTE_GAP = 12;
const NOTE_MAX_WIDTH = 448;

type Box = { left: number; top: number; width: number; height: number };

interface PageSpotlightProps {
  open: boolean;
  /** What stays sharp and usable; everything else on the page is dimmed, blurred and inert. */
  target: RefObject<HTMLElement | null>;
  /** The note beside it — a walkthrough step. Gets focus handling from its own buttons. */
  children: ReactNode;
  /** Escape, the usual way out of anything modal. */
  onClose: () => void;
}

/**
 * A first-run guide's stage, for a guide that needs the whole page quiet (the video cut editor's
 * walkthrough, docs/quiz/what-happens-next-questions.md §6): the page dimmed and blurred behind one
 * window cut out round `target`, a ring on that window, and the note under it (over it, when the
 * window sits low on screen). Unlike the Associations board's coach (board-coach.tsx), which
 * blurs only its board and lets clicks through, this blocks the rest of the page — what isn't in
 * the window can't be clicked until the guide is done — and the window itself stays live.
 *
 * Rendered into `document.body`, so no card's `overflow` or stacking context can clip or cover it.
 * Placed by measuring the target, the one reason for the Effects: it is wherever layout put it,
 * and it moves when the page scrolls or resizes.
 */
export function PageSpotlight({ open, target, children, onClose }: PageSpotlightProps) {
  const [box, setBox] = useState<Box | null>(null);
  const reduceMotion = useReducedMotion();

  useLayoutEffect(() => {
    const element = target.current;
    if (!open || !element) {
      setBox(null);
      return;
    }
    element.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    const measure = () => {
      const r = element.getBoundingClientRect();
      setBox({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true); // any scroller: the builder's panel scrolls, not the page
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, target, reduceMotion]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && box && <Stage key="spotlight" box={box} note={children} />}
    </AnimatePresence>,
    document.body,
  );
}

function Stage({ box, note }: { box: Box; note: ReactNode }) {
  const x1 = box.left - SPOT_PAD;
  const y1 = box.top - SPOT_PAD;
  const x2 = box.left + box.width + SPOT_PAD;
  const y2 = box.top + box.height + SPOT_PAD;
  // One layer with a window cut out: the outer rectangle clockwise, the window counter-clockwise,
  // so nonzero filling leaves it empty — and a clipped-away area takes no clicks, so the window
  // stays usable while the rest of the page doesn't.
  const clipPath = `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x1}px ${y1}px, ${x1}px ${y2}px, ${x2}px ${y2}px, ${x2}px ${y1}px, ${x1}px ${y1}px)`;

  const viewportWidth = window.innerWidth;
  const width = Math.min(NOTE_MAX_WIDTH, viewportWidth - 16, Math.max(box.width, 280));
  const left = Math.min(Math.max(8, box.left + box.width / 2 - width / 2), viewportWidth - width - 8);
  const below = box.top + box.height / 2 < window.innerHeight * 0.55;
  const top = below ? y2 + NOTE_GAP : y1 - NOTE_GAP;

  return (
    <motion.div
      // `data-page-spotlight`: a modal around the target (the question bank's create drawer) reads
      // it to keep this guide's clicks and Escape from dismissing itself (form-drawer.tsx).
      // `pointer-events-auto`: a Radix modal sets `pointer-events: none` on <body>, where this is.
      data-page-spotlight=""
      className="pointer-events-auto fixed inset-0 z-[60]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <div
        aria-hidden
        className="absolute inset-0 bg-background/60 backdrop-blur-[3px]"
        // A measured shape is a style, not a class (CLAUDE.md: class strings stay literal).
        style={{ clipPath }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute rounded-xl ring-2 ring-primary ring-offset-2 ring-offset-background"
        style={{ left: x1, top: y1, width: x2 - x1, height: y2 - y1 }}
      />
      <motion.div
        initial={{ opacity: 0, y: below ? 8 : -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.05 }}
        className="absolute"
        style={{ left, top, width, translate: below ? undefined : "0 -100%" }}
      >
        {note}
      </motion.div>
    </motion.div>
  );
}
