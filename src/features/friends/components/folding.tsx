import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";

/** Opens and closes in place, so nothing around it jumps. Clipped only while it moves. */
export const Folding = ({ show, children }: { show: boolean; children: ReactNode }) => (
  <AnimatePresence initial={false}>
    {show && (
      <motion.div
        initial={{ opacity: 0, height: 0, overflow: "hidden" }}
        animate={{ opacity: 1, height: "auto", transitionEnd: { overflow: "visible" } }}
        exit={{ opacity: 0, height: 0, overflow: "hidden" }}
        transition={{ duration: 0.2 }}
      >
        {children}
      </motion.div>
    )}
  </AnimatePresence>
);
