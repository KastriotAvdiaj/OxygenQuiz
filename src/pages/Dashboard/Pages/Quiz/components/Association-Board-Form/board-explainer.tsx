import { useLayoutEffect, useRef, useState } from "react";
import { motion, useAnimate, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { RisingText } from "@/common/Effect-Related/RisingText";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  WORD_RISE,
  typingDuration,
  wordStep,
} from "@/pages/Quiz/Sessions/components/quiz-taking-process/question-reveal";
import { cn } from "@/utils/cn";
import { boardExplainerFlag } from "./board-explainer-flag";

/** A made-up board, small enough to read at a phone's width. Every Tile is a clue on its own. */
const SAMPLE = [
  { letter: "A", tiles: ["Bark", "Root", "Leaf", "Trunk"], solution: "Tree" },
  { letter: "B", tiles: ["Wave", "Tide", "Salt", "Shell"], solution: "Sea" },
  { letter: "C", tiles: ["Snow", "Peak", "Climb", "Ridge"], solution: "Mountain" },
  { letter: "D", tiles: ["Sand", "Dune", "Camel", "Oasis"], solution: "Desert" },
] as const;
const FINAL = { solution: "Landscape", otherSpelling: "Scenery" };

/**
 * Two steps, not more (2026-12-09): across 256 product tours, 1–2 steps had a median completion of
 * 73% against 38% for 3–5 (Produktly, 2026). A third step on other spellings and the title said
 * little the second couldn't: the spelling joins step 2, and the title already has its own hint
 * under the field.
 */
const STEPS = [
  {
    title: "Four clues, one connection",
    body: "A column's solution is what its four tiles have in common. Players open the tiles in any order, so each one has to work as a clue on its own — no tile counts for more than another.",
  },
  {
    title: "The four solutions lead to the final",
    body: "Each column's solution is a clue to the final solution, which wins the board. Add other spellings players might type — they're accepted too.",
  },
] as const;

// ── The header ─────────────────────────────────────────────────────────────────────────────
//
// The title arrives as a quiz question does (RisingText, question-reveal.ts) — but first large,
// in the middle of the header, where it is the only thing to read; then it shrinks into its own
// place. Only then do the eyebrow and the explanation come, quietly, so the eye goes title, then
// board, with the text there for whoever wants it.

/** After the dialog's own zoom-in. */
const TITLE_AT = 0.35;
/** The title held in the middle once its last word has landed. */
const TITLE_HOLD = 0.35;
/** Its move into place. */
const TITLE_MOVE = 0.6;
const settleAt = (title: string) => TITLE_AT + typingDuration(title) + TITLE_HOLD + TITLE_MOVE;
/** The board starts as the title settles. */
const boardLead = (step: number) => settleAt(STEPS[step].title);

/**
 * The title, centred and large at first, then shrinking into its place in the header. Keyed
 * by step by the header, so each step's title arrives afresh — inside a DialogTitle that stays
 * mounted: remounting Radix's DialogTitle unlinks it from the dialog, which then keeps the first
 * step's name.
 */
function CentredTitle({ title }: { title: string }) {
  const reduce = useReducedMotion() ?? false;
  const [scope, animate] = useAnimate<HTMLSpanElement>();

  // A DOM measurement, then the animation from it, before the first paint: where the title sits,
  // so it can start in the middle and travel home. offset* ignore transforms — the dialog is still
  // zooming in when this runs. Measured against its offsetParent, the header's `relative` box —
  // not a ref from the header: a child's layout effect runs before its parent's ref is attached.
  // Started here, not through `animate` props: a keyframe target that arrives with the mount is
  // jumped to its end.
  useLayoutEffect(() => {
    const text = scope.current;
    const header = text?.offsetParent as HTMLElement | null;
    if (reduce || !text || !header || !text.offsetWidth) return;
    const dx = header.clientWidth / 2 - (text.offsetLeft + text.offsetWidth / 2);
    const dy = header.clientHeight / 2 - (text.offsetTop + text.offsetHeight / 2);
    const scale = Math.min(1.7, (header.clientWidth * 0.92) / text.offsetWidth);
    const settle = settleAt(title);
    const controls = animate(
      text,
      { x: [dx, dx, 0], y: [dy, dy, 0], scale: [scale, scale, 1] },
      { duration: settle, times: [0, (settle - TITLE_MOVE) / settle, 1], ease: ["linear", [0.65, 0, 0.35, 1]] },
    );
    return () => controls.stop();
  }, [reduce, title, animate, scope]);

  return (
    <span ref={scope} className="relative z-10 inline-block origin-center">
      <RisingText text={title} start={TITLE_AT} step={wordStep(title)} duration={WORD_RISE} />
    </span>
  );
}

