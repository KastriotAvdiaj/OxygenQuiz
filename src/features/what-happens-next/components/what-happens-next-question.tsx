import { useEffect, useReducer, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Play } from "lucide-react";
import { cn } from "@/utils/cn";
import { ExplanationNote } from "@/common/QuestionExplanation";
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
  /**
   * The quiz is all clips and plays full-screen (`QuizSession.allWhatHappensNext`): the video is
   * the whole page, the question is a title over it, the verdict sits where the panels meet, and
   * a pick is locked in by tapping it again (no Submit button). Otherwise the stage is the usual
   * card-width box, so a mixed quiz doesn't jump between layouts.
   */
  fullScreen?: boolean;
}

/**
 * A what-happens-next question being played (docs/quiz/what-happens-next-questions.md, ADR 0048):
 * the lead-up plays with its sound, freezes on the stop frame, four options pop up over it one by
 * one with the clock where they meet, and after the answer the options fade out and the reveal
 * plays on. Only then does the result fade in — the reveal is the punchline.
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
  fullScreen = false,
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
  const showVerdict = fullScreen && phase === "result" && instantFeedback && !!answerResult;

  const center =
    phase === "answering" ? (
      <QuizTimer
        initialTime={question.timeRemainingInSeconds}
        totalTime={question.timeLimitInSeconds}
        onTimeUp={handleTimeUp}
        display="number"
      />
    ) : showVerdict ? (
      <Verdict result={answerResult!} />
    ) : null;

  // The stage. Black, not a theme colour: it is the video's letterbox, which stays black in
  // either theme (the one raw colour here — CLAUDE.md, "raw colour last").
  const stage = (
    <div
      className={cn(
        "relative w-full overflow-hidden bg-black",
        fullScreen ? "h-full" : "aspect-video rounded-xl border-2 border-primary/20",
      )}
    >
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

      {/* The options pop up one by one, fade out the moment the answer is given, and the
          whole grid fades back in for the result, after the reveal. */}
      <AnimatePresence>
        {optionsVisible(phase) && (
          <motion.div
            key={phase === "result" ? "result" : "panels"}
            className="absolute inset-0"
            initial={{ opacity: phase === "result" ? 0 : 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: phase === "result" ? 0.35 : 0.25 }}
          >
            <SplitPanels
              options={question.options}
              elapsedMs={phase === "split" ? splitElapsed : SPLIT_MS}
              stateOf={stateOf}
              onPick={handlePick}
              disabled={!canAnswer(phase)}
              center={center}
              popIn={phase !== "result"}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {fullScreen && (
        <>
          {/* The question, as a title over the picture. The quiz's Leave sits in the top-left
              corner over this, so the title keeps clear of both corners. */}
          <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent px-16 pb-10 pt-4 sm:px-24">
            <h2 className="text-center font-quiz text-lg font-bold leading-tight text-white [text-shadow:0_1px_4px_rgb(0_0_0/0.6)] sm:text-2xl">
              {question.questionText}
            </h2>
          </div>
          {question.questionId != null && (
            <div className="absolute right-3 top-3 rounded-md bg-black/40 text-white">
              <ReportButton questionId={question.questionId} />
            </div>
          )}
        </>
      )}

      <AnimatePresence>
        {phase === "tapToStart" && (
          <motion.div
            key="tap"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 flex items-center justify-center bg-black/60"
          >
            <LiftedButton onClick={() => dispatch({ type: "tapped" })} className="flex items-center gap-2 px-6 py-2.5 text-lg">
              <Play className="h-4 w-4" aria-hidden="true" />
              Tap to start
            </LiftedButton>
          </motion.div>
        )}
      </AnimatePresence>

      {fullScreen && <UnplayableNotice show={unplayable} overlay />}
    </div>
  );

  if (fullScreen) return <div className="h-full w-full">{stage}</div>;

  return (
    <div className="space-y-3 sm:space-y-5">
      <QuestionCard text={question.questionText} />

      {question.mediaHidden && (
        <QuestionMedia mediaUrl={null} mediaType="Video" hidden questionId={question.questionId} />
      )}

      {stage}

      <UnplayableNotice show={unplayable} />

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

/** Says a part couldn't be played — under the stage, or over its foot when the stage is the page. */
function UnplayableNotice({ show, overlay = false }: { show: boolean; overlay?: boolean }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.p
          key="unplayable"
          role="status"
          initial={{ opacity: 0, height: overlay ? "auto" : 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: overlay ? "auto" : 0 }}
          transition={{ duration: 0.2 }}
          className={cn(
            "flex items-center justify-center gap-1.5 overflow-hidden text-sm",
            overlay
              ? "absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1.5 text-white"
              : "text-muted-foreground",
          )}
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          This video couldn&apos;t be played here — answer from the options.
        </motion.p>
      )}
    </AnimatePresence>
  );
}

/**
 * The verdict where the panels meet, full-screen — the card layout shows `FeedbackDisplay` under
 * the stage instead. The panels around it already show which answer was right; this says how it
 * went and, when the author wrote one, why.
 */
function Verdict({ result }: { result: InstantFeedbackAnswerResult }) {
  const heading = result.status === "Correct" ? "Correct!" : result.status === "TimedOut" ? "Time's up" : "Not quite";
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25, delay: 0.2 }}
      className="pointer-events-auto flex max-w-sm flex-col items-center gap-2 rounded-xl bg-background/95 px-5 py-3 text-center text-foreground shadow-lg"
    >
      <p className="text-2xl font-bold">{heading}</p>
      {result.scoreAwarded > 0 && <p className="text-sm font-semibold text-primary">+{result.scoreAwarded} points</p>}
      {result.explanation && <ExplanationNote explanation={result.explanation} />}
    </motion.div>
  );
}
