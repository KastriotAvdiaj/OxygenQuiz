import type { ReactNode } from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/utils/cn";
import type { AnswerState } from "./answer-state";

/** `--edge` is the side the option stands on, as under a `LiftedButton`. */
const FACES: Record<AnswerState, string> = {
  idle: "border-border bg-card text-foreground [--edge:color-mix(in_srgb,hsl(var(--lift-muted)),black_18%)] dark:border-foreground/15",
  selected: "border-primary bg-primary text-white [--edge:var(--primary-edge)]",
  correct: "border-emerald-700 bg-emerald-700 text-white [--edge:var(--color-emerald-900)]",
  wrongPick: "border-red-600 bg-red-600 text-white [--edge:var(--color-red-800)]",
  wrong:
    "border-red-500/30 bg-red-500/10 text-red-800/80 [--edge:color-mix(in_srgb,var(--color-red-500)_30%,hsl(var(--background)))] dark:text-red-200/70",
};

const MARKS: Record<AnswerState, string> = {
  idle: "border-foreground/30",
  selected: "border-white bg-white text-primary",
  correct: "border-white bg-white text-emerald-700",
  wrongPick: "border-white bg-white text-red-600",
  wrong: "border-red-500/50 text-red-600/80 dark:text-red-300/80",
};

/** The circle (a square when several can be picked): the choice, then a plain ✓ or ✕. One per answer. */
export const AnswerOptionMark = ({
  state,
  multi = false,
  className,
}: {
  state: AnswerState;
  multi?: boolean;
  className?: string;
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex h-6 w-6 shrink-0 items-center justify-center border-2 transition-colors duration-300 sm:h-7 sm:w-7",
      multi ? "rounded-md" : "rounded-full",
      MARKS[state],
      className
    )}
  >
    {state === "correct" || (state === "selected" && multi) ? (
      <Check className="h-4 w-4 animate-in zoom-in-50 motion-reduce:animate-none sm:h-5 sm:w-5" strokeWidth={3.5} />
    ) : state === "wrongPick" || state === "wrong" ? (
      <X className="h-4 w-4 animate-in zoom-in-50 motion-reduce:animate-none sm:h-5 sm:w-5" strokeWidth={3.5} />
    ) : state === "selected" ? (
      <span className="h-3 w-3 rounded-full bg-current sm:h-3.5 sm:w-3.5" />
    ) : null}
  </span>
);

/**
 * One answer to press, for multiple choice and True / False alike. It stands on an edge and goes down
 * when pressed, like every button here (2026-12-26); the question above it is flat, because it isn't
 * one.
 */
export const AnswerOption = ({
  state,
  disabled,
  onClick,
  compact = false,
  className,
  children,
}: {
  state: AnswerState;
  disabled: boolean;
  /** A sentence among the answers, or a picture above them: all step down a size, so they stay alike. */
  compact?: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) => (
  <button
    type="button"
    data-state={state}
    onClick={onClick}
    disabled={disabled}
    className={cn(
      "relative flex h-full w-full items-center gap-3 rounded-xl border-2 p-2.5 text-left text-base font-semibold leading-snug sm:min-h-[4.5rem] sm:gap-4 sm:p-4 sm:short:min-h-16 sm:short:py-3",
      "shadow-[0_4px_0_0_var(--edge)] transition-[transform,box-shadow,color,background-color,border-color] duration-200",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      !disabled &&
        "cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_6px_0_0_var(--edge)] active:translate-y-0.5 active:shadow-[0_2px_0_0_var(--edge)] active:duration-75 motion-reduce:transform-none",
      !disabled && state === "idle" && "hover:border-primary/50",
      compact ? "sm:text-xl sm:short:min-h-14 sm:short:py-2" : "sm:text-2xl",
      FACES[state],
      className
    )}
  >
    {children}
  </button>
);
