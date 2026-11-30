import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  Clapperboard,
  Eye,
  Film,
  HelpCircle,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  Trash2,
  Upload,
} from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/utils/cn";
import { useVideoCut, type VideoCutSelection } from "../api/video-cuts";
import {
  FRAME_MS,
  formatMs,
  frameAt,
  limitFrom,
  moveHandle,
  precheckVideo,
  validateCut,
  type CutTimes,
} from "../cut-rules";
import {
  chooseVideo,
  enterEditor,
  leave,
  registerEditor,
  removeVideo,
  setCutTimes,
  useVideoCutSession,
  videoMetadataLoaded,
  type SessionKey,
} from "../video-cut-sessions";
import { CutScrubber, type CutGuideStep } from "./cut-scrubber";
import { CutGuide } from "./cut-guide";
import { cutGuideFlag } from "../cut-guide-flag";
import { PageSpotlight } from "@/common/page-spotlight";

interface VideoCutEditorProps {
  value: VideoCutSelection | null;
  /**
   * The question's video changed. May be called after the editor has unmounted — a cut made
   * because the author left the question (video-cut-sessions.ts) — so it must write somewhere
   * that outlives the editor (the builder's `patchDraft`).
   */
  onChange: (value: VideoCutSelection | null) => void;
  /** The field's error from the form, shown under the editor. */
  error?: string;
  /**
   * Which question this is, so its video work survives the editor unmounting (the builder shows
   * one question at a time). Without one the work lasts as long as the editor.
   */
  sessionKey?: SessionKey;
}

/**
 * A what-happens-next question's video (docs/quiz/what-happens-next-questions.md, "Authoring"):
 * upload a video from your device, drag the three handles — start, stop point, reveal end — and
 * preview both parts exactly as a player will see them, then ask for the cut. The editor plays the
 * file from your own disk the whole time: the uploaded source is never served back, because it
 * holds the answer.
 *
 * The work itself — file, handles, upload, cut requests — lives in `video-cut-sessions.ts`, keyed
 * by question, so opening another question loses none of it. There is no confirm button: the cut
 * saves itself once the handles rest.
 *
 * This component is the view:
 * - **the preview**, played and paused from the main row (or a click on the video), at 1×, 2× or
 *   4×. Playing from before the stop point always **stops at the stop point**; from there, at the
 *   reveal end — the way a player will see it, wherever the author started.
 * - **the scrubber**: moving a handle shows its frame, so the stop point is picked by looking at
 *   it; the stop point also steps a frame at a time. Paused on the stop point, the preview shows
 *   the exact picture the player's video freezes on (`frameAt`).
 * - the two-step **walkthrough** of the handles, the page blurred round the scrubber — once per
 *   browser, every time in development;
 * - the cut's **status**.
 *
 * The cut is made on the server in the background. The question can be saved while it is still
 * processing; it waits and is attached when the cut is ready (the author is notified).
 */
/** Speeds the preview offers — faster to scrub through a long source. */
const RATES = [1, 2, 4] as const;
type Rate = (typeof RATES)[number];

