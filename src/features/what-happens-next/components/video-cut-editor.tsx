import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Clapperboard,
  Film,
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
import {
  toCutSelection,
  useRequestCut,
  useUploadSourceVideo,
  useVideoCut,
  type VideoCutSelection,
  type VideoSource,
} from "../api/video-cuts";
import { defaultCut, formatMs, MAX_SOURCE_SECONDS, precheckVideo, validateCut, type CutTimes } from "../cut-rules";
import { apiMessage } from "../api/video-cuts";
import { CutScrubber } from "./cut-scrubber";

interface VideoCutEditorProps {
  value: VideoCutSelection | null;
  onChange: (value: VideoCutSelection | null) => void;
  /** The field's error from the form, shown under the editor. */
  error?: string;
}

/**
 * The chosen file and the object URL the preview plays it from. Never changed once made — only
 * replaced — because the URL is revoked when this object goes (see the Effect below).
 */
type Local = { file: File; url: string };

/**
 * A what-happens-next question's video (docs/quiz/what-happens-next-questions.md, "Authoring"):
 * upload a video from your device, drag the three handles — start, stop point, reveal end — and
 * preview both parts exactly as a player will see them, then ask for the cut. The editor plays the
 * file from your own disk the whole time: the uploaded source is never served back, because it
 * holds the answer.
 *
 * The cut is made on the server in the background. The question can be saved while it is still
 * processing; it waits and is attached when the cut is ready (the author is notified).
 *
 * The chosen video can be changed or removed at any point; the preview plays and pauses on a
 * click, and pressing the track moves it anywhere without touching the cut.
 */
