import { motion } from "framer-motion";
import { RisingText } from "@/common/Effect-Related/RisingText";
import { TYPE_START, WORD_RISE, wordStep } from "./question-reveal";

interface QuestionCardProps {
  text: string;
  /** Optional extra classes on the wrapper (e.g. spacing tweaks per context). */
  className?: string;
  /**
   * Replaces the question text's size classes. Gameplay leaves this alone (the question is
   * the whole screen there); the landing page passes smaller sizes because the card shares
   * the screen with a headline and the category wheel.
   */
  textSizeClassName?: string;
  /**
   * Bring the text in word by word after the card appears (question-reveal.ts): singleplayer,
   * 2026-11-26.
   * Off by default — the multiplayer match and the landing page show it at once.
   */
  typeIn?: boolean;
}

/**
 * The styled "question text" card shared by singleplayer (`QuestionDisplay`) and the live
 * multiplayer match (`MultiplayerQuestionView`). Kept as one component so the gameplay look
 * stays identical across both modes — change it here and both update. See docs/deployment/known-issues.md
 * ("Multiplayer & singleplayer gameplay UIs diverged").
 */
export function QuestionCard({
  text,
  className = "",
  textSizeClassName = "text-lg sm:text-2xl md:text-3xl lg:text-4xl short:text-2xl",
  typeIn = false,
}: QuestionCardProps) {
  return (
    // The card first, empty-looking for a beat, then the text rises onto it (when `typeIn`).
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={`relative ${className}`}>
      {/* Compact base sizes: on phones the whole question screen should fit one
          viewport without scrolling (docs/RESPONSIVE.md). */}
      <div className="p-3 sm:p-6 md:p-8 short:px-6 short:py-4 text-center relative overflow-hidden rounded-xl border-2 border-primary bg-primary/20">
        <div className="absolute inset-0 opacity-3" />
        <h2 className={`${textSizeClassName} font-bold leading-snug sm:leading-relaxed relative z-10 tracking-wider`}>
          {typeIn ? (
            <RisingText text={text} start={TYPE_START} step={wordStep(text)} duration={WORD_RISE} />
          ) : (
            text
          )}
        </h2>
      </div>
    </motion.div>
  );
}
