import { useEffect, useReducer, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Pause, Play } from "lucide-react";
import { audio } from "@/lib/audio";
import { applyClipVolume, useClipVolume } from "../clip-volume";
import { OPTION_COLOURS, OPTION_LETTERS } from "../option-colours";
import { VolumeControl } from "./volume-control";
import { VideoCredit } from "./video-credit";
import { creditFrom } from "@/features/media/api/upload-media";
import { cn } from "@/utils/cn";
import { ExplanationNote } from "@/common/QuestionExplanation";
import { LiftedButton } from "@/common/LiftedButton";
import { QuestionMedia } from "@/common/QuestionMedia";
import { ReportButton } from "@/features/reports/components/report-dialog";
import type { CurrentQuestion, InstantFeedbackAnswerResult } from "@/types/quiz-session-types";
import { QuestionCard } from "@/pages/Quiz/Sessions/components/quiz-taking-process/question-card";
import { QuizTimer } from "@/pages/Quiz/Sessions/components/quiz-taking-process/quiz-timer";
import { QuizSubmitButton } from "@/pages/Quiz/Sessions/components/quiz-taking-process/quiz-submit-button";
import {
  answerShown,
  canAnswer,
  initialPhase,
  nextPhase,
  optionsVisible,
  REWIND_MS,
  showsStopFrame,
  type PlayEvent,
  type PlayPhase,
} from "../play-phase";
import {
  ANSWER_FADE_MS,
  ANSWER_GLIDE_MS,
  ANSWER_IN_MS,
  COUNTDOWN_MS,
  countdownAt,
  FREEZE_MS,
  OPTIONS_AT_MS,
  QUESTION_AT_MS,
  QUESTION_FLOAT_MS,
  QUESTION_FLOATS_AT_MS,
  REWIND_HOLD_MS,
  SPLIT_MS,
} from "../timing";
import { PANEL_TEXT, SplitPanels, type PanelState } from "./split-panels";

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
  /** Which question this is, and of how many — said over the countdown ("Question 2 of 5"). */
  questionNumber?: number;
  totalQuestions?: number;
}