/**
 * The header: the title, then the eyebrow and the explanation. Its own `relative` box rather than
 * Radix's DialogHeader — the title is measured against it. Not keyed by step itself (its
 * DialogTitle must stay mounted); its moving parts are.
 */
function StepHeader({ step }: { step: number }) {
  const reduce = useReducedMotion() ?? false;
  const { title, body } = STEPS[step];
  // The eyebrow and the explanation: a soft fade out of a slight blur — present, not a second show.
  const quiet = {
    initial: { opacity: 0, filter: reduce ? "blur(0px)" : "blur(3px)" },
    animate: { opacity: 1, filter: "blur(0px)" },
    transition: { delay: reduce ? 0 : settleAt(title) - 0.1, duration: reduce ? 0.15 : 0.5 },
  };

  return (
    <div className="relative space-y-1.5 text-left">
      <motion.p key={`eyebrow-${step}`} {...quiet} className="text-xs font-medium text-muted-foreground">
        How a board works · {step + 1} of {STEPS.length}
      </motion.p>
      <DialogTitle className="leading-tight">
        <CentredTitle key={step} title={title} />
      </DialogTitle>
      {/* Three lines' room whatever the step says, so the board doesn't jump between steps. */}
      <motion.div key={`body-${step}`} {...quiet}>
        <DialogDescription className="min-h-[3.75rem] leading-relaxed">{body}</DialogDescription>
      </motion.div>
    </div>
  );
}

// ── The board ──────────────────────────────────────────────────────────────────────────────

type Timing = { from: boolean; to: boolean; delay: number };
const SHOWN: Timing = { from: true, to: true, delay: 0 };
const HIDDEN: Timing = { from: false, to: false, delay: 0 };

/**
 * Step 1's Tiles, in the order they open (seconds after the board starts): two of A's, then one of
 * D's and one of C's — a player may open any Tile, not only down one Column — then A's last two,
 * quicker. A's in any order, too.
 */
const STEP1_OPENS: readonly (readonly [column: number, tile: number, at: number])[] = [
  [0, 2, 0.2],
  [0, 0, 0.65],
  [3, 1, 1.1],
  [2, 3, 1.55],
  [0, 3, 2.0],
  [0, 1, 2.3],
];
const openedInStep1 = (column: number, tile: number) => STEP1_OPENS.find(([c, t]) => c === column && t === tile);

/** Step 1, once A is open: the rest of the board blurs, A's curves draw, its solution lands, the note. */
const STEP1 = { focus: 2.9, curves: 3.4, curveStep: 0.15, curveDraw: 0.6, solution: 4.2, note: 4.5 };
/** Step 2: the rest of the Tiles, the solutions, the lines to the Final, the Final, its other spelling. */
const STEP2 = { lines: 1.6, final: 2.2, spelling: 2.8 };

function tileTiming(step: number, column: number, tile: number): Timing {
  const opened = openedInStep1(column, tile);
  if (step === 0) return opened ? { from: false, to: true, delay: opened[2] } : HIDDEN;
  if (opened) return SHOWN;
  return { from: false, to: true, delay: 0.3 + (column - 1) * 0.15 + tile * 0.05 };
}

function solutionTiming(step: number, column: number): Timing {
  if (column === 0) return step === 0 ? { from: false, to: true, delay: STEP1.solution } : SHOWN;
  return step === 0 ? HIDDEN : { from: false, to: true, delay: 1.0 + (column - 1) * 0.15 };
}

