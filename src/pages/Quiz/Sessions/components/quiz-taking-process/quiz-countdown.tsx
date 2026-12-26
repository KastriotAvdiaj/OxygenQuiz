import { useEffect, useRef, useState } from "react";
import { PresenceContext, motion } from "framer-motion";
import { CountdownDial } from "@/pages/Quiz/components/countdown-dial";
import { answerEntrance } from "./question-reveal";
import { cn } from "@/utils/cn";

const COUNT_FROM = 3;
/** "GO" gets a beat of its own before the question is asked for: on a fast connection the question
 *  lands at once, and it would never be seen. Before, not after — after, it would cost answer time. */
const GO_BEAT_MS = 600;

/**
 * 3-2-1 before a new quiz's first question, which used to appear with its clock already running.
 * `onDone` asks for the question, and "GO" stays up until it arrives, so there is no loading screen in
 * between; a slow one gets a line saying so. *Start now* is for whoever has seen it before.
 */
export const QuizCountdown = ({
  quizTitle,
  totalQuestions,
  onDone,
}: {
  quizTitle: string;
  totalQuestions?: number;
  onDone: () => void;
}) => {
  const [count, setCount] = useState(COUNT_FROM);
  // In a ref, so the timer depends on the count alone and a parent's re-render can't restart it.
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const timer =
      count === 0
        ? setTimeout(() => done.current(), GO_BEAT_MS)
        : setTimeout(() => setCount(count - 1), 1000);
    return () => clearTimeout(timer);
  }, [count]);

  const isGo = count === 0;

  return (
    // Out of the page's AnimatePresence: its `initial={false}` keeps the first screen still, and it
    // reaches every motion element inside for as long as that screen is up — no number springing in, no
    // ripple, and the "loading" line there at once instead of after its delay.
    <PresenceContext.Provider value={null}>
      <div className="flex w-full flex-col items-center justify-center gap-7 py-8 text-center">
        <motion.div {...answerEntrance(0)} className="max-w-xl space-y-3 px-2">
          {/* On the same solid edge as the numbers under it, thinner for its size. */}
          <h1 className="text-balance font-quiz text-2xl font-extrabold leading-tight tracking-wider text-primary [text-shadow:0_2px_0_var(--primary-edge)] sm:text-4xl sm:[text-shadow:0_3px_0_var(--primary-edge)]">{quizTitle}</h1>
          {/* Announced once: the numbers are for the eye. */}
          <p role="status" className="text-sm text-muted-foreground sm:text-base">
            {totalQuestions === 1 ? "Your question is coming up" : "First question coming up"}
            {!!totalQuestions && totalQuestions > 1 && ` · 1 of ${totalQuestions}`}
          </p>
        </motion.div>

        <CountdownDial value={count} from={COUNT_FROM} />

        <motion.div {...answerEntrance(0.3)} className="relative flex h-9 items-center justify-center">
          <button
            type="button"
            onClick={() => setCount(0)}
            disabled={isGo}
            className={cn(
              "cursor-pointer rounded-md px-3 py-2 text-sm font-medium text-muted-foreground underline-offset-4 transition-opacity duration-200 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              isGo && "pointer-events-none opacity-0"
            )}
          >
            Start now
          </button>
          {isGo && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.2, duration: 0.2 }}
              className="absolute whitespace-nowrap text-sm text-muted-foreground"
            >
              Loading the question…
            </motion.p>
          )}
        </motion.div>
      </div>
    </PresenceContext.Provider>
  );
};
