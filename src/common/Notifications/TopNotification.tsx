import { useEffect, useState } from "react";
import { Info, CircleX, CircleCheck, X, Timer } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

const icons = {
  info: <Info className="size-5" aria-hidden="true" />,
  success: <CircleCheck className="size-5" aria-hidden="true" />,
  warning: <Timer className="size-5" aria-hidden="true" />,
  error: <CircleX className="size-5" aria-hidden="true" />,
};


/**
 * Each type is one colour carried through the whole toast: a tinted surface, a border and a
 * filled icon badge in that colour, and the countdown line in it too — so "Time's Up" reads as
 * amber before a word of it is read (the coloured-status toast of Sonner's richColors and Radix).
 * The surface is a tint, not a solid fill: solid amber under white text fails contrast in dark
 * mode. Opaque, because the toast sits over the question. Full literals (CLAUDE.md, Styling).
 */
const styles = {
  info: {
    surface: "bg-blue-50 dark:bg-blue-950",
    border: "border-blue-400 dark:border-blue-500/70",
    badge: "bg-blue-500 text-white",
    track: "bg-blue-500/20",
    progress: "bg-blue-500",
  },
  success: {
    surface: "bg-emerald-50 dark:bg-emerald-950",
    border: "border-emerald-400 dark:border-emerald-500/70",
    badge: "bg-emerald-500 text-white",
    track: "bg-emerald-500/20",
    progress: "bg-emerald-500",
  },
  warning: {
    surface: "bg-amber-50 dark:bg-amber-950",
    border: "border-amber-400 dark:border-amber-500/70",
    badge: "bg-amber-500 text-white",
    track: "bg-amber-500/20",
    progress: "bg-amber-500",
  },
  error: {
    surface: "bg-red-50 dark:bg-red-950",
    border: "border-red-400 dark:border-red-500/70",
    badge: "bg-red-500 text-white",
    track: "bg-red-500/20",
    progress: "bg-red-500",
  },
};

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
  const [progress, setProgress] = useState(100);
  const style = styles[type];

  useEffect(() => {
    const startTime = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, 100 - (elapsed / timeout) * 100);
      setProgress(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        setVisible(false);
      }
    }, 50);

    return () => clearInterval(interval);
  }, [timeout]);

  return (
    // Same fix as Notification.tsx: onAnimationComplete receives the definition object, so the
    // old `definition === "exit"` never matched and this toast leaked into the store too.
    <AnimatePresence onExitComplete={() => onDismiss(id)}>
      {visible && (
        <motion.div
          className="pointer-events-auto"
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
              relative overflow-hidden rounded-2xl border-2 ${style.border}
              ${style.surface} font-quiz
              px-4 py-3.5 shadow-xl
              min-w-[280px] max-w-[420px]
            `}
            role="alert"
            aria-label={title}
          >
            {/* Animated background shimmer */}
            <motion.div
              className="absolute inset-0 opacity-10"
              style={{
                background:
                  "linear-gradient(90deg, transparent 0%, white 50%, transparent 100%)",
                backgroundSize: "200% 100%",
              }}
              animate={{ backgroundPosition: ["200% 0%", "-200% 0%"] }}
              transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
            />

            <div className="relative flex items-center gap-3">
              {/* Icon with pulse effect */}
              <motion.div
                className={`flex size-8 flex-shrink-0 items-center justify-center rounded-full ${style.badge}`}
                animate={{ scale: [1, 1.15, 1] }}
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

            {/* Progress bar */}
            {/* Time left before it dismisses itself — in the toast's own colour, like the rest. */}
            <div className={`absolute bottom-0 left-0 right-0 h-1 ${style.track}`}>
              <motion.div
                className={`h-full rounded-full ${style.progress}`}
                style={{ width: `${progress}%` }}
                transition={{ duration: 0.05 }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