/** The motion props for a part that fades (and, unless reduced or `grow` is off, grows) in or out. */
function appear({ from, to, delay }: Timing, reduce: boolean, grow = true) {
  const hidden = { opacity: 0, scale: reduce || !grow ? 1 : 0.85 };
  const shown = { opacity: 1, scale: 1 };
  return {
    initial: from ? shown : hidden,
    animate: to ? shown : hidden,
    transition: { delay: reduce ? 0 : delay, duration: reduce ? 0.15 : 0.25 },
  };
}

/** A line that fades in at `delay`, for an SVG stretched to its box (a drawn one breaks up there). */
function FadeLine({ d, delay, reduce }: { d: string; delay: number; reduce: boolean }) {
  return (
    <motion.path
      d={d}
      vectorEffect="non-scaling-stroke"
      className="fill-none stroke-quiz-success"
      strokeWidth={1.5}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: reduce ? 0 : delay, duration: reduce ? 0.15 : 0.3 }}
    />
  );
}

/**
 * The board but Column A, blurred and dimmed for step 1's ending, sharp again in step 2. Step 1
 * starts sharp — the whole board is in play while Tiles open across it — and blurs once A's four
 * are open; step 2 starts blurred, where step 1 left it, and comes into focus.
 */
function focusProps(step: number, lead: number, reduce: boolean) {
  const out = { opacity: 0.35, filter: "blur(2px)" };
  const sharp = { opacity: 1, filter: "blur(0px)" };
  return step === 0
    ? { initial: sharp, animate: out, transition: { delay: reduce ? 0 : lead + STEP1.focus, duration: reduce ? 0.15 : 0.4 } }
    : { initial: out, animate: sharp, transition: { duration: reduce ? 0.15 : 0.4 } };
}

/** Where step 1's curves go, in the board's own pixels: from each of A's Tiles to A's solution. */
type CurveGeometry = { width: number; height: number; right: number; tiles: number[]; solution: number };

/**
 * Measures Column A inside the board — a DOM measurement, so an Effect — and again when the board
 * resizes. In pixels so the curves can be drawn (a path's length only means something
 * unstretched) and keep one even thickness at any width.
 */
