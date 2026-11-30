import { coachFlag } from "@/lib/coach-flag";

/** Whether this browser has been through the cut editor's walkthrough — once per browser, every
 *  time in development (`coachFlag`). */
export const cutGuideFlag = coachFlag("oxygenquiz:what-happens-next:cut-guide-seen");
