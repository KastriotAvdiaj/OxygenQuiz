import { AnimatePresence, motion } from "framer-motion";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

const RADIUS = 46;
/** Where the dots of the "GO" burst fly: evenly round the ring, every other one a little further. */
const BURST = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * 2 * Math.PI;
  const reach = i % 2 ? 150 : 128;
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
});

/**
 * The 3-2-1 before play starts: single-player's first question and a multiplayer match's. 0 is "GO".
 *
 * One movement per beat, all on the beat: the ring clicks round by a third, the number springs in on a
 * solid edge like a `LiftedButton`'s, and a ripple leaves the ring. "GO" turns it green and throws a few
 * dots. Nothing moves between beats, and nothing loops (docs/development/motion.md). Under reduced motion
 * the numbers and the ring change in place.
 *
 * Decoration to a screen reader: the caller says what is coming, once.
 */
export const CountdownDial = ({ value, from = 3 }: { value: number; from?: number }) => {
  const reduceMotion = usePrefersReducedMotion();
  const isGo = value <= 0;
  const beat = isGo ? "go" : value;
  const filled = isGo ? 1 : Math.min(1, (from - value + 1) / from);

  return (
    <div aria-hidden="true" className="relative flex h-48 w-48 items-center justify-center sm:h-56 sm:w-56">
      {!reduceMotion && (
        <motion.span
          key={`ripple-${beat}`}
          className={`absolute inset-0 rounded-full border-4 ${isGo ? "border-emerald-500" : "border-primary"}`}
          initial={{ scale: 0.92, opacity: 0.45 }}
          animate={{ scale: isGo ? 1.6 : 1.3, opacity: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      )}

      {isGo &&
        !reduceMotion &&
        BURST.map((to, i) => (
          <motion.span
            key={i}
            className={`absolute h-2.5 w-2.5 rounded-full ${i % 2 ? "bg-primary" : "bg-emerald-500"}`}
            initial={{ x: to.x * 0.6, y: to.y * 0.6, scale: 1, opacity: 1 }}
            animate={{ x: to.x, y: to.y, scale: 0.3, opacity: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        ))}

      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="5" className="stroke-foreground/10" />
        <motion.circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          className={`transition-colors duration-200 ${isGo ? "stroke-emerald-500" : "stroke-primary"}`}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: filled }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.5, ease: [0.34, 1.3, 0.64, 1] }}
        />
      </svg>

      <AnimatePresence initial={!reduceMotion}>
        <motion.span
          key={beat}
          className={`absolute font-quiz font-extrabold leading-none tabular-nums ${
            isGo
              ? "text-7xl text-emerald-500 [text-shadow:0_5px_0_var(--color-emerald-700)] sm:text-8xl"
              : "text-8xl text-primary [text-shadow:0_5px_0_var(--primary-edge)] sm:text-9xl"
          }`}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.4, rotate: -14 }}
          animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, rotate: 0 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, scale: 1.5, transition: { duration: 0.18, ease: "easeIn" } }
          }
          transition={
            reduceMotion
              ? { duration: 0 }
              : { type: "spring", stiffness: 420, damping: 17, opacity: { duration: 0.12 } }
          }
        >
          {isGo ? "GO" : value}
        </motion.span>
      </AnimatePresence>
    </div>
  );
};
