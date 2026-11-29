import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Check, Clapperboard, Loader2, Play, RefreshCw, Upload } from "lucide-react";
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

type Local = { file: File; url: string; durationMs: number | null };

/**
 * A what-happens-next question's video (docs/quiz/what-happens-next-questions.md, "Authoring"):
 * upload a video from your device, drag the three handles — start, stop point, reveal end — and
 * preview both parts exactly as a player will see them, then ask for the cut. The editor plays the
 * file from your own disk the whole time: the uploaded source is never served back, because it
 * holds the answer.
 *
 * The cut is made on the server in the background. The question can be saved while it is still
 * processing; it waits and is attached when the cut is ready (the author is notified).
 */
export function VideoCutEditor({ value, onChange, error }: VideoCutEditorProps) {
  const [local, setLocal] = useState<Local | null>(null);
  const [source, setSource] = useState<VideoSource | null>(null);
  const [times, setTimes] = useState<CutTimes | null>(null);
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [previewUntil, setPreviewUntil] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const upload = useUploadSourceVideo();
  const requestCut = useRequestCut();
  const cut = useVideoCut(value?.cutId);

  // The object URL is a browser resource: release it when the file changes or the editor goes.
  useEffect(() => () => { if (local) URL.revokeObjectURL(local.url); }, [local]);

  const choose = (file: File | undefined) => {
    if (!file) return;
    const reason = precheckVideo(file);
    if (reason) {
      setProblem(reason);
      return;
    }
    setProblem(null);
    setSource(null);
    setTimes(null);
    setProgress(0);
    setLocal({ file, url: URL.createObjectURL(file), durationMs: null });
  };

  const handleMetadata = () => {
    const video = videoRef.current;
    if (!video || !local) return;
    const durationMs = Math.round(video.duration * 1000);
    if (!Number.isFinite(durationMs) || durationMs > MAX_SOURCE_SECONDS * 1000) {
      setProblem(`That video is longer than ${MAX_SOURCE_SECONDS / 60} minutes. Trim it, then upload it.`);
      setLocal(null);
      return;
    }
    setLocal({ ...local, durationMs });
    setTimes(defaultCut(durationMs));
    // Upload while the author places the handles; it is usually done before they are.
    upload.mutate(
      { file: local.file, onProgress: setProgress },
      {
        onSuccess: (s) => setSource(s),
        onError: (e) => setProblem(apiMessage(e, "The video couldn't be uploaded. Try again.")),
      },
    );
  };

  const durationMs = source?.durationMs ?? local?.durationMs ?? 0;
  const cutProblem = useMemo(() => (times && durationMs ? validateCut(times, durationMs) : null), [times, durationMs]);

  const preview = (from: number, to: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = from / 1000;
    setPreviewUntil(to);
    void video.play();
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
    setLocal(null);
    setSource(null);
    setTimes(null);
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
          <video
            ref={videoRef}
            src={local.url}
            playsInline
            onLoadedMetadata={handleMetadata}
            onTimeUpdate={handleTimeUpdate}
            className="aspect-video w-full rounded-xl border-2 border-primary/20 bg-foreground/90 object-contain"
          />
          {upload.isPending && (
            <div className="space-y-1">
              <Progress value={progress * 100} aria-label="Uploading the video" />
              <p className="text-xs text-muted-foreground">Uploading… {Math.round(progress * 100)}%</p>
            </div>
          )}
          {times && durationMs > 0 && (
            <>
              <CutScrubber durationMs={durationMs} value={times} onChange={setTimes} playheadMs={playhead} />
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
              <p className="text-center text-xs text-muted-foreground">
                Stop a moment before the thing to guess — the player sees the frame the video stops on.
              </p>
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
