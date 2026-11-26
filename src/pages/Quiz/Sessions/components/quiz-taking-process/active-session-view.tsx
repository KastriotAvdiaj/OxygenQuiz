import { Play, RotateCcw, Clock, ArrowLeft, Trophy } from "lucide-react";
import { motion } from "framer-motion";
import { LiftedButton } from "@/common/LiftedButton";
import type { SessionResumeState } from "@/types/quiz-session-types";
import { useResumeProjection } from "./resume-projection";

/** The slice of QuizSession this screen actually reads. Kept structural rather than
 *  importing QuizSession so a story can hand it a literal without inventing scores,
 *  ids and answer payloads it never renders. */
export interface ActiveSessionSummary {
  userAnswers: unknown[];
  totalQuestions: number;
  startTime: string;
  quizTitle: string;
  /** The session's live clock. Absent (older payload, or a completed session) degrades this
   *  screen to the static snapshot it used to be — no countdown, no skipped tally. */
  resumeState?: SessionResumeState | null;
}

export interface ActiveSessionViewProps {
  session: ActiveSessionSummary;
  onResume: () => void;
  onRestart: () => void;
  onGoBack: () => void;
  /** Resume and Start over both hit the backend; while either is in flight every button
   *  is disabled and both show a spinner (the screen doesn't track which one you pressed). */
  isLoading: boolean;
}

const RADIUS = 45;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Shown when the user opens a quiz they already have an unfinished session for.
 * Offers "Resume" (backend catch-up: expired questions are auto-timed-out) or
 * "Start over" (abandon + create a new session).
 *
 * THE CLOCK DOES NOT STOP HERE. Walking away mid-question and coming back to this screen used
 * to show a frozen "5 / 12" while the server went on counting, so the player pressed Resume
 * expecting question 6 and landed on question 9 with no explanation. The screen now replays the
 * backend's catch-up locally once a second (`resume-projection.ts`): the question in flight
 * counts down, and when it runs out the tally moves and the countdown rolls onto the next
 * question's window. Full reasoning in docs/quiz/session-resume-screen.md.
 *
 * Presentational on purpose — QuizPage decides when it appears, this file decides how it
 * looks, which is what lets active-session-view.stories.tsx render it with no live session.
 *
 * flex-1 rather than h-screen: see docs/RESPONSIVE.md.
 */
