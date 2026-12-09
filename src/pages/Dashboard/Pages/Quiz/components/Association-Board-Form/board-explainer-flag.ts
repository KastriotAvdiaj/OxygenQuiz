import { coachFlag } from "@/lib/coach-flag";

/**
 * Whether this browser has asked not to see the board explainer again. `showInDevelopment: false`:
 * the dialog has a "Don't show this again" box, and ticking it has to mean it (coach-flag.ts).
 * "How boards work" in the builder's header opens it whatever this says.
 */
export const boardExplainerFlag = coachFlag("oxygenquiz:associations:board-explainer-seen", {
  showInDevelopment: false,
});