function useColumnGeometry(
  gridRef: React.RefObject<HTMLDivElement | null>,
  columnRef: React.RefObject<HTMLDivElement | null>,
) {
  const [geometry, setGeometry] = useState<CurveGeometry | null>(null);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const column = columnRef.current;
    if (!grid || !column) return;
    const measure = () => {
      const rows = Array.from(column.children) as HTMLElement[];
      if (rows.length < 5 || !grid.clientWidth) return;
      // Offsets from the grid, the nearest positioned ancestor of the column and of its rows.
      const centre = (row: HTMLElement) => row.offsetTop + row.offsetHeight / 2;
      setGeometry({
        width: grid.clientWidth,
        height: grid.clientHeight,
        right: column.offsetLeft + column.offsetWidth,
        tiles: rows.slice(0, 4).map(centre),
        solution: centre(rows[4]),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [gridRef, columnRef]);
  return geometry;
}

/**
 * The sample board, played through for one step. Keyed by step by its parent, so entering a step
 * mounts it afresh and its animation runs from the start. Drawn, not recorded: it follows the
 * theme and the app font, fits a phone, and nothing has to be re-recorded when the builder changes.
 * Reduced motion: each part fades to its end state, without the travel or the wait.
 */
function SampleBoard({ step }: { step: number }) {
  const reduce = useReducedMotion() ?? false;
  // Every part of the board waits for the header's title to settle; the timings are from then.
  const lead = boardLead(step);
  const at = (t: Timing): Timing => ({ ...t, delay: t.delay + lead });
  const gridRef = useRef<HTMLDivElement>(null);
  const columnARef = useRef<HTMLDivElement>(null);
  const geometry = useColumnGeometry(gridRef, columnARef);
  const blur = focusProps(step, lead, reduce);
  const curveAt = (i: number) => (reduce ? 0 : lead + STEP1.curves + i * STEP1.curveStep);

  return (
    <div aria-hidden className="select-none">
      <div ref={gridRef} className="relative grid grid-cols-4 gap-1.5 sm:gap-2">
        {SAMPLE.map((column, c) => (
          <motion.div
            key={column.letter}
            ref={c === 0 ? columnARef : undefined}
            {...(c > 0 ? blur : {})}
            className="space-y-1 sm:space-y-1.5"
          >
            {column.tiles.map((word, t) => {
              const timing = at(tileTiming(step, c, t));
              // The closed face fades out as the open one grows in, on the same beat.
              const closed = appear({ ...timing, from: !timing.from, to: !timing.to }, reduce, false);
              return (
                <div key={word} className="relative h-7 sm:h-8">
                  {/* Closed: the play board's solid primary Tile. */}
                  <motion.div
                    {...closed}
                    className="absolute inset-0 rounded-md bg-primary shadow-[0_2px_0_0_hsl(var(--quiz-primary-dark))]"
                  />
                  {/* Open: the play board's faint primary, with its word. */}
                  <motion.div
                    {...appear(timing, reduce)}
                    className="absolute inset-0 flex items-center justify-center rounded-md border border-primary/40 bg-primary/20 px-0.5 text-[10px] font-semibold uppercase tracking-wide sm:text-xs"
                  >
                    {word}
                  </motion.div>
                </div>
              );
            })}
            {/* The solution: an empty dashed slot until it lands, then the builder's green. */}
            <div className="relative h-7 rounded-md border border-dashed border-border sm:h-8">
              <motion.div
                {...appear(at(solutionTiming(step, c)), reduce)}
                className="absolute -inset-px flex items-center justify-center rounded-md border border-quiz-success/60 bg-quiz-success/15 px-0.5 text-[10px] font-bold uppercase tracking-wide sm:text-xs"
              >
                {column.solution}
              </motion.div>
            </div>
          </motion.div>
        ))}

        {/* Step 1's ending: a curve drawn from each of A's Tiles to A's solution — they overlap,
            which is fine; together they say "these four meet here" without taking room — and an
            arrowhead where they meet. */}
        {step === 0 && geometry && (
          <svg
            viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            {geometry.tiles.map((y, i) => {
              const x = geometry.right + 3;
              const end = geometry.solution;
              // The further the Tile, the wider its curve, so they nest rather than pile up.
              const bulge = x + 14 + (end - y) * 0.22;
              return (
                <motion.path
                  key={y}
                  d={`M ${x} ${y} C ${bulge} ${y}, ${bulge} ${end}, ${x + 2} ${end}`}
                  className="fill-none stroke-quiz-success"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  initial={{ pathLength: reduce ? 1 : 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{
                    pathLength: { delay: curveAt(i), duration: reduce ? 0 : STEP1.curveDraw, ease: "easeInOut" },
                    opacity: { delay: curveAt(i), duration: 0.01 },
                  }}
                />
              );
            })}
            <motion.path
              d={`M ${geometry.right + 10} ${geometry.solution - 4} L ${geometry.right + 5} ${geometry.solution} L ${geometry.right + 10} ${geometry.solution + 4}`}
              className="fill-none stroke-quiz-success"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: reduce ? 0 : lead + STEP1.solution - 0.1, duration: 0.15 }}
            />
          </svg>
        )}
        {/* The note beside the curves, over the blurred columns that are only the backdrop now. */}
        {step === 0 && (
          <div className="absolute left-[38%] top-[45%] w-[58%] -translate-y-1/2">
            <motion.div
              {...appear({ from: false, to: true, delay: lead + STEP1.note }, reduce)}
              className="rounded-md border border-foreground bg-background px-2 py-1.5 text-center text-[11px] font-semibold leading-snug sm:text-xs"
            >
              The solution is the connection between these 4 tiles
            </motion.div>
          </div>
        )}
      </div>

      {/* Every column's solution leads to the Final: four lines meeting at its card. */}
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full overflow-visible">
        {step === 1 &&
          [12.5, 37.5, 62.5, 87.5].map((x, i) => (
            <FadeLine key={x} d={`M ${x} 0 L 50 24`} delay={lead + STEP2.lines + i * 0.1} reduce={reduce} />
          ))}
      </svg>

      {/* The Final, centred under the lines; its other spelling hangs off its right side so it
          doesn't push it off centre. Blurred with the rest of the board at the end of step 1. */}
      <motion.div {...blur} className="relative mx-auto h-8 w-28 sm:h-9 sm:w-36">
        <div className="absolute inset-0 rounded-md border border-dashed border-border">
          <motion.div
            {...appear(step === 1 ? { from: false, to: true, delay: lead + STEP2.final } : HIDDEN, reduce)}
            className="absolute -inset-px flex items-center justify-center rounded-md border border-quiz-success/60 bg-quiz-success/15 text-xs font-bold uppercase tracking-wide sm:text-sm"
          >
            {FINAL.solution}
          </motion.div>
        </div>
        {/* Another spelling the Final takes. Placed by a plain wrapper — the motion child's
            scale is an inline transform, which would replace a translate class. */}
        <div className="absolute inset-y-0 left-full ml-1.5 flex items-center sm:ml-2">
          <motion.div
            {...appear(step === 1 ? { from: false, to: true, delay: lead + STEP2.spelling } : HIDDEN, reduce)}
            className="whitespace-nowrap rounded-full border border-dashed border-quiz-success/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:text-xs"
          >
            or {FINAL.otherSpelling}
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}

/**
 * "How a board works", for an author new to the format (docs/quiz/associations.md §8.5): two
 * short steps over a sample board drawn in code — Tiles opening across the board, then Column A in
 * focus, a curve drawn from each of its Tiles to its solution; then the four solutions to the
 * Final, with another spelling. Not a spotlight tour over the builder: on a phone the Columns
 * stack, so a tour would point at things a screen away.
 *
 * Opens by itself on a new board until "Don't show again" is ticked; the help icon beside the
 * builder's title opens it any time. Closing without the box ticked shows it again next time —
 * closing isn't "I've got it".
 */
export function BoardExplainer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [step, setStep] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const last = step === STEPS.length - 1;

  // Each opening starts from step 1 with the box clear. Set while rendering when `open` turns
  // true (React's "adjusting state when a prop changes"), not on close — that would flash step 1
  // during the closing fade — and not in an Effect.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStep(0);
      setDontShowAgain(false);
    }
  }

  const close = () => {
    if (dontShowAgain) boardExplainerFlag.markSeen();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      {/* A larger zoom than a dialog's usual 95%, and a touch slower: this one arrives on its own,
          a beat after the page, so its arrival is the cue to look. p-4 on a phone keeps the footer
          on one line. */}
      <DialogContent className="p-4 data-[state=open]:zoom-in-75 data-[state=open]:duration-300 sm:max-w-md sm:p-6">
        <StepHeader step={step} />

        <SampleBoard key={step} step={step} />

        <div className="flex justify-center gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <span
              key={s.title}
              className={cn(
                "h-1.5 rounded-full transition-all duration-200 motion-reduce:transition-none",
                i === step ? "w-4 bg-primary" : "w-1.5 bg-foreground/25",
              )}
            />
          ))}
        </div>

        {/* One row: the box on the left, the buttons on the right — never wrapping, so the label is
            short and small. Back, then Next: a step-through reads left to right (CLAUDE.md's
            action-first order is for confirm dialogs). */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <label className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
            <Checkbox checked={dontShowAgain} onCheckedChange={(v) => setDontShowAgain(v === true)} />
            Don&apos;t show again
          </label>
          <div className="flex shrink-0 gap-2">
            {step > 0 && (
              <LiftedButton
                type="button"
                size="sm"
                className="flex items-center gap-2 border border-foreground/30 bg-background text-foreground"
                liftColor="muted"
                onClick={() => setStep(step - 1)}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </LiftedButton>
            )}
            {/* "Done", not "Start building": the longer label pushed the row onto two lines on a
                phone. */}
            <LiftedButton
              type="button"
              size="sm"
              className="flex items-center gap-2"
              onClick={() => (last ? close() : setStep(step + 1))}
            >
              {last ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {last ? "Done" : "Next"}
            </LiftedButton>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