export const ActiveSessionView = ({
  session,
  onResume,
  onRestart,
  onGoBack,
  isLoading,
}: ActiveSessionViewProps) => {
  const answeredCount = session.userAnswers?.length ?? 0;
  const totalQuestions = session.totalQuestions;
  const startedAgo = getRelativeTime(session.startTime);

  const projection = useResumeProjection(session.resumeState, answeredCount);

  // What the player would actually be left with if they pressed Resume this second: the
  // questions they answered plus the ones that ran out while they were away.
  const skippedCount = projection?.skippedCount ?? 0;
  const resolvedCount = Math.min(totalQuestions, answeredCount + skippedCount);
  const isSpent = projection?.isComplete ?? false;

  // Past the server's abandonment deadline: pressing the button closes the session and shows
  // results. Distinct from `isSpent` — that one means the catch-up walk ate every question, this
  // one means the walk never runs. Same destination, and the difference is worth saying out loud
  // because the player's remaining questions are gone for a different reason.
  const isAbandoned = projection?.isAbandoned ?? false;

  // A countdown only when the server has a question in flight — see ResumeProjection.
  const countdown =
    projection && projection.nextChangeAtMs !== null && projection.secondsRemaining !== null
      ? {
          secondsLeft: projection.secondsRemaining,
          timeLimit: projection.timeLimitInSeconds ?? projection.secondsRemaining,
          questionNumber: projection.landingQuestionNumber,
        }
      : null;

  const answeredPct = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;
  const skippedPct = totalQuestions > 0 ? (skippedCount / totalQuestions) * 100 : 0;

  // Redesigned 2026-11-26 (docs/quiz/session-resume-screen.md, "Layout"): one point of focus —
  // the running question's countdown, large, or an icon when nothing is running — then one line
  // that says what to do, the progress in a single bar, and the three actions as LiftedButtons.
  // The card of label/value rows it replaced said the same things in three places at once.
  const title = isAbandoned ? "Session closed" : isSpent ? "Time's up" : "Pick up where you left off";
  const line = isAbandoned
    ? "You were away too long. Anything you already answered still counts."
    : isSpent
      ? "Every question ran out while you were away."
      : countdown
        ? `Resume within ${countdown.secondsLeft}s to keep ${
            countdown.questionNumber !== null ? `question ${countdown.questionNumber}` : "this question"
          }.`
        : `Started ${startedAgo}.`;

  return (
    <div className="flex flex-1 w-full items-center justify-center bg-background px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="flex w-full max-w-sm flex-col items-center text-center">
        {/* The focus */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.08, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
          {countdown ? (
            <LiveQuestionClock
              secondsLeft={countdown.secondsLeft}
              timeLimit={countdown.timeLimit}
              questionNumber={countdown.questionNumber}
              totalQuestions={totalQuestions}
            />
          ) : (
            <div
              className={`flex h-20 w-20 items-center justify-center rounded-full ${
                isSpent ? "bg-quiz-error/10 text-quiz-error" : "bg-primary/10 text-primary"
              }`}>
              {isSpent ? <Trophy className="h-9 w-9" /> : <Clock className="h-9 w-9" />}
            </div>
          )}
        </motion.div>

        <p className="mt-6 text-sm font-medium text-muted-foreground">{session.quizTitle}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
          {line}
        </p>

        {/* Progress: answered in the primary, ran out in red — "done" and "gone" are not the
            same thing — and one line under it in words. */}
        <div className="mt-8 w-full">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
            <motion.div
              className="h-full bg-primary"
              initial={{ width: 0 }}
              animate={{ width: `${answeredPct}%` }}
              transition={{ delay: 0.25, duration: 0.6, ease: "easeOut" }}
            />
            <motion.div
              className="h-full bg-quiz-error"
              initial={{ width: 0 }}
              animate={{ width: `${skippedPct}%` }}
              transition={{ duration: 0.4, ease: "easeOut" }}
            />
          </div>
          <p className="mt-2 flex items-center justify-center gap-3 text-xs text-muted-foreground tabular-nums">
            <span>
              <span className="font-semibold text-foreground">{resolvedCount}</span> of {totalQuestions} done
            </span>
            {skippedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-quiz-error">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-quiz-error" />
                {skippedCount} ran out, scored 0
              </span>
            )}
          </p>
        </div>

        {/* Actions. The primary follows `isSpent`, which an abandoned session also sets: both
            close the session and land on results, so one label is the honest control. Offering
            "Resume" past the abandonment deadline is the promise the server refuses. */}
        <div className="mt-8 flex w-full flex-col gap-3">
          <LiftedButton
            onClick={onResume}
            disabled={isLoading}
            isPending={isLoading}
            outerClassName="w-full"
            className="flex w-full items-center justify-center gap-2 py-2.5 text-lg font-semibold">
            {isSpent ? <Trophy className="h-5 w-5" aria-hidden="true" /> : <Play className="h-5 w-5" aria-hidden="true" />}
            {isSpent ? "See results" : "Resume"}
          </LiftedButton>

          <div className="grid grid-cols-2 gap-3">
            <LiftedButton
              onClick={onRestart}
              disabled={isLoading}
              outerClassName="w-full"
              className="flex w-full items-center justify-center gap-2 bg-muted text-foreground"
              liftColor="muted-foreground">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Start over
            </LiftedButton>
            <LiftedButton
              onClick={onGoBack}
              outerClassName="w-full"
              className="flex w-full items-center justify-center gap-2 border border-foreground/30 bg-background text-foreground"
              liftColor="muted">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Quizzes
            </LiftedButton>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

/**
 * The question that is still running, and how long is left of it.
 *
 * Deliberately NOT `QuizTimer`. That component owns its own anchored deadline and calls
 * `onTimeUp` — pointed at this screen it would be a second clock racing the projection, and the
 * two would disagree the moment either was throttled. Here the projection is the clock and this
 * is a readout of it, so the ring is drawn from the numbers it is handed and counts nothing.
 */
const LiveQuestionClock = ({
  secondsLeft,
  timeLimit,
  questionNumber,
  totalQuestions,
}: {
  secondsLeft: number;
  timeLimit: number;
  questionNumber: number | null;
  totalQuestions: number;
}) => {
  const fraction = timeLimit > 0 ? Math.min(1, Math.max(0, secondsLeft / timeLimit)) : 0;
  const offset = CIRCUMFERENCE - CIRCUMFERENCE * fraction;
  // Same thresholds QuizTimer uses, so a question looks equally urgent on both screens.
  const isCritical = fraction < 0.1;
  const isLow = fraction < 0.25;
  const ringClass = isCritical
    ? "text-quiz-error"
    : isLow
      ? "text-quiz-warning"
      : "text-primary";

  return (
    <div
      className="relative h-36 w-36"
      role="timer"
      aria-label={`${
        questionNumber !== null ? `Question ${questionNumber} of ${totalQuestions}` : "The current question"
      } is still running: ${secondsLeft} seconds left`}>
      <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={RADIUS} fill="transparent" strokeWidth={6} className="stroke-muted" />
        <circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="transparent"
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          className={`${ringClass} stroke-current transition-[stroke-dashoffset] duration-500 ease-linear`}
        />
      </svg>
      <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-5xl font-bold tabular-nums leading-none ${ringClass}`}>{secondsLeft}</span>
        <span className="mt-1.5 text-xs font-medium text-muted-foreground tabular-nums">
          {questionNumber !== null ? `Q${questionNumber} of ${totalQuestions}` : "seconds"}
        </span>
      </div>
    </div>
  );
};

/** "just now" / "12 min ago" / "3h ago" / "2d ago". Kept module-local: exporting a
 *  non-component from a component file breaks React Fast Refresh (eslint
 *  react-refresh/only-export-components). Stories build their startTime relative to
 *  Date.now() instead of hard-coding a date that ages into "412d ago". */
function getRelativeTime(isoString: string): string {
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins} min ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}
