import { QuestionDisplay } from "./question-display";
import type {
  CurrentQuestion,
  InstantFeedbackAnswerResult,
} from "../../../../../types/quiz-session-types";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
// `initial` takes a plain Target (no per-property transition); `animate` and `exit` take a
// TargetAndTransition, which is what lets the exit carry its own curve below.
import type { Target, TargetAndTransition, Transition } from "framer-motion";
import { ArrowRight, Loader2, Trophy } from "lucide-react";
import { useEffect, useRef } from "react";
import * as React from "react";
import { LiftedButton } from "@/common/LiftedButton";
import { QuizLeaveButton } from "./quiz-leave-button";
import { QuizLoadingView } from "../quiz-loading-view";
import { QuizCountdown } from "./quiz-countdown";
import { QuestionType } from "@/types/question-types";
import { cn } from "@/utils/cn";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { answerEntrance } from "./question-reveal";
import {
  DEFAULT_ADVANCE_SECONDS,
  explanationReadingSeconds,
} from "@/common/question-explanation";

interface QuizInterfaceProps {
  sessionId: string;
  currentQuestion: CurrentQuestion | null;
  lastAnswerResult: InstantFeedbackAnswerResult | null;
  isSubmitting: boolean;
  quizTitle: string;
  quizDescription?: string;
  category: string;
  onNextQuestion: () => void;
  onSubmitAnswer: (
    selectedOptionId: number | null,
    submittedAnswer?: string,
    isTimedOut?: boolean
  ) => void;
  currentQuestionNumber?: number;
  totalQuestions?: number;
  // Instant feedback state
  showInstantFeedback?: boolean;
  // Current session score for display
  currentSessionScore?: number;
  // NEW: Array to track all completed answers for progress display
  completedAnswers?: InstantFeedbackAnswerResult[];
  /**
   * Leave the quiz. Omit to render no exit control — but note the play route hides the site
   * header, so a screen without this has no way out except finishing or the browser's back button.
   */
  onLeave?: () => void;
  /**
   * A next-question request is in flight while the current question is still on screen. Gates
   * the Next button: without it a second click fires a second `next-question`, and the second
   * one comes back "An answer for the current question is still pending" — an error screen in
   * the middle of a perfectly good quiz.
   */
  isFetchingNextQuestion?: boolean;
  /**
   * Every question is a Video question (`QuizSession.allWhatHappensNext`): the quiz plays
   * full-screen — the video is the page, Leave sits over its top-left corner, Next over its foot.
   * A mixed quiz keeps this card layout throughout (docs/quiz/what-happens-next-questions.md,
   * "Full-screen").
   */
  fullScreen?: boolean;
  /**
   * A new quiz, whose first question has not been asked for: shows 3-2-1, then calls this to ask for
   * it. The server starts the question's clock when it hands the question over, so the countdown has
   * to come before the request — after it, those seconds would be the player's. Omitted when resuming,
   * and for a quiz of videos, where every clip has a countdown of its own.
   */
  onBegin?: () => void;
}

