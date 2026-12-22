import { motion } from "framer-motion";
import { Check, Clock, X } from "lucide-react";
import { cn } from "@/utils/cn";

const MARKS = {
  correct: { Icon: Check, fill: "bg-emerald-500" },
  incorrect: { Icon: X, fill: "bg-red-500" },
  timedOut: { Icon: Clock, fill: "bg-amber-500" },
};

/**
 * Right, wrong or out of time: one filled circle with a plain ✓, ✕ or clock in it. The same mark on
 * an answer and beside the verdict, and only one per answer — until 2026-12-22 a multiple-choice option
 * had two, a filled one on the left and an outlined one on the right, each a circle drawn inside a circle.
 *
 * Decoration to a screen reader: the verdict is said once, in words (`FeedbackDisplay`).
 */
export const AnswerMark = ({ kind, className }: { kind: keyof typeof MARKS; className?: string }) => {
  const { Icon, fill } = MARKS[kind];
  return (
    <motion.span
      aria-hidden="true"
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 18 }}
      className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white", fill, className)}
    >
      <Icon className="h-[62%] w-[62%]" strokeWidth={3} />
    </motion.span>
  );
};
