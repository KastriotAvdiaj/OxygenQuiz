import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  Clapperboard,
  Film,
  HelpCircle,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/utils/cn";
import { useVideoCut, type VideoCutSelection } from "../api/video-cuts";
import { formatMs, precheckVideo, validateCut } from "../cut-rules";
import {
  chooseVideo,
  cut,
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

/** Set once the author has been through the walkthrough; it then opens only when asked. */
const GUIDE_SEEN_KEY = "oxygenquiz.what-happens-next.cut-guide-seen";

const guideSeen = () => {
  try {
    return localStorage.getItem(GUIDE_SEEN_KEY) === "1";
  } catch {
    return false; // storage blocked: show it, it's only a walkthrough
  }
};

/**
 * A what-happens-next question's video (docs/quiz/what-happens-next-questions.md, "Authoring"):
 * upload a video from your device, drag the three handles — start, stop point, reveal end — and
 * preview both parts exactly as a player will see them, then ask for the cut. The editor plays the
 * file from your own disk the whole time: the uploaded source is never served back, because it
 * holds the answer.
 *
 * The work itself — file, handles, upload, cut request — lives in `video-cut-sessions.ts`, keyed
 * by question, so opening another question loses none of it, and leaving uses the cut as it is.
 * This component is the view: the preview (click to play or pause; the track moves it anywhere),
 * the scrubber, the two-step walkthrough of the handles, and the cut's status.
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
  const [previewUntil, setPreviewUntil] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [guide, setGuide] = useState<CutGuideStep | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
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
    setPreviewUntil(null);
    setPlaying(false);
    chooseVideo(key, file);
  };

  const remove = () => {
    onChange(null);
    removeVideo(key);
    setProblem(null);
    setPlayhead(null);
    setPreviewUntil(null);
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
    setPlayhead(Math.round(video.currentTime * 1000));
    if (firstTime && !guideSeen()) setGuide("whole");
  };

  const changeGuide = (step: CutGuideStep | null) => {
    setGuide(step);
    if (step === null) {
      try {
        localStorage.setItem(GUIDE_SEEN_KEY, "1");
      } catch {
        // storage blocked: it shows again next time, which is harmless
      }
    }
  };

  const preview = (from: number, to: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = from / 1000;
    setPreviewUntil(to);
    void video.play();
  };

  /** Moves the video, without playing it or changing the cut. Ends a preview in progress. */
  const seek = (ms: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = ms / 1000;
    setPlayhead(ms);
    setPreviewUntil(null);
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      setPreviewUntil(null); // free play, from wherever the playhead is
      void video.play();
    } else {
      video.pause();
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const now = video.currentTime * 1000;
    setPlayhead(now);
    if (previewUntil != null && now >= previewUntil) {
      video.pause();
      setPreviewUntil(null);
    }
  };

  const status = cutStatus.data?.status ?? (value ? "Processing" : null);
  const cutChanged =
    !!value && !!times && (value.startMs !== times.startMs || value.stopMs !== times.stopMs || value.endMs !== times.endMs);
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
              onPause={() => setPlaying(false)}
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
                  onClick={() => changeGuide(guide ? null : "whole")}
                  aria-expanded={guide !== null}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-primary"
                >
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  How the handles work
                </button>
              </div>
              <CutScrubber
                durationMs={durationMs}
                value={times}
                onChange={(next) => setCutTimes(key, next)}
                playheadMs={playhead}
                onSeek={seek}
                guide={guide}
              />
              <CutGuide step={guide} onStep={changeGuide} />
              <div className="flex flex-wrap justify-center gap-2">
                <LiftedButton
                  type="button"
                  onClick={() => preview(times.startMs, times.stopMs)}
                  className="flex items-center gap-2 bg-muted px-3 py-1 text-sm text-foreground"
                  liftColor="muted-foreground"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Play to the stop
                </LiftedButton>
                <LiftedButton
                  type="button"
                  onClick={() => preview(times.stopMs, times.endMs)}
                  className="flex items-center gap-2 bg-muted px-3 py-1 text-sm text-foreground"
                  liftColor="muted-foreground"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Play the reveal
                </LiftedButton>
                <LiftedButton
                  type="button"
                  onClick={() => void cut(key)}
                  disabled={!session.source || !!cutProblem || session.requesting || (!!value && !cutChanged)}
                  className="flex items-center gap-2 px-3 py-1 text-sm"
                >
                  {session.requesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {value ? "Use these times instead" : "Use this cut"}
                </LiftedButton>
              </div>
              {cutProblem && <p className="text-center text-xs text-red-600">{cutProblem}</p>}
              {!value && !cutProblem && (
                <p className="text-center text-xs text-muted-foreground">
                  Opening another question uses the cut as it is.
                </p>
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
