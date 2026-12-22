import { AnimatePresence, motion } from "framer-motion";

/** One beat of a 3-2-1 before play starts; 0 is "GO". Single-player's start and a multiplayer match's. */
export const CountdownNumber = ({ value }: { value: number }) => {
  const isGo = value <= 0;
  return (
    <AnimatePresence mode="wait">
      <motion.span
        key={isGo ? "go" : value}
        initial={{ scale: 1.3, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.8, opacity: 0, transition: { duration: 0.15 } }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className={`font-quiz text-8xl font-extrabold tabular-nums sm:text-9xl ${
          isGo ? "text-emerald-500" : "text-primary"
        }`}
      >
        {isGo ? "GO" : value}
      </motion.span>
    </AnimatePresence>
  );
};
