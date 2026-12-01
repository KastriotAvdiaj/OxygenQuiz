import { AnimatePresence, motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { cn } from "@/utils/cn";
import { panelsAt, POP_MS } from "../timing";

export type PanelState = "idle" | "selected" | "correct" | "incorrect" | "dimmed";

export interface SplitPanelOption {
  id: number;
  text: string;
}

interface SplitPanelsProps {
  options: SplitPanelOption[];
  /** How far into the entrance, in ms — one more panel every `POP_STEP_MS`. Past `SPLIT_MS`, all four. */
  elapsedMs: number;
  stateOf: (optionId: number) => PanelState;
  onPick?: (optionId: number) => void;
  disabled?: boolean;
  /** Shown where the four panels meet — the clock while answering, the verdict after. */
  center?: React.ReactNode;
  /** Pop in one by one (the entrance). Off, they are simply there — the result fades the whole
   *  grid back in instead. */
  popIn?: boolean;
}

/**
 * The four options over the frozen frame, one quarter of the video each — A B over C D, edge to
 * edge with no gaps, so together they are the picture's whole area. They pop up one at a time, A
 * to D, each settling where it stays (`panelsAt`): no gliding, no reflow, so what is on screen is
 * already where it will be read. Under reduced motion (`MotionConfig` in the quiz) the pop is a
 * fade.
 *
 * Colour (docs/quiz/what-happens-next-questions.md, "Colours") — this screen's deliberate
 * exception to the app's black, white and primary rule: red, green, yellow and blue, A to D, each
 * see-through so the frozen frame shows under it, the answer included. Shades of one colour read
 * as one block over a picture; four hues read as four choices.
 *
 * So the result can't be green-for-right, red-for-wrong — a panel may already be green or red.
 * Every panel keeps its colour; the correct one gets a white ring and a ✓, a wrong pick a ✕, and
 * the others fade back.
 */
const SHADE = [
  "bg-red-500/55",
  "bg-green-500/55",
  "bg-yellow-400/55",
  "bg-blue-500/55",
] as const;

const STATE_CLASS: Record<PanelState, string> = {
  idle: "",
  selected: "ring-4 ring-inset ring-white",
  correct: "ring-[6px] ring-inset ring-white",
  incorrect: "",
  dimmed: "opacity-30",
};

const LETTER = ["A", "B", "C", "D"] as const;

/** A pop: from a little small to its size, overshooting slightly as it lands. */
const POP = {
  initial: { opacity: 0, scale: 0.6 },
  animate: { opacity: 1, scale: 1 },
  transition: { duration: POP_MS / 1000, ease: [0.34, 1.56, 0.64, 1] },
} as const;

export function SplitPanels({ options, elapsedMs, stateOf, onPick, disabled = false, center, popIn = true }: SplitPanelsProps) {
  const shown = panelsAt(elapsedMs);

  return (
    <div className="absolute inset-0 grid grid-cols-2 grid-rows-2">
      {options.slice(0, 4).map((option, i) => {
        const state = stateOf(option.id);
        // Every cell is always there, so a panel that hasn't popped yet leaves its quarter of the
        // frame showing, and none moves when the next arrives.
        return (
          <div key={option.id} className="relative min-h-0 min-w-0">
            <AnimatePresence initial={popIn}>
              {i < shown && (
                <motion.button
                  key="panel"
                  type="button"
                  {...POP}
                  disabled={disabled || !onPick}
                  onClick={() => onPick?.(option.id)}
                  aria-pressed={state === "selected"}
                  className={cn(
                    "absolute inset-0 flex flex-col items-center justify-center gap-1 px-3 py-2 text-center text-white transition-[box-shadow,opacity] duration-200 sm:px-6",
                    "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ring",
                    "disabled:cursor-default",
                    SHADE[i],
                    STATE_CLASS[state],
                  )}
                >
                  <span className="text-xs font-bold opacity-90 [text-shadow:0_1px_2px_rgb(0_0_0/0.5)] sm:text-sm" aria-hidden="true">
                    {LETTER[i]}
                  </span>
                  <span className="font-quiz text-sm font-semibold leading-tight [text-shadow:0_1px_3px_rgb(0_0_0/0.7)] sm:text-xl">
                    {option.text}
                  </span>
                  {state === "selected" && (
                    <span className="text-[11px] font-medium opacity-90 sm:text-xs">Tap again to lock in</span>
                  )}
                  {state === "correct" && (
                    <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-white text-green-700 shadow">
                      <Check className="h-4 w-4" strokeWidth={3} aria-label="Correct" />
                    </span>
                  )}
                  {state === "incorrect" && (
                    <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-white text-red-600 shadow">
                      <X className="h-4 w-4" strokeWidth={3} aria-label="Your pick" />
                    </span>
                  )}
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        );
      })}
      {center && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-live="polite">
          {center}
        </div>
      )}
    </div>
  );
}
