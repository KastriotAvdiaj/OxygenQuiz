import { useEffect } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";

/**
 * A number that counts up from 0 to `value` — the results page's score (results-motion.ts).
 * framer-motion drives the text directly, so the count costs no React renders. Screen readers get
 * the final value only; the counting digits are hidden from them.
 */
export function CountUp({
  value,
  play,
  delay = 0,
  duration = 0.8,
  format = (n: number) => n.toLocaleString(),
}: {
  value: number;
  /** False: show `value` at once (reduced motion, or the entrance already seen). */
  play: boolean;
  delay?: number;
  duration?: number;
  format?: (n: number) => string;
}) {
  const count = useMotionValue(play ? 0 : value);
  const text = useTransform(count, (n) => format(Math.round(n)));

  // The animation frame loop is the outside system here.
  useEffect(() => {
    if (!play) {
      count.set(value);
      return;
    }
    const controls = animate(count, value, { delay, duration, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [count, value, play, delay, duration]);

  return (
    <>
      <motion.span aria-hidden="true">{text}</motion.span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
