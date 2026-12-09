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

const STEPS = [
  {
    title: "Four clues lead to each column's solution",
    body: "Players open the tiles in any order, one at a time, so every clue has to work on its own — no tile counts for more than another.",
  },
  {
    title: "The four solutions lead to the final",
    body: "Each column's solution is a clue to the final solution, which wins the board.",
  },
  {
    title: "Add the spellings players might type",
    body: "Other spellings are accepted too. And keep the final out of the title — players see it before they start.",
  },
] as const;

type Timing = { from: boolean; to: boolean; delay: number };

/**
 * How each part of the sample board moves in `step`: whether it starts shown (`from`), ends
 * shown (`to`), and when. Each step starts from where the one before ended, so stepping back
 * and forth replays only that step's part.
 */
function tileTiming(step: number, column: number, tile: number): Timing {
  if (column === 0) {
    if (step > 0) return { from: true, to: true, delay: 0 };
    return { from: false, to: true, delay: 0.3 + A_ORDER.indexOf(tile) * 0.5 };
  }
  if (step > 1) return { from: true, to: true, delay: 0 };
  if (step === 1) return { from: false, to: true, delay: 0.2 + (column - 1) * 0.15 + tile * 0.05 };
  return { from: false, to: false, delay: 0 };
}

function solutionTiming(step: number, column: number): Timing {
  if (column === 0) {
    if (step > 0) return { from: true, to: true, delay: 0 };
    return { from: false, to: true, delay: 2.4 };
  }
  if (step > 1) return { from: true, to: true, delay: 0 };
  if (step === 1) return { from: false, to: true, delay: 0.9 + (column - 1) * 0.15 };
  return { from: false, to: false, delay: 0 };
}

const linesTiming = (step: number): Timing =>
  step > 1 ? { from: true, to: true, delay: 0 } : { from: false, to: step === 1, delay: 1.5 };
const finalTiming = (step: number): Timing =>
  step > 1 ? { from: true, to: true, delay: 0 } : { from: false, to: step === 1, delay: 2.1 };
const spellingTiming = (step: number): Timing => ({ from: false, to: step === 2, delay: 0.4 });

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

/**
 * The sample board, played through for one step. Keyed by step by its parent, so entering a step
 * mounts it afresh and its animation runs from the start. Drawn, not recorded: it follows the
 * theme and the app font, fits a phone, and nothing has to be re-recorded when the builder changes.
 * Reduced motion: each part fades to its end state, without the travel or the wait.
 */
function SampleBoard({ step }: { step: number }) {
  const reduce = useReducedMotion() ?? false;
  const lines = linesTiming(step);

  return (
    <div aria-hidden className="select-none">
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
        {SAMPLE.map((column, c) => (
          <div key={column.letter} className="space-y-1 sm:space-y-1.5">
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
          </div>
        ))}
      </div>

      {/* Every column's solution leads to the final: four lines meeting at its card. */}
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full overflow-visible">
        {/* Faded in one after another, not drawn: the SVG stretches to the board's width, and a
            drawn (dashed) line breaks up when its box is stretched. */}
        {[12.5, 37.5, 62.5, 87.5].map((x, i) => (
          <motion.path
            key={x}
            d={`M ${x} 0 L 50 24`}
            vectorEffect="non-scaling-stroke"
            className="fill-none stroke-quiz-success"
            strokeWidth={1.5}
            initial={{ opacity: lines.from ? 1 : 0 }}
            animate={{ opacity: lines.to ? 1 : 0 }}
            transition={{ delay: reduce ? 0 : lines.delay + i * 0.1, duration: reduce ? 0.15 : 0.3 }}
          />
        ))}
      </svg>

      {/* The final, centred under the lines; its other spelling hangs off its right side so it
          doesn't push it off centre. */}
      <div className="relative mx-auto h-8 w-28 sm:h-9 sm:w-36">
        <div className="absolute inset-0 rounded-md border border-dashed border-border">
          <motion.div
            {...appear(finalTiming(step), reduce)}
            className="absolute -inset-px flex items-center justify-center rounded-md border border-quiz-success/60 bg-quiz-success/15 text-xs font-bold uppercase tracking-wide sm:text-sm"
          >
            {FINAL.solution}
          </motion.div>
        </div>
        {/* Step 3: another spelling the final takes. Placed by a plain wrapper — the motion
            child's scale is an inline transform, which would replace a translate class. */}
        <div className="absolute inset-y-0 left-full ml-1.5 flex items-center sm:ml-2">
          <motion.div
            {...appear(spellingTiming(step), reduce)}
            className="whitespace-nowrap rounded-full border border-dashed border-quiz-success/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:text-xs"
          >
            or {FINAL.otherSpelling}
          </motion.div>
        </div>
      </div>
    </div>
  );
}

/**
 * "How a board works", for an author new to the format (docs/quiz/associations.md §8.5): three
 * short steps over a sample board drawn in code — Tiles to a Column's solution, the four
 * solutions to the Final, then other spellings and the title. Not a spotlight tour over the
 * builder: on a phone the Columns stack, so a tour would point at things a screen away.
 *
 * Opens by itself on a new board until "Don't show this again" is ticked; the builder's
 * "How boards work" button opens it any time. Closing without the box ticked shows it again next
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
          {/* Two lines' room whatever the step says, so the board doesn't jump between steps. */}
          <DialogDescription className="min-h-[2.5rem] leading-relaxed">{STEPS[step].body}</DialogDescription>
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