export function VideoCutEditor({ value, onChange, error, sessionKey }: VideoCutEditorProps) {
  const ownKey = useId();
  const key = sessionKey ?? ownKey;
  const session = useVideoCutSession(key);
  const [problem, setProblem] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  /** Which handle the playing preview stops at — decided when it starts playing. */
  const [playUntil, setPlayUntil] = useState<"stopMs" | "endMs" | null>(null);
  const [rate, setRate] = useState<Rate>(1);
  const [guide, setGuide] = useState<CutGuideStep | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  /** What the walkthrough keeps sharp: the scrubber. */
  const spotRef = useRef<HTMLDivElement>(null);
  const cutStatus = useVideoCut(value?.cutId);

  // The session store is outside React: tell it which question's editor is showing, what that
  // question's cut is and where a new one goes — and, when this editor goes, that it was left.
  useEffect(() => {
    registerEditor(key, value, onChange);
  });
  useEffect(() => {
    enterEditor(key);
    return () => leave(key);
  }, [key]);

  const times = session?.times ?? null;
  const durationMs = session?.source?.durationMs ?? session?.durationMs ?? 0;
  const cutProblem = useMemo(() => (times && durationMs ? validateCut(times, durationMs) : null), [times, durationMs]);

  // Stops the playing preview on its limit to the frame. timeupdate comes only every ~250 ms (and
  // at 4× that is a second of video), so it would stop late and show a frame past the stop point;
  // the browser's frame clock is the external system checked here.
  useEffect(() => {
    const video = videoRef.current;
    if (!playing || !playUntil || !video || !times) return;
    const limit = times[playUntil];
    let frame = requestAnimationFrame(function check() {
      if (video.currentTime * 1000 >= limit) {
        video.pause();
        video.currentTime = frameAt(playUntil, times) / 1000;
        setPlayhead(limit);
        return;
      }
      frame = requestAnimationFrame(check);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, playUntil, times]);

  const choose = (file: File | undefined) => {
    if (!file) return;
    const reason = precheckVideo(file);
    if (reason) {
      setProblem(reason);
      return;
    }
    if (value) onChange(null); // the cut chosen so far was of the other video
    setProblem(null);
    setPlayhead(null);
    setPlaying(false);
    chooseVideo(key, file);
  };

  const remove = () => {
    onChange(null);
    removeVideo(key);
    setProblem(null);
    setPlayhead(null);
    setPlaying(false);
  };

  const handleMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    const firstTime = session?.durationMs == null;
    const reason = videoMetadataLoaded(key, Math.round(video.duration * 1000));
    if (reason) {
      setProblem(reason);
      return;
    }
    video.playbackRate = rate; // a new element (the question was opened again) starts at 1×
    setPlayhead(Math.round(video.currentTime * 1000));
    if (firstTime && !cutGuideFlag.seen()) setGuide("whole");
  };

  const changeGuide = (step: CutGuideStep | null) => {
    setGuide(step);
    if (step === null) cutGuideFlag.markSeen();
  };

  /** Plays from `fromMs` (or where the preview is), stopping at the next limit — `limitFrom`. */
  const play = (fromMs?: number) => {
    const video = videoRef.current;
    if (!video || !times) return;
    if (fromMs !== undefined) video.currentTime = fromMs / 1000;
    setPlayUntil(limitFrom(video.currentTime * 1000, times));
    video.playbackRate = rate;
    void video.play();
  };

  const pause = () => videoRef.current?.pause();
  const togglePlay = () => (playing ? pause() : play());

  /** Moves the video, without changing the cut. Playing, it then stops at the next limit from there. */
  const seek = (ms: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = ms / 1000;
    setPlayhead(ms);
    if (times && !video.paused) setPlayUntil(limitFrom(ms, times));
  };

  /** A handle moved: the preview pauses on its frame, so the author sees what they are picking. */
  const changeTimes = (next: CutTimes) => {
    const moved = (["startMs", "stopMs", "endMs"] as const).find((h) => next[h] !== times?.[h]);
    setCutTimes(key, next);
    const video = videoRef.current;
    if (!moved || !video) return;
    video.pause();
    video.currentTime = frameAt(moved, next) / 1000;
    setPlayhead(next[moved]);
  };

  const stepStop = (frames: number) => {
    if (times) changeTimes(moveHandle(times, "stopMs", times.stopMs + frames * FRAME_MS, durationMs));
  };

  const changeRate = (next: Rate) => {
    setRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (video) setPlayhead(video.currentTime * 1000);
  };

  const status = cutStatus.data?.status ?? (value ? "Processing" : null);
  const shownProblem = problem ?? session?.problem ?? error;

  return (
    <div className="space-y-3">
      {!session && !value && (
        <label
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-muted-foreground/30 bg-muted/30 px-4 py-8 text-center transition-colors hover:border-primary/50",
            "focus-within:ring-2 focus-within:ring-ring",
          )}
        >
          <Clapperboard className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
          <span className="flex items-center gap-2 font-medium text-foreground">
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload a video
          </span>
          <span className="text-xs text-muted-foreground">MP4, MOV or WebM — up to 3 minutes and 200 MB. You'll pick the 25 seconds to use.</span>
          <input
            type="file"
            accept="video/*"
            className="sr-only"
            aria-label="Upload a video"
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>
      )}

      {session && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm">
            <Film className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-foreground" title={session.file.name}>
              {session.file.name}
            </span>
            <label
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-primary",
                "focus-within:ring-2 focus-within:ring-ring",
              )}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Change video
              <input
                type="file"
                accept="video/*"
                className="sr-only"
                aria-label="Change video"
                onChange={(e) => {
                  choose(e.target.files?.[0]);
                  e.target.value = ""; // so choosing the same file again still counts
                }}
              />
            </label>
            <button
              type="button"
              onClick={remove}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Remove video
            </button>
          </div>
          <div className="relative">
            <video
              ref={videoRef}
              src={session.url}
              playsInline
              onLoadedMetadata={handleMetadata}
              onTimeUpdate={handleTimeUpdate}
              onSeeked={handleTimeUpdate}
              onPlay={() => setPlaying(true)}
              onPause={() => {
                setPlaying(false);
                setPlayUntil(null);
              }}
              onEnded={() => setPlaying(false)}
              onClick={togglePlay}
              className="aspect-video w-full cursor-pointer rounded-xl border-2 border-primary/20 bg-foreground/90 object-contain"
            />
            {times && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? "Pause" : "Play"}
                className={cn(
                  "absolute bottom-3 left-3 flex h-9 w-9 items-center justify-center rounded-full bg-background/90 text-foreground shadow transition-opacity duration-200",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  playing ? "opacity-60 hover:opacity-100" : "opacity-100",
                )}
              >
                {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              </button>
            )}
          </div>
          {session.uploading && (
            <div className="space-y-1">
              <Progress value={session.progress * 100} aria-label="Uploading the video" />
              <p className="text-xs text-muted-foreground">Uploading… {Math.round(session.progress * 100)}%</p>
            </div>
          )}
          {times && durationMs > 0 && (
            <>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => changeGuide("whole")}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-primary"
                >
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  How the handles work
                </button>
              </div>
              <div ref={spotRef}>
                <CutScrubber
                  durationMs={durationMs}
                  value={times}
                  onChange={changeTimes}
                  onStepStop={stepStop}
                  playheadMs={playhead}
                  onSeek={seek}
                  guide={guide}
                />
              </div>
              <PageSpotlight open={guide !== null} target={spotRef} onClose={() => changeGuide(null)}>
                {guide && <CutGuide step={guide} onStep={changeGuide} />}
              </PageSpotlight>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <LiftedButton
                  type="button"
                  onClick={togglePlay}
                  outerClassName="w-28"
                  className="flex w-full items-center justify-center gap-2 px-3 py-1 text-sm"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                  {playing ? "Pause" : "Play"}
                </LiftedButton>
                <LiftedButton
                  type="button"
                  onClick={() => play(times.startMs)}
                  className="flex items-center gap-2 bg-muted px-3 py-1 text-sm text-foreground"
                  liftColor="muted-foreground"
                >
                  <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
                  From the start
                </LiftedButton>
                <LiftedButton
                  type="button"
                  onClick={() => play(times.stopMs)}
                  className="flex items-center gap-2 bg-muted px-3 py-1 text-sm text-foreground"
                  liftColor="muted-foreground"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Play the reveal
                </LiftedButton>
                <div role="group" aria-label="Playback speed" className="flex items-center rounded-md border border-foreground/20 p-0.5">
                  {RATES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={rate === r}
                      aria-label={`${r}× speed`}
                      onClick={() => changeRate(r)}
                      className={cn(
                        "rounded px-2 py-0.5 font-mono text-xs transition-colors duration-150",
                        rate === r ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {r}×
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-center text-xs text-muted-foreground">
                Playing stops at the stop point, then at the reveal end — as a player sees it.
              </p>
              {cutProblem ? (
                <p className="text-center text-xs text-red-600">{cutProblem}</p>
              ) : (
                (session.requesting || session.unsaved) &&
                session.source && (
                  <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground" role="status">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Saving the cut…
                  </p>
                )
              )}
            </>
          )}
        </div>
      )}

      <AnimatePresence initial={false}>
        {value && (
          <motion.div
            key="status"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="flex items-center gap-3 rounded-lg border bg-background p-3" role="status">
              {(cutStatus.data?.stopFrameUrl ?? value.stopFrameUrl) ? (
                <img src={cutStatus.data?.stopFrameUrl ?? value.stopFrameUrl!} alt="Where the video stops" className="h-14 w-24 shrink-0 rounded object-cover" />
              ) : (
                <div className="flex h-14 w-24 shrink-0 items-center justify-center rounded bg-muted">
                  <Clapperboard className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 flex-1 text-sm">
                {status === "Ready" && (
                  <p className="flex items-center gap-1.5 font-medium text-foreground">
                    <Check className="h-4 w-4 text-green-600" aria-hidden="true" /> Video ready
                  </p>
                )}
                {status === "Processing" && (
                  <p className="flex items-center gap-1.5 font-medium text-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Preparing the video…
                  </p>
                )}
                {status === "Failed" && (
                  <p className="flex items-center gap-1.5 font-medium text-red-600">
                    <AlertCircle className="h-4 w-4" aria-hidden="true" /> {cutStatus.data?.error ?? "The video couldn't be prepared."}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Plays {formatMs(value.stopMs - value.startMs)}, then stops · reveal {formatMs(value.endMs - value.stopMs)}
                  {status === "Processing" && " · you can save now; it's added when ready"}
                </p>
              </div>
              <button
                type="button"
                onClick={remove}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-primary"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {status === "Failed" ? "Upload again" : "Replace video"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {shownProblem && <p className="text-sm text-red-600">{shownProblem}</p>}
    </div>
  );
}
