import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import type { CutGuideStep } from "./cut-scrubber";

const CUT_GUIDE_STEPS: CutGuideStep[] = ["whole", "parts"];

const COPY: Record<CutGuideStep, { title: string; body: React.ReactNode }> = {
  whole: {
    title: "The first and last handle: the whole clip",
    body: (
      <>
        Everything between them is kept — what plays before the question <em>and</em> the reveal after it. At
        most 25 seconds.
      </>
    ),
  },
  parts: {
    title: "The middle handle splits it in two",
    body: (
      <ul className="space-y-1">
        <li className="flex gap-2">
          <span className="mt-1.5 h-2 w-5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          <span>
            <strong className="text-foreground">First → middle</strong> plays to the player, then freezes on the
            middle handle&apos;s frame while they pick an answer. Stop just <em>before</em> the moment to guess.
          </span>
        </li>
        <li className="flex gap-2">
          <span className="mt-1.5 h-2 w-5 shrink-0 rounded-full bg-foreground/50" aria-hidden="true" />
          <span>
            <strong className="text-foreground">Middle → last</strong> is the reveal: it plays once they have
            answered.
          </span>
        </li>
      </ul>
    ),
  },
};

interface CutGuideProps {
  step: CutGuideStep;
  onStep: (step: CutGuideStep | null) => void;
}

/**
 * The note of the two-step walkthrough of the handles. The editor shows it in a `PageSpotlight`
 * round the scrubber, which draws the same step on the track (`CutScrubber`'s `guide`): brackets
 * over the spans, rings on the handles the step is about.
 */
export function CutGuide({ step, onStep }: CutGuideProps) {
  const index = CUT_GUIDE_STEPS.indexOf(step);
  const last = index === CUT_GUIDE_STEPS.length - 1;

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="cut-guide-title"
      className="rounded-lg border border-foreground bg-popover p-4 text-sm text-popover-foreground shadow-lg"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -8 }}
          transition={{ duration: 0.15 }}
        >
          <p className="text-xs font-medium text-muted-foreground">
            Step {index + 1} of {CUT_GUIDE_STEPS.length}
          </p>
          <h3 id="cut-guide-title" className="mt-0.5 font-semibold text-foreground">
            {COPY[step].title}
          </h3>
          <div className="mt-1 text-muted-foreground">{COPY[step].body}</div>
        </motion.div>
      </AnimatePresence>
      <div className="mt-3 flex justify-end gap-2">
        <LiftedButton
          type="button"
          onClick={() => onStep(index > 0 ? CUT_GUIDE_STEPS[index - 1] : null)}
          className="flex items-center gap-2 border border-foreground/30 bg-background px-3 py-1 text-sm text-foreground"
          liftColor="muted"
        >
          {index > 0 ? <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> : <X className="h-3.5 w-3.5" aria-hidden="true" />}
          {index > 0 ? "Back" : "Skip"}
        </LiftedButton>
        <LiftedButton
          type="button"
          autoFocus
          key={step /* focus follows the step */}
          onClick={() => onStep(last ? null : CUT_GUIDE_STEPS[index + 1])}
          className="flex items-center gap-2 px-3 py-1 text-sm"
        >
          {last ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
          {last ? "Got it" : "Next"}
        </LiftedButton>
      </div>
    </section>
  );
}
