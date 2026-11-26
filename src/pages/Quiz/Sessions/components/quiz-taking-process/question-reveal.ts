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

/**
 * The pop (2026-11-26): from 16px below, up past its place by 5px, and back down onto it — the
 * same "comes up, settles down" as the question's words, quick. Keyframes rather than an
 * overshooting curve, so the rise and the settle each get their own ease: fast up, soft down.
 */
const POP_Y = [16, -5, 0];
const POP_TIMES = [0, 0.6, 1];
const POP_EASE = ["easeOut", "easeInOut"] as const;
const POP_DURATION = 0.34;

/**
 * An entrance for anything that pops into the question screen — the answers, the media, Submit,
 * the feedback and Next. `delay` is the moment it starts (the reveal plus its place in the
 * stagger). `scale` keeps the answers' hover/tap spring — it isn't part of the entrance.
 */
export const answerEntrance = (delay: number, scaleTransition?: Transition) => ({
  initial: { opacity: 0, y: POP_Y[0] },
  animate: { opacity: 1, y: POP_Y },
  transition: {
    opacity: { delay, duration: 0.18, ease: "easeOut" },
    y: { delay, duration: POP_DURATION, times: POP_TIMES, ease: POP_EASE },
    ...(scaleTransition ? { scale: scaleTransition } : {}),
  } satisfies Transition,
});

/** The answers' stagger: each one starts this long after the one before it. */
export const ANSWER_STAGGER = 0.06;

/**
 * When the last answer has settled — the moment the answers start taking clicks. Until then a
 * press could land on an answer still rising into place under the pointer (2026-11-26).
 */
export const answersSettledAt = (reveal: number, answerCount: number) =>
  reveal + POP_DURATION + Math.max(0, answerCount - 1) * ANSWER_STAGGER;
