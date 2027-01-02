import { motion, AnimatePresence } from "framer-motion";
import { QuizTimer } from "./quiz-timer";
import { QuestionType } from "@/types/question-types";
import {
  CurrentQuestion,
  InstantFeedbackAnswerResult,
} from "../../../../../types/quiz-session-types";
import { TrueOrFalseQuestion } from "./question-display-type-files/true-or-false-question";
import { TypeTheAnswerQuestion } from "./question-display-type-files/type-the-answer-question";
import { MultipleChoiceQuestion } from "./question-display-type-files/multiple-choice-question";
import { FeedbackDisplay } from "./feedback-display";
import { QuestionCard } from "./question-card";
import { QuestionMedia } from "@/common/QuestionMedia";
import { creditFrom } from "@/features/media/api/upload-media";
import { ReportButton } from "@/features/reports/components/report-dialog";
import { cn } from "@/utils/cn";
import * as React from "react";
import { useState, useRef, useCallback, useEffect } from "react";
import { useNotifications } from "@/common/Notifications";
import { Clock } from "lucide-react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { answerEntrance, answersSettledAt, revealAfterTyping } from "./question-reveal";
import { WhatHappensNextQuestion } from "@/features/what-happens-next/components/what-happens-next-question";

interface QuestionDisplayProps {
  question: CurrentQuestion;
  onSubmit: (selectedOptionId: number | null, submittedAnswer?: string, isTimedOut?: boolean) => void;
  isSubmitting: boolean;
  instantFeedback?: boolean;
  answerResult?: InstantFeedbackAnswerResult | null;
  /** Video question: its reveal has played, so the page may move on. */
  onRevealEnded?: () => void;
  /** Video question: the quiz is all clips and plays full-screen. */
  fullScreen?: boolean;
  /** Video question: said over its countdown ("Question 2 of 5"). */
  questionNumber?: number;
  totalQuestions?: number;
  /**
   * What comes after the answer — Next (quiz-interface.tsx). Rendered on the verdict's line, in the
   * one pinned panel under the answers, so the two travel together.
   */
  footer?: React.ReactNode;
  /** When it moves on by itself ("next in 3s"), beside the verdict. */
  footerNote?: string | null;
}

export function QuestionDisplay(props: QuestionDisplayProps) {
  // A what-happens-next question is a stage of its own — video, split, reveal — with the timer
  // starting only once its options are up (ADR 0048). Everything below is the text-first layout.
  if (props.question.questionType === QuestionType.WhatHappensNext) {
    return (
      <>
      <WhatHappensNextQuestion
        key={props.question.quizQuestionId}
        question={props.question}
        onSubmit={props.onSubmit}
        isSubmitting={props.isSubmitting}
        instantFeedback={props.instantFeedback}
        answerResult={props.answerResult}
        onRevealEnded={props.onRevealEnded}
        fullScreen={props.fullScreen}
        questionNumber={props.questionNumber}
        totalQuestions={props.totalQuestions}
      />
      {props.footer}
      </>
    );
  }
  return <TextQuestionDisplay {...props} />;
}

