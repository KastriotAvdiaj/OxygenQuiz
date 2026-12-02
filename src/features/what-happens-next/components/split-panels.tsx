import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/utils/cn";
import { panelsAt, POP_MS } from "../timing";
import { OPTION_COLOURS, OPTION_LETTERS } from "../option-colours";

export type PanelState = "idle" | "selected";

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
  /** Shown where the four panels meet — the clock. */
  center?: React.ReactNode;
  /** The stage is the whole page, so the text can be larger (`PANEL_TEXT`). */
  fullScreen?: boolean;
}

/**
 * The four options over the frozen frame, one quarter of the video each — A B over C D, edge to
 * edge with no gaps, so together they are the picture's whole area. They pop up one at a time, A
 * to D, each settling where it stays (`panelsAt`): no gliding, no reflow, so what is on screen is
 * already where it will be read. Under reduced motion (`MotionConfig` in the quiz) the pop is a
 * fade.
 *
 * Colour (docs/quiz/what-happens-next-questions.md, "Colours") — this screen's deliberate
 * exception to the app's black, white and primary rule: red, green, yellow and blue, A to D
 * (`option-colours.ts`), each see-through so the frozen frame shows under it. Shades of one colour
 * read as one block over a picture; four hues read as four choices. The panels leave at the
 * answer; the answer comes back on its own, in its colour (`AnswerReveal`).
 */
const STATE_CLASS: Record<PanelState, string> = {
  idle: "",
  selected: "ring-4 ring-inset ring-white",
};

/** A pop: from a little small to its size, overshooting slightly as it lands. */
const POP = {
  initial: { opacity: 0, scale: 0.6 },
  animate: { opacity: 1, scale: 1 },
  transition: { duration: POP_MS / 1000, ease: [0.34, 1.56, 0.64, 1] },
} as const;

/**
 * The panels' type, by layout: each panel is a quarter of the stage, so the text grows with it —
 * the card-size box (a mixed quiz) tops out sooner than a full-screen stage. Shared with the answer
 * reveal, which is one of these panels moved to the middle. Complete literals (Tailwind JIT).
 */
export const PANEL_TEXT = {
  card: { letter: "text-xs sm:text-sm", text: "text-base sm:text-2xl" },
  fullScreen: { letter: "text-sm sm:text-base lg:text-lg", text: "text-lg sm:text-3xl lg:text-4xl" },
} as const;

export function SplitPanels({ options, elapsedMs, stateOf, onPick, disabled = false, center, fullScreen = false }: SplitPanelsProps) {
  const shown = panelsAt(elapsedMs);

  return (
    <div className="absolute inset-0 grid grid-cols-2 grid-rows-2">
      {options.slice(0, 4).map((option, i) => {
        const state = stateOf(option.id);
        const size = fullScreen ? "fullScreen" : "card";
        // Every cell is always there, so a panel that hasn't popped yet leaves its quarter of the
        // frame showing, and none moves when the next arrives.
        return (
          <div key={option.id} className="relative min-h-0 min-w-0">
            <AnimatePresence initial>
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
                    OPTION_COLOURS[i].panel,
                    STATE_CLASS[state],
                  )}
                >
                  <span className={cn(PANEL_TEXT[size].letter, "font-bold opacity-90 [text-shadow:0_1px_2px_rgb(0_0_0/0.5)]")} aria-hidden="true">
                    {OPTION_LETTERS[i]}
                  </span>
                  <span className={cn(PANEL_TEXT[size].text, "break-words font-quiz font-semibold leading-tight [text-shadow:0_1px_3px_rgb(0_0_0/0.7)]")}>
                    {option.text}
                  </span>
                  {state === "selected" && (
                    <span className="text-xs font-medium opacity-90 sm:text-sm">Tap again to lock in</span>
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
