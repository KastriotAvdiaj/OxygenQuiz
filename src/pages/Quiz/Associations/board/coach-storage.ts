import { coachFlag } from "@/lib/coach-flag";

/**
 * Whether this browser has been through the Associations first-play guide
 * (docs/quiz/associations.md §9.10). Always "no" in development — `coachFlag`.
 */
const flag = coachFlag("oxygenquiz:associations:coach-seen");

export const hasSeenBoardCoach = (): boolean => flag.seen();
export const markBoardCoachSeen = (): void => flag.markSeen();
