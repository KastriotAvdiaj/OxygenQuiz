import { useEffect, useReducer, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Play } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { QuestionMedia } from "@/common/QuestionMedia";
import { ReportButton } from "@/features/reports/components/report-dialog";
import type { CurrentQuestion, InstantFeedbackAnswerResult } from "@/types/quiz-session-types";
import { QuestionCard } from "@/pages/Quiz/Sessions/components/quiz-taking-process/question-card";
import { QuizTimer } from "@/pages/Quiz/Sessions/components/quiz-taking-process/quiz-timer";
import { QuizSubmitButton } from "@/pages/Quiz/Sessions/components/quiz-taking-process/quiz-submit-button";
import { FeedbackDisplay } from "@/pages/Quiz/Sessions/components/quiz-taking-process/feedback-display";
import { canAnswer, initialPhase, nextPhase, optionsVisible, type PlayEvent, type PlayPhase } from "../play-phase";
import { SPLIT_MS } from "../timing";
import { SplitPanels, type PanelState } from "./split-panels";

export interface WhatHappensNextQuestionProps {
  question: CurrentQuestion;
  /** Submits a pick, or a timeout (`null`, `isTimedOut`). */
  onSubmit: (selectedOptionId: number | null, submittedAnswer?: string, isTimedOut?: boolean) => void;
  isSubmitting: boolean;
  instantFeedback?: boolean;
  answerResult?: InstantFeedbackAnswerResult | null;
  /** The reveal has finished playing — the page may move on now (and not before). */
  onRevealEnded?: () => void;
  /** Start at this phase instead of playing the lead-up — stories and tests. */
  startAt?: PlayPhase;
}

/**
 * A what-happens-next question being played (docs/quiz/what-happens-next-questions.md, ADR 0048):
 * the lead-up plays with its sound, freezes on the stop frame, the screen splits into four
 * options over it, the clock runs, and after the answer the options leave and the reveal plays
 * on. Only then is the result shown — the reveal is the punchline.
 *
 * The phases are `play-phase.ts`; this component is the browser's side of them: the video
 * element, the split's clock, and the panels.
 */
