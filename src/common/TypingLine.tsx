import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/utils/cn";

/**
 * "Ben is typing" and three dots, or an empty row. Its row is always there, so the messages above
 * never move when it comes and goes. Not announced to screen readers: it changes every few seconds
 * and would talk over the messages.
 */
export const TypingLine = ({ text }: { text: string | null }) => (
  <div className="h-5 shrink-0 px-4 text-xs text-muted-foreground">
    <AnimatePresence>
      {text && (
        <motion.p
          className="flex items-baseline gap-1"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <span className="truncate">{text}</span>
          <TypingDots className="h-1 w-1" />
        </motion.p>
      )}
    </AnimatePresence>
  </div>
);

export const TypingDots = ({ className }: { className: string }) => (
  <span className="flex shrink-0 gap-0.5" aria-hidden="true">
    {[0, 150, 300].map((delay) => (
      <span
        key={delay}
        className={cn("rounded-full bg-current motion-safe:animate-bounce", className)}
        style={{ animationDelay: `${delay}ms` }}
      />
    ))}
  </span>
);