/**
 * A what-happens-next question being played (docs/quiz/what-happens-next-questions.md, ADR 0048):
 * the lead-up plays with its sound, freezes on the stop frame, four options pop up over it one by
 * one with the clock where they meet. After the answer the options fade out, the clip goes back
 * three seconds and plays on — and the moment it crosses the stop point into the reveal, the
 * correct answer appears in the middle, in its own colour, with the video still playing behind:
 * *You got it!*, or *You got it wrong, the correct answer was:*. The reveal is the punchline.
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
  questionNumber,
  totalQuestions,
}: WhatHappensNextQuestionProps) {
  const leadUpUrl = question.mediaHidden ? null : question.mediaUrl;
  const [phase, dispatch] = useReducer(
    (p: PlayPhase, e: PlayEvent) => nextPhase(p, e),
    startAt ?? initialPhase(!!leadUpUrl),
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [splitElapsed, setSplitElapsed] = useState(startAt && startAt !== "split" ? SPLIT_MS : 0);
  const leadUpRef = useRef<HTMLVideoElement | null>(null);
  const revealRef = useRef<HTMLVideoElement | null>(null);
  const volume = useClipVolume();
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

  /** The reveal failed to load while it waited unseen — skip it as if there were none. */
  const [revealBroken, setRevealBroken] = useState(false);
  const revealUrl = revealBroken ? null : (answerResult?.revealUrl ?? null);
  /** The reveal is the picture from its first frame on — and its last frame stays under the result. */
  const revealOnScreen = !!revealUrl && (phase === "reveal" || phase === "result");
  const videoSrc = phase === "reveal" ? revealUrl : leadUpUrl;

  // The video element is the outside system: play it whenever a phase wants it playing. Sound
  // needs a user gesture first; pressing Play to start the quiz is one, but a reload isn't, and
  // then the browser refuses — the player taps once and it is allowed for the rest of the page.
  useEffect(() => {
    const video = phase === "reveal" ? revealRef.current : leadUpRef.current;
    if (!video || (phase !== "leadUp" && phase !== "reveal" && phase !== "rewind")) return;
    const start = () => {
      video.play()?.catch((error: DOMException) => {
        if (error?.name === "NotAllowedError") dispatch({ type: "autoplayBlocked" });
        // Anything else — no decoder for the codec, a file that's gone — means this part will never
        // play; the media element reports it as `error` too, but not always before or after this.
        else couldntPlay();
      });
    };
    if (phase === "rewind") {
      // A beat on the stop frame while the options fade (timing.ts), then back REWIND_MS from the
      // stop point — the lead-up's end — and play up to it again.
      const hold = setTimeout(() => {
        const durationMs = Number.isFinite(video.duration) ? video.duration * 1000 : (question.leadUpDurationMs ?? 0);
        video.currentTime = Math.max(0, durationMs - REWIND_MS) / 1000;
        start();
      }, REWIND_HOLD_MS);
      return () => clearTimeout(hold);
    }
    video.currentTime = 0;
    start();
    // partOver is recreated each render; the phase and source are what this effect follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, videoSrc]);

  // The countdown's clock: 3, 2, 1 — a tick on each, if sound effects are on — then the clip.
  // The server waited it out too (WhatHappensNextRules.CountdownMs).
  const [count, setCount] = useState<3 | 2 | 1>(3);
  useEffect(() => {
    if (phase !== "countdown") return;
    const started = performance.now();
    let shown = 0;
    let frame = requestAnimationFrame(function tick(now) {
      const elapsed = now - started;
      const n = countdownAt(elapsed);
      if (n !== shown) {
        shown = n;
        setCount(n);
        audio.play("tick");
      }
      if (elapsed >= COUNTDOWN_MS) dispatch({ type: "countdownDone" });
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  // From the stop point to the clock (timing.ts): the freeze, the question's entrance, the options
  // popping up — then the answering starts, the moment the server started this question's clock
  // (WhatHappensNextRules.SplitAnimationMs).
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

  /** The last seconds can be played again: there is a lead-up, and this browser could play it. */
  const canRewind = !!leadUpUrl && !unplayable;

  const submit = (optionId: number | null) => {
    if (!canAnswer(phase)) return;
    dispatch({ type: "answered", rewind: canRewind });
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
    dispatch({ type: "answered", rewind: canRewind });
    onSubmit(null, undefined, true);
  };

  /** The part on screen can't be played here — a codec this browser lacks, a file that won't load. */
  const couldntPlay = () => {
    setUnplayable(true);
    partOver(false);
  };

  /** The part on screen has finished — played to its end (`stopped`), or found unplayable. */
  const partOver = (stopped = true) => {
    if (phase === "leadUp" || phase === "tapToStart") {
      // The freeze: a snap marks it, so the stop reads as meant, not as the video breaking.
      if (stopped && phase === "leadUp") audio.play("freeze");
      dispatch({ type: "leadUpEnded" });
    }
    else if (phase === "rewind")
      dispatch({ type: "rewindEnded", result: answerResult ? { revealUrl } : null });
    else if (phase === "reveal") {
      dispatch({ type: "revealEnded" });
      onRevealEnded?.();
    }
  };

  const stateOf = (optionId: number): PanelState => (selectedId === optionId ? "selected" : "idle");

  const frozen = showsStopFrame(phase);
  const at = phase === "split" ? splitElapsed : SPLIT_MS;
  /** The ⏸ at the stop point: alone in the middle, then moved up over the question, gone as it floats. */
  const paused = phase === "split" && !!leadUpUrl && at < QUESTION_FLOATS_AT_MS;
  const pauseMovedUp = at >= FREEZE_MS;
  /** Where the question is: not yet (the clip plays clean), big in the middle, or up top for good. */
  const questionAt: "none" | "centre" | "top" =
    phase === "countdown" || phase === "tapToStart" || phase === "leadUp" || (phase === "split" && at < QUESTION_AT_MS)
      ? "none"
      : phase === "split" && at < QUESTION_FLOATS_AT_MS
        ? "centre"
        : "top";
  const questionCentred = questionAt === "centre";
  const questionUp = questionAt === "top";
  const center =
    phase === "answering" ? (
      <QuizTimer
        initialTime={question.timeRemainingInSeconds}
        totalTime={question.timeLimitInSeconds}
        onTimeUp={handleTimeUp}
        display="number"
      />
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
      {/* Two video elements: the lead-up, and the reveal — mounted unseen the moment the answer
          comes back, so it has loaded by the time the replay reaches the stop point and the cut
          between them is instant (swapping one element's src there loaded it from cold, a lag). */}
      {leadUpUrl && (
        <video
          ref={(el) => {
            leadUpRef.current = el;
            // The player's own sound setting, on whichever part is playing. A new function each
            // render, so React calls it again after every render — and a changed volume applies.
            applyClipVolume(el, volume);
          }}
          key={leadUpUrl}
          src={leadUpUrl}
          playsInline
          preload="auto"
          data-active={!revealOnScreen}
          onEnded={() => { if (phase !== "reveal") partOver(); }}
          // A video this browser can't play — a codec it lacks, a file gone — must not leave
          // the player stuck in front of it: it goes on to the frame and the options (or the
          // result) exactly as if the part had played.
          onError={() => { if (!revealOnScreen) couldntPlay(); }}
          className={cn("absolute inset-0 h-full w-full object-contain", revealOnScreen && "invisible")}
          aria-label="The video"
          aria-hidden={revealOnScreen || undefined}
        />
      )}
      {revealUrl && (
        <video
          ref={(el) => {
            revealRef.current = el;
            applyClipVolume(el, volume);
          }}
          key={revealUrl}
          src={revealUrl}
          playsInline
          preload="auto"
          data-active={revealOnScreen}
          onEnded={() => { if (phase === "reveal") partOver(); }}
          // Failing while it waits unseen: there is no reveal to show. Failing on screen: as above.
          onError={() => { if (phase === "reveal") couldntPlay(); else setRevealBroken(true); }}
          className={cn("absolute inset-0 h-full w-full object-contain", !revealOnScreen && "invisible")}
          aria-label="What really happened"
          aria-hidden={!revealOnScreen || undefined}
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

      {/* 3, 2, 1 over the clip's first frame. */}
      <AnimatePresence>
        {phase === "countdown" && (
          <motion.div
            key="countdown"
            className="absolute inset-0 flex items-center justify-center bg-black/40"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            role="timer"
            aria-label={`${questionNumber ? `Question ${questionNumber} starts` : "Starting"} in ${count}`}
          >
            {questionNumber != null && (
              <p
                className="absolute inset-x-0 top-[22%] text-center font-quiz text-xl font-bold text-white [text-shadow:0_2px_8px_rgb(0_0_0/0.7)] sm:text-3xl"
                aria-hidden="true"
              >
                {questionNumber === 1 ? "First question" : totalQuestions === questionNumber ? "Last question" : `Question ${questionNumber}`}
                {totalQuestions != null && totalQuestions > 1 && (
                  <span className="mt-1 block text-sm font-semibold opacity-80 sm:text-base">
                    {questionNumber} of {totalQuestions}
                  </span>
                )}
              </p>
            )}
            <AnimatePresence mode="popLayout">
              <motion.span
                key={count}
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.6 }}
                transition={{ duration: 0.3, ease: [0.34, 1.56, 0.64, 1] }}
                className="font-quiz text-7xl font-bold text-white [text-shadow:0_4px_16px_rgb(0_0_0/0.6)] sm:text-9xl"
              >
                {count}
              </motion.span>
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The freeze: a flash and a ⏸ in the middle, so the stop reads as meant. When the question
          comes in, the ⏸ moves up to make room for it; it fades as the question floats away. */}
      <AnimatePresence>
        {paused && (
          <motion.div
            key="freeze"
            className="pointer-events-none absolute inset-0"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: QUESTION_FLOAT_MS / 2000 }}
          >
            <motion.div
              className="absolute inset-0 bg-white"
              initial={{ opacity: 0.7 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <motion.span
                className="flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-white sm:h-20 sm:w-20"
                initial={{ opacity: 0, scale: 0.5, y: "0%" }}
                animate={{ opacity: 1, scale: 1, y: pauseMovedUp ? "-170%" : "0%" }}
                transition={{
                  opacity: { duration: 0.2 },
                  scale: { duration: 0.25, ease: [0.34, 1.56, 0.64, 1] },
                  y: { duration: 0.35, ease: [0.4, 0, 0.2, 1] },
                }}
              >
                <Pause className="h-8 w-8 fill-white sm:h-10 sm:w-10" aria-label="Paused" />
              </motion.span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The question pops up in the middle, under the ⏸, then shrinks and floats to the top.
          Full-screen it is one element the whole way — moved and scaled, never swapped for the
          title (a shared-layout swap between two font sizes flashed oversized while it travelled).
          In the card layout it goes up and out towards the question card above the stage. */}
      {fullScreen ? (
        <AnimatePresence>
          {questionAt !== "none" && (
            <motion.p
              key="question"
              initial={questionCentred ? { opacity: 0, scale: 0.6, top: "50%", y: "-50%" } : false}
              animate={
                questionCentred
                  ? { opacity: 1, scale: 1, top: "50%", y: "-50%" }
                  : { opacity: 1, scale: 0.55, top: "0%", y: "0%" }
              }
              exit={{ opacity: 0 }}
              transition={
                questionCentred
                  ? { duration: 0.3, ease: [0.34, 1.56, 0.64, 1] }
                  : { duration: QUESTION_FLOAT_MS / 1000, ease: [0.45, 0, 0.2, 1] }
              }
              className="pointer-events-none absolute inset-x-0 z-[1] px-8 pt-2 text-center font-quiz text-3xl font-bold leading-tight text-white [text-shadow:0_2px_10px_rgb(0_0_0/0.7)] sm:text-5xl"
              aria-hidden="true"
            >
              {question.questionText}
            </motion.p>
          )}
        </AnimatePresence>
      ) : (
        <AnimatePresence>
          {questionCentred && (
            <motion.div
              key="question-centre"
              className="pointer-events-none absolute inset-0 flex items-center justify-center px-8"
              initial={{ opacity: 1 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: "-40%", scale: 0.6 }}
              transition={{ duration: QUESTION_FLOAT_MS / 1000, ease: [0.45, 0, 0.2, 1] }}
            >
              <motion.p
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.3, ease: [0.34, 1.56, 0.64, 1] }}
                className="text-center font-quiz text-3xl font-bold leading-tight text-white [text-shadow:0_2px_10px_rgb(0_0_0/0.7)] sm:text-5xl"
                aria-hidden="true"
              >
                {question.questionText}
              </motion.p>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* The options pop up one by one and fade out the moment the answer is given. */}
      <AnimatePresence>
        {optionsVisible(phase) && !(phase === "split" && at < OPTIONS_AT_MS) && (
          <motion.div
            key="panels"
            className="absolute inset-0"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: ANSWER_FADE_MS / 1000, ease: [0.4, 0, 0.2, 1] }}
          >
            <SplitPanels
              options={question.options}
              elapsedMs={phase === "split" ? at - OPTIONS_AT_MS : SPLIT_MS}
              stateOf={stateOf}
              onPick={handlePick}
              disabled={!canAnswer(phase)}
              center={center}
              fullScreen={fullScreen}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* The answer, from the first frame of the reveal — over it as it plays, and after. */}
      <AnimatePresence>
        {answerShown(phase) && (
          <AnswerReveal
            key="answer"
            options={question.options}
            result={instantFeedback ? answerResult : null}
            pickedId={selectedId}
            timedOut={isTimedOut}
            fullScreen={fullScreen}
          />
        )}
      </AnimatePresence>

      {/* Sound, whenever there is something to hear — over the bottom-right corner. */}
      {!question.mediaHidden && <VolumeControl className="absolute bottom-3 right-3 z-10" />}
      {/* A free library clip's credit, opposite the volume (docs/media/free-video-sources.md §3). */}
      {!question.mediaHidden && creditFrom(question.mediaCredit, question.mediaCreditUrl) && (
        <VideoCredit
          credit={creditFrom(question.mediaCredit, question.mediaCreditUrl)!}
          className="absolute bottom-3 left-3 z-10"
        />
      )}

      {fullScreen && (
        <>
          {/* The title's shade, from when the question floats up — the question itself is the one
              element above, moved there. The heading is always in the page for screen readers. The
              quiz's Leave sits in the top-left corner over this, so the title keeps clear of both. */}
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 to-transparent transition-opacity duration-500 sm:h-32",
              questionUp ? "opacity-100" : "opacity-0",
            )}
          />
          <h2 className="sr-only">{question.questionText}</h2>
          {question.questionId != null && (
            <ReportButton
              questionId={question.questionId}
              className="absolute right-3 top-3 z-10 gap-1.5 rounded-md bg-black/50 px-2.5 py-1.5 text-xs text-white/90 hover:bg-black/70 hover:text-white"
            />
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
          hint={selectedId != null ? "Tap your pick again to lock it in" : "Pick your answer"}
          pinned={false}
        />
      )}

      {/* The why, when the author wrote one — under the card-size stage, where it has room (the
          full-screen layout puts it in the answer card). */}
      <AnimatePresence>
        {answerShown(phase) && instantFeedback && answerResult?.explanation && (
          <motion.div key="why" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
            <ExplanationNote explanation={answerResult.explanation} />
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
 * The answer, from the moment the reveal starts, with the video still playing behind it
 * (docs/quiz/what-happens-next-questions.md, "After the answer"): **the correct option's own
 * panel** — the same size (a quarter of the picture), the same see-through colour, the same letter
 * and text — slid from its corner to the middle. The same whether the player was right or not;
 * the words above it say how it went: *You got it!*, or *You got it wrong, the correct answer
 * was:*. Without instant feedback the verdict is held, so it is the player's own pick.
 */
function AnswerReveal({
  options,
  result,
  pickedId,
  timedOut,
  fullScreen,
}: {
  options: { id: number; text: string }[];
  /** Null without instant feedback — the verdict is held. */
  result: InstantFeedbackAnswerResult | null;
  pickedId: number | null;
  timedOut: boolean;
  fullScreen: boolean;
}) {
  const correctIds = result?.correctOptionIds ?? (result?.correctOptionId != null ? [result.correctOptionId] : []);
  // A right answer comes back without the key (the API sends it only on a miss) — but then the
  // player's own pick is the correct option.
  const shownId = result ? (result.status === "Correct" ? (pickedId ?? correctIds[0]) : correctIds[0]) : pickedId;
  const index = options.findIndex((o) => o.id === shownId);
  const option = index >= 0 ? options[index] : null;

  const heading = result
    ? result.status === "Correct"
      ? "You got it!"
      : result.status === "TimedOut" || timedOut
        ? "Time's up, the correct answer was:"
        : "You got it wrong, the correct answer was:"
    : option
      ? "Your answer:"
      : "Time's up";

  // Where the panel was: its corner of the 2 × 2 grid, as an offset of its own size from the middle.
  const fromX = index % 2 === 0 ? "-50%" : "50%";
  const fromY = index < 2 ? "-50%" : "50%";

  return (
    <motion.div
      className="pointer-events-none absolute inset-0"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: ANSWER_IN_MS / 1000, ease: "easeOut" }}
      role="status"
    >
      {/* How it went — in the quarter above the panel. */}
      <div className="absolute inset-x-0 top-0 flex h-1/4 items-end justify-center px-6 pb-2">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: ANSWER_IN_MS / 1000, delay: 0.15, ease: "easeOut" }}
          className={cn(
            "text-center font-bold leading-tight text-white [text-shadow:0_2px_8px_rgb(0_0_0/0.8)]",
            fullScreen ? "text-xl sm:text-3xl" : "text-base sm:text-2xl",
          )}
        >
          {heading}
        </motion.p>
      </div>
      {option && (
        <motion.div
          initial={{ x: fromX, y: fromY, scale: 0.9 }}
          animate={{ x: 0, y: 0, scale: 1 }}
          transition={{ duration: ANSWER_GLIDE_MS / 1000, ease: [0.22, 1, 0.36, 1] }}
          // The panel's own look (split-panels.tsx), in the middle quarter.
          className={cn(
            "absolute left-1/4 top-1/4 flex h-1/2 w-1/2 flex-col items-center justify-center gap-1 px-3 py-2 text-center text-white sm:px-6",
            OPTION_COLOURS[index].panel,
          )}
        >
          <span className={cn(PANEL_TEXT[fullScreen ? "fullScreen" : "card"].letter, "font-bold opacity-90 [text-shadow:0_1px_2px_rgb(0_0_0/0.5)]")}>
            {OPTION_LETTERS[index]}
          </span>
          <span className={cn(PANEL_TEXT[fullScreen ? "fullScreen" : "card"].text, "break-words font-quiz font-semibold leading-tight [text-shadow:0_1px_3px_rgb(0_0_0/0.7)]")}>
            {option.text}
          </span>
        </motion.div>
      )}
      {/* The points, and full-screen the why — in the quarter below. */}
      <div className="absolute inset-x-0 bottom-0 flex h-1/4 flex-col items-center gap-2 px-6 pt-2">
        {result && result.scoreAwarded > 0 && (
          <motion.p
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35, delay: ANSWER_GLIDE_MS / 1000, ease: [0.34, 1.56, 0.64, 1] }}
            className="rounded-full bg-black/50 px-3 py-1 text-sm font-semibold text-white"
          >
            +{result.scoreAwarded} points
          </motion.p>
        )}
        {fullScreen && result?.explanation && (
          <div className="pointer-events-auto max-w-md rounded-xl bg-background/95 p-3 text-left text-foreground shadow-lg">
            <ExplanationNote explanation={result.explanation} />
          </div>
        )}
      </div>
    </motion.div>
  );
}
