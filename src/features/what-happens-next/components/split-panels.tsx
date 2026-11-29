import { AnimatePresence, motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { cn } from "@/utils/cn";
import { panelsAt } from "../timing";

export type PanelState = "idle" | "selected" | "correct" | "incorrect" | "dimmed";

export interface SplitPanelOption {
  id: number;
  text: string;
}

interface SplitPanelsProps {
  options: SplitPanelOption[];
  /** How far into the split, in ms — drives 2 → 3 → 4 panels. Past `SPLIT_MS`, all four. */
  elapsedMs: number;
  stateOf: (optionId: number) => PanelState;
  onPick?: (optionId: number) => void;
  disabled?: boolean;
}

/**
 * The four options as panels over the frozen frame. The screen splits in two, then three, then
 * the fourth arrives — a CSS grid whose areas change, each panel gliding to its place (framer's
 * `layout`). Under reduced motion `MotionConfig` drops the travel and the panels simply appear.
 *
 * Colour (docs/quiz/what-happens-next-questions.md, "Colours"): four shades of the primary
 * colour and black, told apart by shade and an A–D letter — the app's black, white and primary
 * rule holds. A result is the loud state: the correct panel and a wrong pick get the same green
 * and red as every other question's feedback.
 */
const AREAS: Record<2 | 3 | 4, string> = {
  2: `"a b" "a b"`,
  3: `"a b" "a c"`,
  4: `"a b" "d c"`,
};

const SHADE = [
  "bg-primary/90 text-primary-foreground",
  "bg-primary/70 text-primary-foreground",
  "bg-primary/50 text-primary-foreground",
  "bg-foreground/75 text-background",
] as const;

const STATE_CLASS: Record<PanelState, string> = {
  idle: "",
  selected: "ring-4 ring-inset ring-background",
  correct: "bg-green-600 text-white ring-4 ring-inset ring-green-300",
  incorrect: "bg-red-600 text-white ring-4 ring-inset ring-red-300",
  dimmed: "opacity-40",
};

const LETTER = ["A", "B", "C", "D"] as const;
const AREA = ["a", "b", "c", "d"] as const;

export function SplitPanels({ options, elapsedMs, stateOf, onPick, disabled = false }: SplitPanelsProps) {
  const count = panelsAt(elapsedMs);
  const shown = options.slice(0, count);

  return (
    <div
      className="absolute inset-0 grid gap-1 p-1 sm:gap-1.5 sm:p-1.5"
      style={{ gridTemplateAreas: AREAS[count], gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr" }}
    >
      <AnimatePresence initial={false}>
        {shown.map((option, i) => {
          const state = stateOf(option.id);
          return (
            <motion.button
              key={option.id}
              type="button"
              layout
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              style={{ gridArea: AREA[i] }}
              disabled={disabled || !onPick}
              onClick={() => onPick?.(option.id)}
              aria-pressed={state === "selected"}
              className={cn(
                "relative flex min-h-0 flex-col items-center justify-center gap-1 rounded-lg px-2 py-2 text-center backdrop-blur-[2px] transition-[box-shadow,opacity,background-color] duration-200 sm:px-4",
                "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ring",
                "disabled:cursor-default",
                SHADE[i],
                STATE_CLASS[state],
              )}
            >
              <span className="text-xs font-bold opacity-80 sm:text-sm" aria-hidden="true">
                {LETTER[i]}
              </span>
              <span className="font-quiz text-sm font-semibold leading-tight [text-shadow:0_1px_2px_rgb(0_0_0/0.35)] sm:text-lg">
                {option.text}
              </span>
              {state === "correct" && <Check className="absolute right-2 top-2 h-5 w-5" aria-label="Correct" />}
              {state === "incorrect" && <X className="absolute right-2 top-2 h-5 w-5" aria-label="Your pick" />}
            </motion.button>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
