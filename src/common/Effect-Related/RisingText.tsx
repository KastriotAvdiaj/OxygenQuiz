import { useMemo, type CSSProperties } from "react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

/**
 * Text that arrives word by word, each word rising into its place from below and to the left
 * (2026-11-26, the question text in a quiz). A word starts half an em to the left and one em
 * lower than where it sits, faded out, and settles at its own origin — so the line builds from left
 * to right the way it is read, like typing, but a word at a time.
 *
 * In place of the reactbits `TextType` this folder had until 2026-07-19, which typed by adding a
 * character to React state on a timer: a re-render per character, the text reflowing as it grew
 * and the card changing height under the player. Here the whole text is laid out from the first
 * frame, every word in its final place, and each runs its own CSS animation on its own delay
 * (`rise-word` in global.css). Nothing re-renders, nothing reflows, and it runs on the compositor.
 * Offsets are in `em`, so they scale with the text.
 *
 * Timing is the caller's: `start` (seconds) before the first word, `step` between words,
 * `duration` for each word's rise. Screen readers — and anything that finds the text by its
 * words — get an `sr-only` copy at once; the animated words are `aria-hidden`. Under reduced
 * motion it is plain text.
 */
export function RisingText({
  text,
  start = 0,
  step,
  duration,
  className,
}: {
  text: string;
  start?: number;
  step: number;
  duration: number;
  className?: string;
}) {
  const reduceMotion = usePrefersReducedMotion();
  // Words and the whitespace between them, in order; only the words animate.
  const parts = useMemo(() => text.split(/(\s+)/).filter(Boolean), [text]);

  if (reduceMotion) return <span className={className}>{text}</span>;

  let wordIndex = 0;
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {parts.map((part, index) => {
          if (/^\s+$/.test(part)) return part;
          const delay = start + wordIndex++ * step;
          return (
            <span
              key={index}
              className="rise-word"
              style={
                {
                  animationDelay: `${delay.toFixed(3)}s`,
                  animationDuration: `${duration}s`,
                } as CSSProperties
              }
            >
              {part}
            </span>
          );
        })}
      </span>
    </span>
  );
}