export function VideoCutEditor({ value, onChange, error }: VideoCutEditorProps) {
  const [local, setLocal] = useState<Local | null>(null);
  const [localDurationMs, setLocalDurationMs] = useState<number | null>(null);
  const [source, setSource] = useState<VideoSource | null>(null);
  const [times, setTimes] = useState<CutTimes | null>(null);
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [previewUntil, setPreviewUntil] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [showHowTo, setShowHowTo] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  /** The file whose upload counts; an upload of a file since changed or removed is ignored. */
  const currentFile = useRef<File | null>(null);
  const upload = useUploadSourceVideo();
  const requestCut = useRequestCut();
  const cut = useVideoCut(value?.cutId);

  // The object URL is a browser resource: release it when the file is replaced or the editor goes.
  // Keyed on the URL alone. It was once keyed on an object that also held the duration, so storing
  // the duration revoked the URL the preview was still reading: the browser played what it had
  // already buffered — a few seconds — and stopped there for good.
  const localUrl = local?.url;
  useEffect(() => () => { if (localUrl) URL.revokeObjectURL(localUrl); }, [localUrl]);

  /** Back to "Upload a video": the file, its upload, the handles and the cut all go. */
  const clear = () => {
    currentFile.current = null;
    setLocal(null);
    setLocalDurationMs(null);
    setSource(null);
    setTimes(null);
    setProgress(0);
    setPlayhead(null);
    setPreviewUntil(null);
    setPlaying(false);
  };

  const choose = (file: File | undefined) => {
    if (!file) return;
    const reason = precheckVideo(file);
    if (reason) {
      setProblem(reason);
      return;
    }
    if (value) onChange(null); // the cut chosen so far was of the other video
    clear();
    setProblem(null);
    currentFile.current = file;
    setLocal({ file, url: URL.createObjectURL(file) });
  };

  const handleMetadata = () => {
    const video = videoRef.current;
    if (!video || !local) return;
    const durationMs = Math.round(video.duration * 1000);
    if (!Number.isFinite(durationMs) || durationMs > MAX_SOURCE_SECONDS * 1000) {
      setProblem(`That video is longer than ${MAX_SOURCE_SECONDS / 60} minutes. Trim it, then upload it.`);
      clear();
      return;
    }
    setLocalDurationMs(durationMs);
    setTimes(defaultCut(durationMs));
    setPlayhead(0);
    // Upload while the author places the handles; it is usually done before they are.
    const file = local.file;
    upload.mutate(
      { file, onProgress: (f) => currentFile.current === file && setProgress(f) },
      {
        onSuccess: (s) => currentFile.current === file && setSource(s),
        onError: (e) => currentFile.current === file && setProblem(apiMessage(e, "The video couldn't be uploaded. Try again.")),
      },
    );
  };

  const durationMs = source?.durationMs ?? localDurationMs ?? 0;
  const cutProblem = useMemo(() => (times && durationMs ? validateCut(times, durationMs) : null), [times, durationMs]);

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

  const useThisCut = () => {
    if (!source || !times || cutProblem) return;
    requestCut.mutate(
      { sourceAssetId: source.assetId, ...times },
      {
        onSuccess: (c) => onChange(toCutSelection(c)),
        onError: (e) => setProblem(apiMessage(e, "The cut couldn't be made. Try again.")),
      },
    );
  };

  const startOver = () => {
    onChange(null);
    clear();
    setProblem(null);
  };

  const status = cut.data?.status ?? (value ? "Processing" : null);
  const cutChanged =
    !!value && !!times && (value.startMs !== times.startMs || value.stopMs !== times.stopMs || value.endMs !== times.endMs);

  return (
    <div className="space-y-3">
      {!local && !value && (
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

      {local && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm">
            <Film className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-foreground" title={local.file.name}>
              {local.file.name}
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
              onClick={startOver}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Remove video
            </button>
          </div>
          <div className="relative">
            <video
              ref={videoRef}
              src={local.url}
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
          {upload.isPending && (
            <div className="space-y-1">
              <Progress value={progress * 100} aria-label="Uploading the video" />
              <p className="text-xs text-muted-foreground">Uploading… {Math.round(progress * 100)}%</p>
            </div>
          )}
          {times && durationMs > 0 && (
            <>
              <HowToCut open={showHowTo} onToggle={() => setShowHowTo((v) => !v)} />
              <CutScrubber durationMs={durationMs} value={times} onChange={setTimes} playheadMs={playhead} onSeek={seek} />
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
                  onClick={useThisCut}
                  disabled={!source || !!cutProblem || requestCut.isPending || (!!value && !cutChanged)}
                  className="flex items-center gap-2 px-3 py-1 text-sm"
                >
                  {requestCut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {value ? "Use these times instead" : "Use this cut"}
                </LiftedButton>
              </div>
              {cutProblem && <p className="text-center text-xs text-red-600">{cutProblem}</p>}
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
              {(cut.data?.stopFrameUrl ?? value.stopFrameUrl) ? (
                <img src={cut.data?.stopFrameUrl ?? value.stopFrameUrl!} alt="Where the video stops" className="h-14 w-24 shrink-0 rounded object-cover" />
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
                    <AlertCircle className="h-4 w-4" aria-hidden="true" /> {cut.data?.error ?? "The video couldn't be prepared."}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Plays {formatMs(value.stopMs - value.startMs)}, then stops · reveal {formatMs(value.endMs - value.stopMs)}
                  {status === "Processing" && " · you can save now; it's added when ready"}
                </p>
              </div>
              <button
                type="button"
                onClick={startOver}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-primary"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {status === "Failed" ? "Upload again" : "Replace video"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {(problem || error) && <p className="text-sm text-red-600">{problem ?? error}</p>}
    </div>
  );
}

/**
 * How the three handles make the two parts — the stop point is shared by both. Open until the
 * author folds it away; the colours are the scrubber's own spans.
 */
function HowToCut({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <div className="rounded-lg border bg-muted/30 text-sm">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium text-foreground"
      >
        <ChevronDown
          className={cn("h-4 w-4 text-muted-foreground transition-transform duration-200", !open && "-rotate-90")}
          aria-hidden="true"
        />
        How cutting works
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="how"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <ol className="space-y-2 px-3 pb-3 text-muted-foreground">
              <li className="flex gap-2">
                <span className="mt-1.5 h-2 w-6 shrink-0 rounded-full bg-primary/40" aria-hidden="true" />
                <span>
                  <strong className="text-foreground">Start → Stop point</strong> plays first. The video then freezes on
                  the stop point&apos;s frame while the four options show — stop a moment <em>before</em> the thing to
                  guess.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-2 w-6 shrink-0 rounded-full bg-foreground/40" aria-hidden="true" />
                <span>
                  <strong className="text-foreground">Stop point → Reveal end</strong> is the reveal: it plays after the
                  player answers, showing what really happened.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-2 w-6 shrink-0" aria-hidden="true" />
                <span>
                  Only Start → Reveal end is kept — at most 25 seconds. Click the video to play or pause, and click
                  the track to jump anywhere; that never moves a handle.
                </span>
              </li>
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
