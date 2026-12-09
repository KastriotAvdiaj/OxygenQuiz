import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

/** Column A's Tiles open out of order in step 1: a player may open any Tile first. */
const A_ORDER = [2, 0, 3, 1];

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

type Timing = { from: boolean; to: boolean; delay: number };
const SHOWN: Timing = { from: true, to: true, delay: 0 };
const HIDDEN: Timing = { from: false, to: false, delay: 0 };

/**
 * When each part of the sample board appears in `step`: whether it starts shown (`from`), ends
 * shown (`to`), and after how long. Step 2 starts where step 1 ended, so going back and forth
 * replays only that step's part.
 */
function tileTiming(step: number, column: number, tile: number): Timing {
  if (column === 0) return step === 0 ? { from: false, to: true, delay: 0.3 + A_ORDER.indexOf(tile) * 0.45 } : SHOWN;
  return step === 0 ? HIDDEN : { from: false, to: true, delay: 0.3 + (column - 1) * 0.15 + tile * 0.05 };
}

function solutionTiming(step: number, column: number): Timing {
  if (column === 0) return step === 0 ? { from: false, to: true, delay: 2.9 } : SHOWN;
  return step === 0 ? HIDDEN : { from: false, to: true, delay: 1.0 + (column - 1) * 0.15 };
}

/** Step 1's "what do they have in common?": the lines in, the question, the line out to the solution. */
const CONNECT = { linesIn: 2.0, question: 2.1, lineOut: 2.6 };
/** Step 2: the solutions to the Final, the Final, then its other spelling. */
const FINALE = { lines: 1.6, final: 2.2, spelling: 2.8 };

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

/** A line that fades in at `delay` — faded, not drawn: its SVG stretches, and a drawn line breaks up. */
function Line({ d, delay, reduce, className }: { d: string; delay: number; reduce: boolean; className: string }) {
  return (
    <motion.path
      d={d}
      vectorEffect="non-scaling-stroke"
      className={cn("fill-none", className)}
      strokeWidth={1.5}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: reduce ? 0 : delay, duration: reduce ? 0.15 : 0.3 }}
    />
  );
}

/**
 * Step 1's focus: the board around Column A blurred and dimmed, A sharp. Animated between steps,
 * so going on to step 2 brings the rest of the board into focus rather than swapping it in.
 */
function focusProps(step: number, reduce: boolean, blurred: boolean) {
  const out = { opacity: 0.35, filter: "blur(2px)" };
  const sharp = { opacity: 1, filter: "blur(0px)" };
  return {
    // Blurred parts mount blurred in both steps: in step 2 they then come into focus.
    initial: blurred ? out : sharp,
    animate: blurred && step === 0 ? out : sharp,
    transition: { duration: reduce ? 0.15 : 0.4 },
  };
}

/**
 * The sample board, played through for one step. Keyed by step by its parent, so entering a step
 * mounts it afresh and its animation runs from the start. Drawn, not recorded: it follows the
 * theme and the app font, fits a phone, and nothing has to be re-recorded when the builder changes.
 * Reduced motion: each part fades to its end state, without the travel or the wait.
 */
