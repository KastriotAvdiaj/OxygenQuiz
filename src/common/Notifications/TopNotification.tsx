import { useEffect, useRef, useState } from "react";
import { Info, CircleX, CircleCheck, X, Timer } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useMediaQuery } from "@/hooks/use-media-query";

const icons = {
  info: <Info className="size-5" aria-hidden="true" />,
  success: <CircleCheck className="size-5" aria-hidden="true" />,
  warning: <Timer className="size-5" aria-hidden="true" />,
  error: <CircleX className="size-5" aria-hidden="true" />,
};


/**
 * Each type is one colour carried through the whole toast: a tinted surface, a hairline
 * border and a filled icon badge in that colour — so "Time's Up" reads as
 * amber before a word of it is read (the coloured-status toast of Sonner's richColors and Radix).
 * The surface is a tint, not a solid fill: solid amber under white text fails contrast in dark
 * mode. Opaque, because the toast sits over the question. Full literals (CLAUDE.md, Styling).
 */
const styles = {
  info: {
    surface: "bg-blue-50 dark:bg-blue-950",
    border: "border-blue-400 dark:border-blue-500/70",
    badge: "bg-blue-500 text-white",
  },
  success: {
    surface: "bg-emerald-50 dark:bg-emerald-950",
    border: "border-emerald-400 dark:border-emerald-500/70",
    badge: "bg-emerald-500 text-white",
  },
  warning: {
    surface: "bg-amber-50 dark:bg-amber-950",
    border: "border-amber-400 dark:border-amber-500/70",
    badge: "bg-amber-500 text-white",
  },
  error: {
    surface: "bg-red-50 dark:bg-red-950",
    border: "border-red-400 dark:border-red-500/70",
    badge: "bg-red-500 text-white",
  },
};

/** How long a toast stays once let go, however little time it had left. */
const MIN_AFTER_HOLD_MS = 1000;

export type TopNotificationProps = {
  notification: {
    id: string;
    type: keyof typeof icons;
    title: string;
    message?: string;
  };
  onDismiss: (id: string) => void;
  timeout?: number;
};

export const TopNotification = ({
  notification: { id, type, title, message },
  onDismiss,
  timeout = 5000,
}: TopNotificationProps) => {
  const [visible, setVisible] = useState(true);
  // Under the pointer, or holding the keyboard's focus: someone is reading it or going for the ✕.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const remaining = useRef(timeout);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const style = styles[type];

  // No countdown line (removed 2026-12-22): inside the border it read as a second, broken one, and it
  // moved beside a question that has a timer of its own. Holding the toast open says more than a line
  // warning that it is about to go. It resumes with the time it had left, and never under a second,
  // so it doesn't vanish the moment the pointer leaves.
  useEffect(() => {
    if (held) return;
    const startedAt = Date.now();
    const timer = setTimeout(() => setVisible(false), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(MIN_AFTER_HOLD_MS, remaining.current - (Date.now() - startedAt));
    };
  }, [held]);

  return (
    // Same fix as Notification.tsx: onAnimationComplete receives the definition object, so the
    // old `definition === "exit"` never matched and this toast leaked into the store too.
    <AnimatePresence onExitComplete={() => onDismiss(id)}>
      {visible && (
        <motion.div
          className="pointer-events-auto"
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          initial={{ opacity: 0, y: -30, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          // pointerEvents in the exit target, for the same reason as Notification.tsx: the
          // retained node keeps whatever className it last rendered with, so an invisible toast
          // goes on swallowing clicks unless the exit itself turns it off.
          exit={{ opacity: 0, y: -20, scale: 0.95, pointerEvents: "none" }}
          transition={{
            type: "spring",
            stiffness: 400,
            damping: 25,
          }}
        >
          <div
            className={`
              relative overflow-hidden rounded-2xl border ${style.border}
              ${style.surface} font-quiz
              px-4 py-3.5 shadow-xl
              min-w-[280px] max-w-[420px]
            `}
            role="alert"
            aria-label={title}
          >
            {/* One sweep of light as it arrives. It ran for as long as the toast did until 2026-12-22. */}
            {!reduceMotion && (
              <motion.div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-transparent via-white to-transparent opacity-10"
                initial={{ x: "-100%" }}
                animate={{ x: "100%" }}
                transition={{ duration: 1.1, delay: 0.15, ease: "easeInOut" }}
              />
            )}

            <div className="relative flex items-center gap-3">
              {/* Icon with pulse effect */}
              <motion.div
                className={`flex size-8 flex-shrink-0 items-center justify-center rounded-full ${style.badge}`}
                animate={reduceMotion ? undefined : { scale: [1, 1.15, 1] }}
                transition={{
                  duration: 1.5,
                  repeat: 1,
                  ease: "easeInOut",
                }}
              >
                {icons[type]}
              </motion.div>

              {/* Content */}
              <div className="flex flex-col min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold leading-tight text-foreground">
                    {title}
                  </span>
                </div>
                {message && (
                  <span className="text-xs text-foreground/80 mt-0.5 leading-snug">
                    {message}
                  </span>
                )}
              </div>

              {/* Dismiss button */}
              <button
                // Foreground, not white: white/50 vanished on the light-mode toast.
                className="flex-shrink-0 ml-1 rounded-full p-1 text-foreground/50 hover:text-foreground hover:bg-foreground/10 transition-colors"
                onClick={() => setVisible(false)}
              >
                <span className="sr-only">Close</span>
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