export function WhatHappensNextQuestion({
  question,
  onSubmit,
  isSubmitting,
  instantFeedback = false,
  answerResult = null,
  onRevealEnded,
  startAt,
}: WhatHappensNextQuestionProps) {
  const leadUpUrl = question.mediaHidden ? null : question.mediaUrl;
  const [phase, dispatch] = useReducer(
    (p: PlayPhase, e: PlayEvent) => nextPhase(p, e),
    startAt ?? initialPhase(!!leadUpUrl),
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [splitElapsed, setSplitElapsed] = useState(startAt && startAt !== "split" ? SPLIT_MS : 0);
  const videoRef = useRef<HTMLVideoElement>(null);
  /** A part this browser couldn't play (or load): the player goes on without it, and is told. */
  const [unplayable, setUnplayable] = useState(false);
  const [frameBroken, setFrameBroken] = useState(false);

  // The answer coming back is a fact about the server, not about this component, so the phase
  // moves the moment the prop arrives — during render, not one effect later.
  const [seenResult, setSeenResult] = useState<InstantFeedbackAnswerResult | null>(null);
  if (answerResult && answerResult !== seenResult) {
    setSeenResult(answerResult);
    dispatch({ type: "result", revealUrl: answerResult.revealUrl });
  }

  const revealUrl = answerResult?.revealUrl ?? null;
  const videoSrc = phase === "reveal" ? revealUrl : leadUpUrl;

  // The video element is the outside system: play it whenever a phase wants it playing. Sound
  // needs a user gesture first; pressing Play to start the quiz is one, but a reload isn't, and
  // then the browser refuses — the player taps once and it is allowed for the rest of the page.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || (phase !== "leadUp" && phase !== "reveal")) return;
    video.currentTime = 0;
    video.play()?.catch((error: DOMException) => {
      if (error?.name === "NotAllowedError") dispatch({ type: "autoplayBlocked" });
      // Anything else — no decoder for the codec, a file that's gone — means this part will never
      // play; the media element reports it as `error` too, but not always before or after this.
      else couldntPlay();
    });
    // partOver is recreated each render; the phase and source are what this effect follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, videoSrc]);

  // The split's clock: 2 → 3 → 4 panels over SPLIT_MS, then the answering starts — the moment
  // the server started this question's clock (WhatHappensNextRules.SplitAnimationMs).
  useEffect(() => {
    if (phase !== "split") return;
    const started = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const elapsed = now - started;
      setSplitElapsed(elapsed);
      if (elapsed >= SPLIT_MS) dispatch({ type: "splitDone" });
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  const submit = (optionId: number | null) => {
    if (!canAnswer(phase)) return;
    dispatch({ type: "answered" });
    onSubmit(optionId);
  };

  const handlePick = (optionId: number) => {
    if (!canAnswer(phase)) return;
    // Like every multiple-choice question: pick, then lock in — or tap the pick again.
    if (selectedId === optionId) submit(optionId);
    else setSelectedId(optionId);
  };

  const handleTimeUp = () => {
    if (!canAnswer(phase)) return;
    setIsTimedOut(true);
    dispatch({ type: "answered" });
    onSubmit(null, undefined, true);
  };

  /** The part on screen can't be played here — a codec this browser lacks, a file that won't load. */
  const couldntPlay = () => {
    setUnplayable(true);
    partOver();
  };

  /** The part on screen has finished — played to its end, or found unplayable. */
  const partOver = () => {
    if (phase === "leadUp" || phase === "tapToStart") dispatch({ type: "leadUpEnded" });
    else if (phase === "reveal") {
      dispatch({ type: "revealEnded" });
      onRevealEnded?.();
    }
  };

  const correctIds = answerResult?.correctOptionIds ??
    (answerResult?.correctOptionId != null ? [answerResult.correctOptionId] : []);

  const stateOf = (optionId: number): PanelState => {
    if (phase !== "result") return selectedId === optionId ? "selected" : "idle";
    // The verdict only with instant feedback; otherwise the player's pick is all there is to show.
    if (!instantFeedback || !answerResult) return selectedId === optionId ? "selected" : "dimmed";
    if (answerResult.status === "Correct") return selectedId === optionId ? "correct" : "dimmed";
    if (correctIds.includes(optionId)) return "correct";
    if (selectedId === optionId && !isTimedOut) return "incorrect";
    return "dimmed";
  };

  const frozen = phase !== "leadUp" && phase !== "reveal" && phase !== "tapToStart";

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex min-h-12 justify-center">
        <AnimatePresence>
          {(phase === "answering" || phase === "awaitingResult") && (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <QuizTimer
                initialTime={question.timeRemainingInSeconds}
                totalTime={question.timeLimitInSeconds}
                onTimeUp={handleTimeUp}
                isPaused={phase !== "answering"}
                size="md"
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <QuestionCard text={question.questionText} />

      {question.mediaHidden && (
        <QuestionMedia mediaUrl={null} mediaType="Video" hidden questionId={question.questionId} />
      )}

      {/* The stage: the video, the frozen frame over it once it stops, and the panels over that. */}
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border-2 border-primary/20 bg-foreground/90">
        {videoSrc && (
          <video
            ref={videoRef}
            key={videoSrc}
            src={videoSrc}
            playsInline
            preload="auto"
            onEnded={partOver}
            // A video this browser can't play — a codec it lacks, a file gone — must not leave
            // the player stuck in front of it: it goes on to the frame and the options (or the
            // result) exactly as if the part had played.
            onError={couldntPlay}
            className="absolute inset-0 h-full w-full object-contain"
            aria-label={phase === "reveal" ? "What really happened" : "The video"}
          />
        )}
        <AnimatePresence>
          {frozen && question.stopFrameUrl && !frameBroken && (
            <motion.img
              key="frame"
              src={question.stopFrameUrl}
              alt=""
              onError={() => setFrameBroken(true)} // no broken-image icon over the panels
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="absolute inset-0 h-full w-full object-contain"
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {optionsVisible(phase) && (
            <motion.div key="panels" className="absolute inset-0" initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <SplitPanels
                options={question.options}
                elapsedMs={phase === "split" ? splitElapsed : SPLIT_MS}
                stateOf={stateOf}
                onPick={handlePick}
                disabled={!canAnswer(phase)}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {phase === "tapToStart" && (
            <motion.div
              key="tap"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 flex items-center justify-center bg-foreground/60"
            >
              <LiftedButton onClick={() => dispatch({ type: "tapped" })} className="flex items-center gap-2 px-6 py-2.5 text-lg">
                <Play className="h-4 w-4" aria-hidden="true" />
                Tap to start
              </LiftedButton>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence initial={false}>
        {unplayable && (
          <motion.p
            key="unplayable"
            role="status"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="flex items-center justify-center gap-1.5 overflow-hidden text-sm text-muted-foreground"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            This video couldn&apos;t be played here — answer from the options.
          </motion.p>
        )}
      </AnimatePresence>

      {question.questionId != null && (
        <div className="flex justify-end">
          <ReportButton questionId={question.questionId} />
        </div>
      )}

      {(phase === "answering" || phase === "awaitingResult") && (
        <QuizSubmitButton
          onSubmit={() => submit(selectedId)}
          canSubmit={selectedId != null}
          isSubmitting={isSubmitting}
          answered={phase === "awaitingResult"}
          isTimedOut={isTimedOut}
          hint={selectedId != null ? "Tap your pick again to lock it in" : "What happens next?"}
        />
      )}

      <AnimatePresence>
        {phase === "result" && instantFeedback && answerResult && (
          <motion.div key="feedback" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
            <FeedbackDisplay result={answerResult} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