export function QuizInterface({
  currentQuestion,
  lastAnswerResult,
  isSubmitting,
  onNextQuestion,
  onSubmitAnswer,
  showInstantFeedback = false,
  onLeave,
  isFetchingNextQuestion = false,
  fullScreen = false,
  currentQuestionNumber,
  totalQuestions,
  quizTitle,
  onBegin,
}: QuizInterfaceProps) {
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [autoAdvanceCounter, setAutoAdvanceCounter] = React.useState(DEFAULT_ADVANCE_SECONDS);
  const prefersReducedMotion = usePrefersReducedMotion();

  // ── The question-to-question swap ────────────────────────────────────────────────────────
  // Straight up, no tilt (2026-11-26). The answered card lifts away and fades; the next one rises
  // into the same place from a little below. It used to be DEALT — thrown off to the left while
  // the next flew in from the right at an angle — which made the swap the loudest thing in the
  // quiz. Now the swap is quick and quiet, and the new question announces itself instead: its
  // card, then its text typing in, then the answers popping up (question-display.tsx,
  // question-reveal.ts).
  //
  // Both cards are on screen together for a moment (AnimatePresence popLayout — see below): the
  // outgoing one is gone (0.2s) before the incoming one has risen far, so they never read as
  // overlapping.
  //
  // Under prefers-reduced-motion the whole thing is a cross-fade.

  const enterFrom: Target = prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24 };

  const settled: TargetAndTransition = prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 };

  const dealtAway: TargetAndTransition = prefersReducedMotion
    ? { opacity: 0, transition: { duration: 0.2 } }
    : { opacity: 0, y: -16, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } };

  // Arriving decelerates; leaving accelerates. Opacity is quicker than the rise, so the card is
  // solid for most of the way.
  const dealtIn: Transition = prefersReducedMotion
    ? { duration: 0.2 }
    : { duration: 0.4, ease: [0.22, 1, 0.36, 1], opacity: { duration: 0.25, ease: "easeOut" } };

  const isQuizComplete = lastAnswerResult?.isQuizComplete ?? false;

  // onNextQuestion lives in a ref so the countdown below can depend on primitives only. Both
  // pages hand it a fresh closure on every render, and an effect that restarts whenever its
  // parent re-renders is a countdown at the mercy of unrelated state — now that the feedback
  // screen stays up for the whole fetch, that is a live risk rather than a theoretical one
  // (docs/quiz/quiz-timer.md makes the same argument for the timer).
  const onNextQuestionRef = useRef(onNextQuestion);
  onNextQuestionRef.current = onNextQuestion;

  const answerId = lastAnswerResult ? currentQuestion?.quizQuestionId ?? null : null;

  // A what-happens-next answer brings its reveal, and the quiz waits for it to play: no Next
  // button, no countdown, until the video says it has ended (docs/quiz/what-happens-next-questions.md,
  // "After the answer"). The session's deadline allows for it (SessionTimeouts.VideoAllowanceSeconds).
  const [revealEndedFor, setRevealEndedFor] = React.useState<number | null>(null);
  const awaitingReveal =
    !!lastAnswerResult?.revealUrl && revealEndedFor !== currentQuestion?.quizQuestionId;
  const handleRevealEnded = () => {
    setRevealEndedFor(currentQuestion?.quizQuestionId ?? null);
    // Without instant feedback nothing else waits on the player: the reveal was the result.
    if (!showInstantFeedback) onNextQuestionRef.current();
  };
  // Three seconds is enough to see a verdict and not enough to read an explanation, so a result
  // that carries one stays up longer — scaled to its length, and never past the allowance the
  // server sent, which is the reading slack the session's deadline grants this question. Waiting
  // longer could run the session out while the player reads; a result without an allowance
  // (an older server) keeps the default. See docs/quiz/question-explanations.md.
  // A number, not the result object, so the effect below still depends on primitives only.
  const explanation = lastAnswerResult?.explanation?.trim();
  const readingAllowance = lastAnswerResult?.readingAllowanceSeconds;
  const advanceSeconds =
    explanation && readingAllowance
      ? explanationReadingSeconds(explanation, readingAllowance)
      : DEFAULT_ADVANCE_SECONDS;

  useEffect(() => {
    // Only auto-advance for mid-quiz feedback, not the final question, and never while the
    // next question is already on its way — re-arming then would fire a second request.
    if (
      answerId !== null &&
      showInstantFeedback &&
      !isQuizComplete &&
      !isFetchingNextQuestion &&
      !awaitingReveal
    ) {
      // Reset counter
      setAutoAdvanceCounter(advanceSeconds);

      // Clear any existing timeout
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      // Update counter every second
      const countdownInterval = setInterval(() => {
        setAutoAdvanceCounter((prev) => {
          if (prev <= 1) {
            clearInterval(countdownInterval);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      // Auto-click once the countdown runs out
      timeoutRef.current = setTimeout(() => {
        clearInterval(countdownInterval);
        onNextQuestionRef.current();
      }, advanceSeconds * 1000);

      return () => {
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
        }
        clearInterval(countdownInterval);
      };
    }
  }, [answerId, showInstantFeedback, isQuizComplete, isFetchingNextQuestion, advanceSeconds, awaitingReveal]);

  const handleNextQuestion = () => {
    if (isFetchingNextQuestion) return;
    // Clear the auto-click timeout if user clicks manually
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    onNextQuestion();
  };

  // After instant feedback: Next (or Finish), and when the quiz moves on by itself. On a text
  // question QuestionDisplay puts them on the verdict's line; a video question has its verdict on the
  // picture, so there they stand together.
  const nextButton =
    showInstantFeedback && lastAnswerResult && !awaitingReveal ? (
      <LiftedButton
        onClick={handleNextQuestion}
        disabled={isFetchingNextQuestion}
        outerClassName="shrink-0"
        className="group flex items-center gap-2 rounded-md bg-primary px-6 py-2.5 text-lg font-semibold tracking-wide text-white sm:px-8 sm:py-3 sm:text-xl short:py-2">
        {isQuizComplete && !isFetchingNextQuestion && <Trophy className="h-4 w-4" aria-hidden="true" />}
        <span>{isQuizComplete ? "Finish" : "Next"}</span>
        {/* The only "loading" this flow has left. The question stays on screen the whole time, so a
            spinner in the button is the entire story even on a slow connection. */}
        {isFetchingNextQuestion ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          !isQuizComplete && (
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
          )
        )}
      </LiftedButton>
    ) : null;
  const advanceNote =
    nextButton && !isQuizComplete && !isFetchingNextQuestion ? `next in ${autoAdvanceCounter}s` : null;
  const videoControls = nextButton && (
    <motion.div {...answerEntrance(0.5)} className="flex items-center justify-center gap-4">
      {nextButton}
      {!isQuizComplete && (
        // Keeps its place while the next question loads, so Next doesn't jump under the pointer.
        <span className={cn("text-sm tabular-nums text-muted-foreground", !advanceNote && "invisible")}>
          {advanceNote ?? "next in 0s"}
        </span>
      )}
    </motion.div>
  );
  const isVideo = currentQuestion?.questionType === QuestionType.WhatHappensNext;

  if (fullScreen) {
    return (
      <MotionConfig reducedMotion="user">
        {/* The video is the page. bg-black, not a theme colour: the letterbox stays black in
            either theme. The question swap is a cross-fade — a rising card makes no sense when
            the card is the screen. */}
        <main className="relative flex-1 overflow-hidden bg-black">
          <AnimatePresence initial={false}>
            {currentQuestion ? (
              <motion.div
                key={currentQuestion.quizQuestionId}
                className="absolute inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
                transition={{ duration: 0.3 }}>
                <QuestionDisplay
                  question={currentQuestion}
                  onSubmit={onSubmitAnswer}
                  isSubmitting={isSubmitting}
                  instantFeedback={showInstantFeedback}
                  answerResult={lastAnswerResult}
                  onRevealEnded={handleRevealEnded}
                  questionNumber={currentQuestionNumber}
                  totalQuestions={totalQuestions}
                  fullScreen
                />
                {videoControls && (
                  <div className="absolute inset-x-0 bottom-0 flex justify-center px-3 pb-5">
                    <div className="rounded-xl bg-background/95 px-5 py-3 shadow-lg">{videoControls}</div>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="first-question"
                className="absolute inset-0 flex bg-background"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.3 } }}
                transition={{ duration: 0.2 }}>
                <QuizLoadingView label="Loading the first question" />
              </motion.div>
            )}
          </AnimatePresence>
          {/* Leave, over the picture's top-left corner — the only exit, as in the card layout. */}
          {onLeave && (
            <div className="absolute left-3 top-3 z-20">
              <QuizLeaveButton onLeave={onLeave} disabled={isSubmitting} overMedia />
            </div>
          )}
        </main>
      </MotionConfig>
    );
  }

  return (
    // flex-1 (not min-h-screen): the layout already pads for the fixed header
    // and sizes to the dynamic viewport; min-h-screen double-counted both and
    // pushed the submit button below the fold on phones (docs/RESPONSIVE.md).
    //
    // MotionConfig "user": under prefers-reduced-motion every entrance inside (the pops in
    // question-reveal.ts included) keeps its fade and drops its movement.
    <MotionConfig reducedMotion="user">
    <main
      className="relative flex flex-1 flex-col"
      style={{
        background: `
          radial-gradient(circle at 20% 80%, primary 08 0%, transparent 50%),
          radial-gradient(circle at 80% 20%, primary 08 0%, transparent 50%),
          hsl(var(--background))
        `,
      }}>
      {/* The only exit from a started quiz besides finishing it — the route hides the site
          header during play. Disabled mid-submission so leaving cannot race a grade. */}
      {/* On a phone it shares the timer's row: out of the flow here, and the question starts at the
          top with the same padding. A video has no such row, so there it keeps its own. */}
      {onLeave && (
        <div
          className={cn(
            "flex justify-start px-3 pt-2 sm:px-4 sm:pt-3",
            !isVideo && "absolute left-0 top-0 z-20 sm:static"
          )}>
          <QuizLeaveButton onLeave={onLeave} disabled={isSubmitting} />
        </div>
      )}

      {/* Main content area */}
      {/* overflow-x-clip, not overflow-x-hidden: hidden on one axis turns the other into a
          scroll container, which would clip the feedback panel and the timer's glow. clip just
          clips, so a card sliding out cannot give the app shell a horizontal scrollbar
          (docs/RESPONSIVE.md — the page body never scrolls sideways). */}
      <div
        className={cn(
          "flex-1 flex justify-center overflow-x-clip px-3 py-2 sm:px-4 sm:py-[clamp(0.5rem,2dvh,2rem)] sm:short:py-2",
          // Stretched on a phone: the timer sits at the top and the rest is centred under it.
          isVideo ? "items-center" : "items-stretch sm:items-center"
        )}>
        {/* Wide, so the question and answers can be large. A video keeps the old width: its height
            follows it, and a wider one would push its controls off a laptop screen. */}
        <div className={cn("w-full", isVideo ? "max-w-3xl" : "flex max-w-5xl flex-col sm:block")}>
          {/* One card leaves as the next rises into its place. popLayout takes the
              outgoing card out of layout flow so the incoming one does not wait for it — with
              mode="wait" there would be an empty stage between the two, which is the hole this
              whole design exists to avoid. Keyed on the question id: that is what "a different
              question" means here, and re-keying is what makes the swap animate at all. */}
          <AnimatePresence mode="popLayout" initial={false}>
            {currentQuestion ? (
              <motion.div
                key={currentQuestion.quizQuestionId}
                className={cn(
                  "space-y-3 sm:space-y-[clamp(0.75rem,1.7dvh,1.5rem)] short:space-y-3",
                  !isVideo && "flex flex-1 flex-col sm:block"
                )}
                initial={enterFrom}
                animate={settled}
                exit={dealtAway}
                transition={dealtIn}>
                <QuestionDisplay
                  question={currentQuestion}
                  onSubmit={onSubmitAnswer}
                  isSubmitting={isSubmitting}
                  instantFeedback={showInstantFeedback}
                  answerResult={lastAnswerResult}
                  onRevealEnded={handleRevealEnded}
                  questionNumber={currentQuestionNumber}
                  totalQuestions={totalQuestions}
                  footer={isVideo ? videoControls : nextButton}
                  footerNote={advanceNote}
                />
              </motion.div>
            ) : (
              /* Only before the FIRST question of a session. After that `currentQuestion` is
                 never null again — fetchNextQuestion holds the old one until the new one lands
                 — so this is a genuine cold start, not a gap. */
              <motion.div
                key="first-question"
                className="my-auto flex w-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                // Fades rather than deals: there is no outgoing card to mirror, and a loader
                // thrown off the screen would claim the player had just finished something.
                // The countdown draws in on itself as the question rises (reduced motion: just fades).
                exit={{ opacity: 0, scale: onBegin ? 0.85 : 1, transition: { duration: 0.3, ease: "easeIn" } }}
                transition={{ duration: 0.2 }}>
                {onBegin ? (
                  <QuizCountdown quizTitle={quizTitle} totalQuestions={totalQuestions} onDone={onBegin} />
                ) : (
                  <QuizLoadingView label="Loading the first question" />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </main>
    </MotionConfig>
  );
}