function TextQuestionDisplay({
  question,
  onSubmit,
  isSubmitting,
  instantFeedback = false,
  answerResult = null,
  footer,
  footerNote,
}: QuestionDisplayProps) {
  const [isTimedOut, setIsTimedOut] = useState(false);

  /**
   * How the question arrives (question-reveal.ts, docs/quiz/quiz-playing-architecture.md): the
   * card's background, the text rising onto it word by word, then — as it settles — the media and the
   * answers popping up. Under reduced motion the text is there at once and so is the rest.
   */
  const reduceMotion = usePrefersReducedMotion();
  const reveal = reduceMotion ? 0 : revealAfterTyping(question.questionText);

  /**
   * The answers take no input until they have all settled: a click, a tap or a keypress before
   * then could land on an answer still rising into place under the pointer. `inert` (set on the
   * answers' wrapper below) blocks clicks, focus and typing alike. Set through the DOM because
   * React 18 doesn't know the attribute; the timer is the outside system this effect syncs with.
   */
  const answersRef = useRef<HTMLDivElement>(null);
  const settledAt = answersSettledAt(reveal, Math.max(1, question.options?.length ?? 1));
  useEffect(() => {
    const el = answersRef.current;
    if (!el) return;
    if (settledAt <= 0) {
      el.removeAttribute("inert");
      return;
    }
    el.setAttribute("inert", "");
    const timer = window.setTimeout(() => el.removeAttribute("inert"), settledAt * 1000);
    return () => window.clearTimeout(timer);
  }, [question.quizQuestionId, settledAt]);
  const hasSubmittedRef = useRef(false);

  // Reset state when question changes
  const questionIdRef = useRef(question.quizQuestionId);
  if (questionIdRef.current !== question.quizQuestionId) {
    questionIdRef.current = question.quizQuestionId;
    hasSubmittedRef.current = false;
    setIsTimedOut(false);
  }

  // Called by children whenever the user changes their selection (kept for potential future use)
  const handleSelectionChange = useCallback(
    (_optionId: number | null, _textAnswer?: string) => {
      // No-op — we no longer auto-submit on timeout
    },
    []
  );

  // Wraps the real onSubmit to mark as submitted (prevents double-submit)
  const handleSubmit = useCallback(
    (selectedOptionId: number | null, submittedAnswer?: string) => {
      if (hasSubmittedRef.current) return;
      hasSubmittedRef.current = true;
      onSubmit(selectedOptionId, submittedAnswer);
    },
    [onSubmit]
  );

  const handleTimeUp = useCallback(() => {
    // If user already submitted (e.g. at the last second), skip entirely —
    // no banner, no notification, no duplicate submission
    if (hasSubmittedRef.current) return;

    setIsTimedOut(true);
    hasSubmittedRef.current = true;
    onSubmit(null, undefined, true);

    // Show a notification tip
    useNotifications.getState().addNotification({
      type: "warning",
      variant: "top-center",
      title: "Time's Up!",
      message:
        "You didn't submit your answer in time. Tip: Double-click an answer to submit it instantly, or use the Submit button.",
    });
  }, [onSubmit]);

  const renderQuestionContent = () => {
    const commonProps = {
      question,
      onSubmit: handleSubmit,
      isSubmitting,
      instantFeedback,
      // Passed on a timeout too: the server sends the key for a TimedOut answer, and the player
      // should see what the answer was. The children leave the unsubmitted pick neutral — it was
      // never judged, so it is not painted wrong.
      answerResult,
      isTimedOut,
      onSelectionChange: handleSelectionChange,
      revealDelay: reveal,
    };

    switch (question.questionType) {
      case QuestionType.TrueFalse:
        return <TrueOrFalseQuestion {...commonProps} />;

      case QuestionType.TypeTheAnswer: {
        const { question: _q, ...typeProps } = commonProps;
        return <TypeTheAnswerQuestion {...typeProps} />;
      }

      default:
        return <MultipleChoiceQuestion {...commonProps} />;
    }
  };

  return (
    // No entrance of its own: the swap in quiz-interface.tsx brings the whole card in, and the
    // pieces below arrive in turn.
    //
    // On a phone this is a column as tall as the screen: the timer's row (Leave on its left, from
    // quiz-interface.tsx; Report on its right), then the rest centred in what is left. From sm up
    // the inner div is only a wrapper, and everything flows as one stack.
    <div className="relative flex flex-1 flex-col gap-2 sm:block sm:space-y-[clamp(0.75rem,1.7dvh,1.5rem)] sm:short:space-y-3">
      {/* Timer — freezes once the answer is submitted or timed out */}
      <motion.div {...answerEntrance(0)} className="flex justify-center">
        <QuizTimer
          initialTime={question.timeRemainingInSeconds}
          totalTime={question.timeLimitInSeconds}
          onTimeUp={handleTimeUp}
          isPaused={!!answerResult || isTimedOut}
          size="question"
        />
      </motion.div>

      <div className="my-auto space-y-2 sm:space-y-[clamp(0.75rem,1.7dvh,1.5rem)] sm:short:space-y-3">
      {/* Question Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="relative">
        {/* Shared with the multiplayer match screen — see QuestionCard. */}
        <QuestionCard text={question.questionText} typeIn withMedia={!!question.mediaUrl} />

        {/* Media arrives with the answers, after the text. */}
        <motion.div {...answerEntrance(reveal)}>
        {/* Optional question media (image/audio/video) */}
        <QuestionMedia
          mediaUrl={question.mediaUrl}
          mediaType={question.mediaType}
          hidden={question.mediaHidden}
          questionId={question.questionId}
          credit={creditFrom(question.mediaCredit, question.mediaCreditUrl)}
          alt="Question image"
          className="mt-2 sm:mt-4 sm:short:mt-3"
          // On a phone the picture gets what the rest leaves: 34rem is everything else on this screen
          // with a two-line question and four one-line answers (docs/quiz/quiz-playing-architecture.md,
          // "On a phone"). A longer question scrolls; the picture never goes under 6rem.
          imageClassName="max-h-[clamp(6rem,calc(100dvh-34rem),14rem)] sm:max-h-[min(16rem,26dvh)]"
        />
        </motion.div>

        {/* Time's Up banner — only for a quiz that holds results until the end. With instant
            feedback the FeedbackDisplay below says "Time's Up!" itself, with the explanation. */}
        <AnimatePresence>
          {isTimedOut && !instantFeedback && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="mt-4 flex items-center gap-3 p-3 sm:p-4 rounded-xl border-2 border-yellow-500/50 bg-yellow-50 dark:bg-yellow-900/20">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-yellow-500/20 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-600 dark:text-yellow-400" />
              </div>
              <div>
                <p className="text-sm sm:text-base font-semibold text-yellow-700 dark:text-yellow-300">
                  Time's Up!
                </p>
                <p className="text-xs sm:text-sm text-yellow-600/80 dark:text-yellow-400/80">
                  You didn't submit your answer in time.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

      </motion.div>

      {/* Report a wrong answer, an image, anything (docs/media/moderation.md). Quiet on purpose:
          it's there when needed and never competes with the answers. On a phone it takes the free
          corner of the timer's row instead of a row of its own. */}
      {question.questionId != null && (
        <motion.div
          {...answerEntrance(reveal)}
          className="absolute right-0 top-0 !mt-0 flex justify-end sm:static sm:!mt-2">
          <ReportButton questionId={question.questionId} className="h-12 px-1 sm:h-auto sm:px-0" />
        </motion.div>
      )}

      {/* Question Content — its labels fade in at the reveal; each answer pops in on its own
          (revealDelay, passed through commonProps). */}
      <motion.div
        ref={answersRef}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: reveal, duration: 0.2 }}
        className="relative z-10">
        {renderQuestionContent()}
      </motion.div>

      {/* After the answer: the verdict and Next on one line, where Submit was, with the explanation
          over it. Pinned to the bottom of the screen like Submit, so a long question or a picture
          never puts the result out of reach (docs/quiz/quiz-playing-architecture.md, "Fitting one
          screen"). The fade is the page colour: invisible where everything fits. */}
      {((instantFeedback && answerResult) || footer) && (
        <motion.div
          {...answerEntrance(0)}
          className={cn(
            "sticky bottom-0 z-20 -mx-3 bg-gradient-to-t from-background from-80% to-transparent px-3 pb-2 pt-3 sm:-mx-4 sm:px-4 sm:pb-3 sm:pt-4 sm:short:pt-3",
            // As tall as Submit and its hint were, so the centred screen doesn't shift when they give way
            // to the verdict. An explanation needs more room than that anyway, and a typed answer has no hint.
            instantFeedback &&
              !answerResult?.explanation &&
              question.questionType !== QuestionType.TypeTheAnswer &&
              "pb-7 sm:pb-9 sm:short:pb-8"
          )}
        >
          {instantFeedback && answerResult ? (
            <FeedbackDisplay result={answerResult} note={footerNote} action={footer} />
          ) : (
            footer
          )}
        </motion.div>
      )}
      </div>
    </div>
  );
}
