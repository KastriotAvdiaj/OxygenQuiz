import { motion } from "framer-motion";
import { RisingText } from "@/common/Effect-Related/RisingText";
import { TYPE_START, WORD_RISE, wordStep } from "./question-reveal";

interface QuestionCardProps {
  text: string;
  /** Optional extra classes on the wrapper (e.g. spacing tweaks per context). */
  className?: string;
  /**
   * Bring the text in word by word after the card appears (question-reveal.ts): singleplayer,
   * 2026-11-26.
   * Off by default — the multiplayer match and the landing page show it at once.
   */
  typeIn?: boolean;
  /** Something to look at sits under the card, so the text takes less room. */
  withMedia?: boolean;
}

/**
 * As large as the question's length allows (2026-12-26): it is read from the couch, or off a shared
 * screen. One size for all meant the size a paragraph fits in, and on a laptop (`short`) that was 22px
 * for a six-word question too. With a picture or clip under it, it steps down: the answers still have
 * to fit below both. `sm:short:`, because a phone is also under 860px tall.
 */
const questionSize = (text: string, withMedia: boolean) =>
  withMedia
    ? "text-lg sm:text-2xl lg:text-3xl sm:short:text-2xl"
    : text.length <= 120
    ? "text-xl sm:text-4xl lg:text-5xl sm:short:text-4xl"
    : text.length <= 220
      ? "text-xl sm:text-3xl lg:text-4xl sm:short:text-3xl"
      : "text-lg sm:text-2xl lg:text-3xl sm:short:text-2xl";

/**
 * The styled "question text" card shared by singleplayer (`QuestionDisplay`) and the live
 * multiplayer match (`MultiplayerQuestionView`). Kept as one component so the gameplay look
 * stays identical across both modes — change it here and both update. See docs/deployment/known-issues.md
 * ("Multiplayer & singleplayer gameplay UIs diverged").
 */
export function QuestionCard({
  text,
  className = "",
  typeIn = false,
  withMedia = false,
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
      <div className={`px-4 py-2.5 sm:px-8 ${
          withMedia ? "sm:py-4 sm:short:py-3" : "sm:py-6 sm:short:py-5"
        } text-center relative overflow-hidden rounded-xl border-2 border-primary bg-primary/20`}>
        <div className="absolute inset-0 opacity-3" />
        <h2 className={`${questionSize(text, withMedia)} font-bold leading-snug relative z-10 tracking-wide text-balance break-words`}>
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
