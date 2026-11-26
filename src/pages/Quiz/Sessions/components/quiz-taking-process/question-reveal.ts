import type { Transition } from "framer-motion";

/**
 * How a question arrives (docs/quiz/quiz-playing-architecture.md, "How a question arrives"):
 * the card's background, then its text rising in word by word, then everything you answer with
 * popping up.
 * The timings live here so `QuestionDisplay` and the answer components agree on them.
 */

/** When the text starts rising in: once the card behind it has mostly settled. */
export const TYPE_START = 0.18;

/** The longest the words may take to start, whatever their number — smooth, never slow. */
const TYPE_MAX = 0.7;
/** A word's step for short questions; long ones step faster to stay under TYPE_MAX. */
const WORD_STEP = 0.07;
/** How long one word takes to rise into place once its turn comes. */
export const WORD_RISE = 0.42;

/** Words in a question text, as RisingText counts them. */
export const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** The delay between one word starting and the next, for this text. */
export const wordStep = (text: string) => {
  const n = wordCount(text);
  return n <= 1 ? 0 : Math.min(WORD_STEP, TYPE_MAX / n);
};

/** Seconds from the first word starting to the last one settled. */
export const typingDuration = (text: string) =>
  wordStep(text) * Math.max(0, wordCount(text) - 1) + WORD_RISE;

/**
 * When the answers start popping up: as the text finishes — a beat before its last word has
 * fully settled, so the two read as one movement rather than a wait.
 */
export const revealAfterTyping = (text: string) => TYPE_START + typingDuration(text) - 0.12;

/** A slight overshoot, so an answer pops into place rather than sliding. */
const POP = [0.34, 1.4, 0.64, 1] as const;

/**
 * An answer's entrance: up from a few pixels below, with a little pop. `delay` is the moment it
 * starts (the reveal plus its place in the stagger). `scale` keeps the hover/tap spring — it isn't
 * part of the entrance.
 */
export const answerEntrance = (delay: number, scaleTransition?: Transition) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: {
    opacity: { delay, duration: 0.22, ease: "easeOut" },
    y: { delay, duration: 0.38, ease: POP },
    ...(scaleTransition ? { scale: scaleTransition } : {}),
  } satisfies Transition,
});
