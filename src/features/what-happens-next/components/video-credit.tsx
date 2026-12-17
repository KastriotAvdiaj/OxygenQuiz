import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Info } from "lucide-react";
import { MediaCreditLine } from "@/features/media/components/media-credit";
import type { CreditLine } from "@/features/media/api/upload-media";
import { cn } from "@/utils/cn";

/**
 * A free library clip's credit over the Video question's stage ("Video: Jane Doe / Pexels") —
 * behind an ⓘ in the bottom-left corner, as an image's is, so it doesn't compete with the clip;
 * never left out (docs/media/free-video-sources.md §3). The volume is in the other corner.
 */
export function VideoCredit({ credit, className }: { credit: CreditLine; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? "Hide video credit" : "Video credit"}
        className="flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white/85 backdrop-blur transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Info className="h-4 w-4" aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -4 }}
            transition={{ duration: 0.15 }}
            className="max-w-[16rem] rounded-md bg-black/60 px-2 py-1 backdrop-blur"
          >
            <MediaCreditLine credit={credit} className="truncate text-white/90" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