function SampleBoard({ step }: { step: number }) {
  const reduce = useReducedMotion() ?? false;

  return (
    <div aria-hidden className="select-none">
      <div className="relative">
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {SAMPLE.map((column, c) => (
            <motion.div
              key={column.letter}
              {...focusProps(step, reduce, c > 0)}
              className="space-y-1 sm:space-y-1.5"
            >
              {column.tiles.map((word, t) => {
                const timing = tileTiming(step, c, t);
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
                  {...appear(solutionTiming(step, c), reduce)}
                  className="absolute -inset-px flex items-center justify-center rounded-md border border-quiz-success/60 bg-quiz-success/15 px-0.5 text-[10px] font-bold uppercase tracking-wide sm:text-xs"
                >
                  {column.solution}
                </motion.div>
              </div>
            </motion.div>
          ))}
        </div>

        {/* Step 1: each of A's Tiles into one question, and the question down to A's solution —
            drawn over the blurred columns, which are only the backdrop here. Percentages of the
            grid: four Tile rows and the solution row, one fifth each; Column A ends near 24%. */}
        {step === 0 && (
          <>
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              {[10, 30, 50, 70].map((y, i) => (
                <Line
                  key={y}
                  d={`M 24 ${y} L 33 40`}
                  delay={CONNECT.linesIn + i * 0.08}
                  reduce={reduce}
                  className="stroke-foreground/50"
                />
              ))}
              <Line d="M 40 49 L 24 90" delay={CONNECT.lineOut} reduce={reduce} className="stroke-quiz-success" />
            </svg>
            <div className="absolute left-[33%] top-[40%] w-[58%] -translate-y-1/2">
              <motion.div
                {...appear({ from: false, to: true, delay: CONNECT.question }, reduce)}
                className="rounded-md border border-foreground bg-background px-2 py-1.5 text-center text-[11px] font-semibold leading-snug sm:text-xs"
              >
                What do all four have in common?
              </motion.div>
            </div>
          </>
        )}
      </div>

      {/* Every column's solution leads to the Final: four lines meeting at its card. */}
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full overflow-visible">
        {step === 1 &&
          [12.5, 37.5, 62.5, 87.5].map((x, i) => (
            <Line
              key={x}
              d={`M ${x} 0 L 50 24`}
              delay={FINALE.lines + i * 0.1}
              reduce={reduce}
              className="stroke-quiz-success"
            />
          ))}
      </svg>

      {/* The Final, centred under the lines; its other spelling hangs off its right side so it
          doesn't push it off centre. Blurred with the rest of the board in step 1. */}
      <motion.div {...focusProps(step, reduce, true)} className="relative mx-auto h-8 w-28 sm:h-9 sm:w-36">
        <div className="absolute inset-0 rounded-md border border-dashed border-border">
          <motion.div
            {...appear(step === 1 ? { from: false, to: true, delay: FINALE.final } : HIDDEN, reduce)}
            className="absolute -inset-px flex items-center justify-center rounded-md border border-quiz-success/60 bg-quiz-success/15 text-xs font-bold uppercase tracking-wide sm:text-sm"
          >
            {FINAL.solution}
          </motion.div>
        </div>
        {/* Another spelling the Final takes. Placed by a plain wrapper — the motion child's
            scale is an inline transform, which would replace a translate class. */}
        <div className="absolute inset-y-0 left-full ml-1.5 flex items-center sm:ml-2">
          <motion.div
            {...appear(step === 1 ? { from: false, to: true, delay: FINALE.spelling } : HIDDEN, reduce)}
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
 * short steps over a sample board drawn in code — Column A in focus, its Tiles meeting in what
 * they have in common, which is its solution; then the four solutions to the Final, with another
 * spelling. Not a spotlight tour over the builder: on a phone the Columns stack, so a tour would
 * point at things a screen away.
 *
 * Opens by itself on a new board until "Don't show this again" is ticked; the help icon beside
 * the builder's title opens it any time. Closing without the box ticked shows it again next
 * time — closing isn't "I've got it".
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            How a board works · {step + 1} of {STEPS.length}
          </p>
          <DialogTitle className="leading-tight">{STEPS[step].title}</DialogTitle>
          {/* Three lines' room whatever the step says, so the board doesn't jump between steps. */}
          <DialogDescription className="min-h-[3.75rem] leading-relaxed">{STEPS[step].body}</DialogDescription>
        </DialogHeader>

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

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox checked={dontShowAgain} onCheckedChange={(v) => setDontShowAgain(v === true)} />
          Don&apos;t show this again
        </label>

        {/* Back, then Next: a step-through reads left to right (CLAUDE.md's action-first order is
            for confirm dialogs). Stacked on a phone, the footer reverses, so Next is on top. */}
        <DialogFooter className="pt-1">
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
            {last ? "Start building" : "Next"}
          </LiftedButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
