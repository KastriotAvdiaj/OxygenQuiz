import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  Clapperboard,
  Film,
  HelpCircle,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { FreeVideoDialog } from "./free-video-dialog";
import type { FreeVideo } from "../api/free-videos";
import { cn } from "@/utils/cn";
import { useVideoCut, type VideoCutSelection } from "../api/video-cuts";
import {
  FRAME_MS,
  formatMs,
  frameAt,
  limitFrom,
  moveHandle,
  NUDGE_MS,
  nudgeTo,
  precheckVideo,
  skipBackTo,
  skipForwardTo,
  validateCut,
  type CutTimes,
} from "../cut-rules";
import {
  chooseFreeVideo,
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
import { PreviewControls, type Rate } from "./preview-controls";
import { applyClipVolume, useClipVolume } from "../clip-volume";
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
 * - **the preview**, with its controls in a bar inside the video (`PreviewControls`): play and
 *   pause (a click on the video does too), ⏮ / ⏭ to the previous / next handle, −5 / +5 seconds,
 *   and 1×, 2× or 4×. Playing from before the stop point always **stops at the stop point**; from
 *   there, at the reveal end — the way a player will see it, wherever the author started.
 * - **the scrubber**: moving a handle shows its frame, so the stop point is picked by looking at
 *   it; the stop point also steps a frame at a time. Paused on the stop point, the preview shows
 *   the exact picture the player's video freezes on (`frameAt`).
 * - the two-step **walkthrough** of the handles, the page blurred round the scrubber — once per
 *   browser, every time in development;
 * - the cut's **status**: one line under the scrubber while the preview is on screen; a card with
 *   the stop frame when it isn't (a saved question opened again — there is no file to play).
 *
 * The cut is made on the server in the background. The question can be saved while it is still
 * processing; it waits and is attached when the cut is ready (the author is notified).
 */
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
  const volume = useClipVolume();
  /** What the walkthrough keeps sharp: the scrubber. */
  const spotRef = useRef<HTMLDivElement>(null);
  const cutStatus = useVideoCut(value?.cutId);
  /**
   * The author's word that they filmed the video or may use it (ADR 0052). Asked before the file
   * is chosen, so nothing reaches storage without it; the API refuses an upload and a cut that
   * don't carry it (`VideoCutService.RightsRequired`) — this box is the fast half of that rule.
   */
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const rightsId = useId();
  /** "Find a free video" (docs/media/free-video-sources.md): the dialog finds one; the session imports it. */
  const [findingFree, setFindingFree] = useState(false);
  // Counts the dialog's openings: its key, so each opening draws new suggestions.
  const [freeVisit, setFreeVisit] = useState(0);
  const findFree = () => {
    setFreeVisit((n) => n + 1);
    setFindingFree(true);
  };

  // The session store is outside React: tell it which question's editor is showing, what that
  // question's cut is and where a new one goes — and, when this editor goes, that it was left.
  useEffect(() => {
    registerEditor(key, value, onChange);
  });
  useEffect(() => {
    enterEditor(key);
    return () => leave(key);
  }, [key]);

  // The video element is the outside system: keep it at the volume the bar's control sets — and
  // when a new video takes its place (a changed video, another question).
  const videoUrl = session?.url;
  useEffect(() => {
    applyClipVolume(videoRef.current, volume);
  }, [volume, videoUrl]);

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

  const chooseFree = (video: FreeVideo, providerName: string) => {
    if (value) onChange(null); // the cut chosen so far was of the other video
    setProblem(null);
    setPlayhead(null);
    setPlaying(false);
    chooseFreeVideo(key, video, providerName);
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

  /** To a handle's frame — ⏮ / ⏭. Playing, it plays on from there to the next limit. */
  const seekToHandle = (handle: keyof CutTimes) => {
    const video = videoRef.current;
    if (!video || !times) return;
    video.currentTime = frameAt(handle, times) / 1000;
    setPlayhead(times[handle]);
    if (!video.paused) setPlayUntil(limitFrom(frameAt(handle, times), times));
  };

  /** Where the preview is, read from the video itself — the playhead state lags a frame behind. */
  const at = () => (videoRef.current?.currentTime ?? 0) * 1000;

  /**
   * −5 / +5: five seconds, but a press that would cross the stop point stops on it (`nudgeTo`) — and
   * a playing preview stops there too, paused on the frame the player freezes on, rather than
   * playing on into the reveal (asked 2026-12-09). A press that doesn't reach it keeps playing.
   */
  const nudge = (deltaMs: number) => {
    if (!times) return seek(Math.min(durationMs, Math.max(0, at() + deltaMs)));
    const to = nudgeTo(at(), deltaMs, times, durationMs);
    if (to === "stopMs") {
      pause();
      seekToHandle("stopMs");
    } else seek(to);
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
      <FreeVideoDialog key={freeVisit} open={findingFree} onOpenChange={setFindingFree} onPick={chooseFree} />

      {!session && !value && (
        <div className="space-y-3">
          {/* A free library first: most Video questions are made from one, and the author then
              answers for nothing — the licence is on record and the credit is added. */}
          <div className="flex flex-col items-center gap-2 rounded-xl border bg-muted/30 px-4 py-5 text-center dark:border-foreground/20">
            {/* A flat outline button, not a lifted one: the form's Save is the lifted action on this
                screen, and this only opens a picker (CLAUDE.md, the button exceptions). */}
            <Button type="button" variant="outline" className="gap-2 rounded-sm bg-muted hover:bg-muted-foreground/50 mb-2" onClick={findFree}>
              <Search className="h-4 w-4" aria-hidden="true" />
              Find a free video
            </Button>
            <span className="text-xs text-muted-foreground">
              From Pexels, Pixabay, NASA and Wikimedia Commons — free to use, and credited for you.
            </span>
          </div>
          <p className="text-center text-xs font-medium uppercase tracking-wide text-muted-foreground">or upload your own</p>
          <div className="flex items-start gap-2 text-sm">
            <Checkbox
              id={rightsId}
              checked={rightsConfirmed}
              onCheckedChange={(checked) => setRightsConfirmed(checked === true)}
              className="mt-0.5"
            />
            <label htmlFor={rightsId} className="cursor-pointer text-foreground">
              I filmed this video, or I have the right to use it.{" "}
              <Link to="/copyright" target="_blank" className="text-primary underline-offset-2 hover:underline">
                What can I upload?
              </Link>
            </label>
          </div>
          <label
            className={cn(
              "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-muted-foreground/30 bg-muted/30 px-4 py-8 text-center transition-[opacity,border-color] duration-200",
              "focus-within:ring-2 focus-within:ring-ring",
              rightsConfirmed ? "cursor-pointer hover:border-primary/50" : "cursor-not-allowed opacity-50",
            )}
          >
            <Clapperboard className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
            <span className="flex items-center gap-2 font-medium text-foreground">
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload a video
            </span>
            <span className="text-xs text-muted-foreground">
              {rightsConfirmed
                ? "MP4, MOV or WebM — up to 3 minutes and 200 MB. You'll pick the 25 seconds to use."
                : "Tick the box above first."}
            </span>
            <input
              type="file"
              accept="video/*"
              className="sr-only"
              aria-label="Upload a video"
              disabled={!rightsConfirmed}
              onChange={(e) => choose(e.target.files?.[0])}
            />
          </label>
        </div>
      )}

      {session && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm">
            <Film className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span
              className="min-w-0 flex-1 truncate text-foreground"
              title={session.file?.name ?? session.library?.credit?.line ?? session.library?.title}
            >
              {session.file?.name ?? session.library?.title}
              {session.library && <span className="text-muted-foreground"> · {session.library.provider}</span>}
            </span>
            {session.library ? (
              <button
                type="button"
                onClick={findFree}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-primary"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Find another
              </button>
            ) : (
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
            )}
            <button
              type="button"
              onClick={remove}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Remove video
            </button>
          </div>
          <div className="relative overflow-hidden rounded-xl border-2 border-primary/20 bg-foreground/90">
            <video
              ref={videoRef}
              src={session.url || undefined}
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
              className="aspect-video w-full cursor-pointer object-contain"
            />
            {times && (
              <PreviewControls
                playing={playing}
                atMs={playhead ?? 0}
                durationMs={durationMs}
                rate={rate}
                backTo={skipBackTo(playhead ?? 0, times)}
                forwardTo={skipForwardTo(playhead ?? 0, times)}
                onTogglePlay={togglePlay}
                onSkip={(direction) => seekToHandle(direction === "back" ? skipBackTo(at(), times) : skipForwardTo(at(), times))}
                onNudge={(direction) => nudge(direction === "back" ? -NUDGE_MS : NUDGE_MS)}
                onRate={changeRate}
              />
            )}
          </div>
          {session.library?.credit && (
            <p className="truncate text-xs text-muted-foreground">
              {session.library.credit.sourceUrl ? (
                <a href={session.library.credit.sourceUrl} target="_blank" rel="noreferrer noopener" className="underline-offset-2 hover:underline">
                  {session.library.credit.line}
                </a>
              ) : (
                session.library.credit.line
              )}
              {" "}— shown with the question.
            </p>
          )}
          {session.uploading &&
            (session.library ? (
              <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Getting the video from {session.library.provider}…
              </p>
            ) : (
              <div className="space-y-1">
                <Progress value={session.progress * 100} aria-label="Uploading the video" />
                <p className="text-xs text-muted-foreground">Uploading… {Math.round(session.progress * 100)}%</p>
              </div>
            ))}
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
              <CutStatusLine
                problem={cutProblem}
                saving={!!session.source && (session.requesting || session.unsaved)}
                value={value}
                status={status}
                error={cutStatus.data?.error}
              />
            </>
          )}
        </div>
      )}

      {/* The card, for when there is no preview to look at: a saved question opened again. */}
      <AnimatePresence initial={false}>
        {value && !session && (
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

/**
 * The cut's state in one line, under the scrubber while the preview is on screen — the card's
 * thumbnail and *Replace video* would only repeat the video above it and *Change video*.
 */
function CutStatusLine({
  problem,
  saving,
  value,
  status,
  error,
}: {
  problem: string | null;
  saving: boolean;
  value: VideoCutSelection | null;
  status: "Processing" | "Ready" | "Failed" | null;
  error?: string | null;
}) {
  if (problem) return <p className="text-center text-xs text-red-600">{problem}</p>;
  const parts = value && `plays ${formatMs(value.stopMs - value.startMs)}, then stops · reveal ${formatMs(value.endMs - value.stopMs)}`;
  return (
    <p className="flex min-h-4 items-center justify-center gap-1.5 text-xs text-muted-foreground" role="status">
      {saving ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Saving the cut…
        </>
      ) : status === "Failed" ? (
        <span className="flex items-center gap-1.5 text-red-600">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> {error ?? "The video couldn't be prepared."}
        </span>
      ) : status === "Processing" ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Preparing the video · {parts} · the question
          can be saved now
        </>
      ) : status === "Ready" ? (
        <>
          <Check className="h-3.5 w-3.5 text-green-600" aria-hidden="true" /> Saved · {parts}
        </>
      ) : null}
    </p>
  );
}
