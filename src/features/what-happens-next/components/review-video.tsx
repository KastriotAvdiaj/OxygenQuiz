import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { cn } from "@/utils/cn";
import { formatMs } from "../cut-rules";
import { applyClipVolume, useClipVolume } from "../clip-volume";
import { VolumeControl } from "./volume-control";
import { MediaCreditLine } from "@/features/media/components/media-credit";
import type { CreditLine } from "@/features/media/api/upload-media";

interface ReviewVideoProps {
  leadUpUrl?: string | null;
  revealUrl?: string | null;
  stopFrameUrl?: string | null;
  /** A free library clip's credit, shown under it (docs/media/free-video-sources.md §3). */
  credit?: CreditLine | null;
}

/**
 * A what-happens-next question in the results review, played as **one clip**: the lead-up and the
 * reveal back to back on a single timeline, with the stop point marked where one becomes the
 * other — what the player saw first (blue, as in the editor's scrubber), then the reveal. The
 * seek bar runs across both, so any moment can be gone back to. Before the session reveals its
 * answers the reveal is withheld, and the clip is the lead-up alone.
 *
 * They are two files on the server (the reveal is served like the answer key — ADR 0048), so this
 * is two video elements behind one set of controls: the lead-up's end hands over to the reveal,
 * and a seek lands in whichever holds that moment.
 */
export function ReviewVideo({ leadUpUrl, revealUrl, stopFrameUrl, credit }: ReviewVideoProps) {
  const leadRef = useRef<HTMLVideoElement>(null);
  const revealRef = useRef<HTMLVideoElement>(null);
  const [leadMs, setLeadMs] = useState<number | null>(null);
  const [revealMs, setRevealMs] = useState<number | null>(null);
  const [part, setPart] = useState<"leadUp" | "reveal">("leadUp");
  const [atMs, setAtMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const volume = useClipVolume();

  // The video elements are the outside system: keep their volume where the player set it.
  useEffect(() => {
    applyClipVolume(leadRef.current, volume);
    applyClipVolume(revealRef.current, volume);
  }, [volume, started]);

  if (!leadUpUrl && !stopFrameUrl) return null;
  if (!leadUpUrl) {
    return (
      <div className="relative mx-auto aspect-video w-full max-w-md overflow-hidden rounded-xl border-2 border-primary/20 bg-black">
        {stopFrameUrl && <img src={stopFrameUrl} alt="" className="absolute inset-0 h-full w-full object-contain" />}
      </div>
    );
  }

  const hasReveal = !!revealUrl;
  const stopAt = leadMs ?? 0;
  const totalMs = stopAt + (hasReveal ? (revealMs ?? 0) : 0);
  const active = () => (part === "leadUp" ? leadRef.current : revealRef.current);

  const play = () => {
    setStarted(true);
    // From the end, again from the start.
    if (totalMs > 0 && atMs >= totalMs - 50) return seek(0, true);
    void active()?.play().catch(() => undefined); // played from the click: allowed with sound
  };
  const pause = () => active()?.pause();

  /** To `ms` on the whole clip — in the lead-up or the reveal, whichever holds it. */
  const seek = (ms: number, thenPlay = playing) => {
    const lead = leadRef.current;
    const reveal = revealRef.current;
    if (!lead) return;
    const to = Math.min(Math.max(0, ms), totalMs || ms);
    if (!hasReveal || to < stopAt) {
      reveal?.pause();
      lead.currentTime = to / 1000;
      setPart("leadUp");
      if (thenPlay) void lead.play().catch(() => undefined);
    } else if (reveal) {
      lead.pause();
      reveal.currentTime = (to - stopAt) / 1000;
      setPart("reveal");
      if (thenPlay) void reveal.play().catch(() => undefined);
    }
    setAtMs(to);
  };

  const leadEnded = () => {
    if (!hasReveal || !revealRef.current) return setPlaying(false);
    // Straight on into the reveal — the stop point, crossed.
    setPart("reveal");
    revealRef.current.currentTime = 0;
    void revealRef.current.play().catch(() => setPlaying(false));
  };

  const media = (which: "leadUp" | "reveal") => ({
    onPlay: () => setPlaying(true),
    onPause: () => part === which && setPlaying(false),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      if (part !== which) return;
      const t = e.currentTarget.currentTime * 1000;
      setAtMs(which === "leadUp" ? t : stopAt + t);
    },
  });

  return (
    <div className="relative mx-auto aspect-video w-full max-w-md overflow-hidden rounded-xl border-2 border-primary/20 bg-black">
      <video
        ref={leadRef}
        src={leadUpUrl}
        poster={stopFrameUrl ?? undefined}
        playsInline
        preload="metadata"
        onLoadedMetadata={(e) => setLeadMs(Math.round(e.currentTarget.duration * 1000))}
        onEnded={leadEnded}
        onClick={() => (playing ? pause() : play())}
        {...media("leadUp")}
        className={cn("absolute inset-0 h-full w-full cursor-pointer object-contain", part !== "leadUp" && "invisible")}
        aria-label="The clip, up to where it stopped"
      />
      {hasReveal && (
        <video
          ref={revealRef}
          src={revealUrl!}
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => setRevealMs(Math.round(e.currentTarget.duration * 1000))}
          onEnded={() => setPlaying(false)}
          onClick={() => (playing ? pause() : play())}
          {...media("reveal")}
          className={cn("absolute inset-0 h-full w-full cursor-pointer object-contain", part !== "reveal" && "invisible")}
          aria-label="What really happened"
        />
      )}

      {!started ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <LiftedButton onClick={play} className="flex items-center gap-2 px-4 py-1.5 text-sm">
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {hasReveal ? "Watch the whole clip" : "Watch the clip"}
          </LiftedButton>
        </div>
      ) : (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-2 pb-2 pt-6 text-white">
          <button
            type="button"
            onClick={() => (playing ? pause() : play())}
            aria-label={playing ? "Pause" : totalMs > 0 && atMs >= totalMs - 50 ? "Play again" : "Play"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {playing ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : totalMs > 0 && atMs >= totalMs - 50 ? (
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-white/90">
            {formatClock(atMs)} / {formatClock(totalMs)}
          </span>
          <ClipTimeline atMs={atMs} stopAt={hasReveal ? stopAt : null} totalMs={totalMs} onSeek={(ms) => seek(ms)} />
          <VolumeControl className="shrink-0 bg-transparent p-0 backdrop-blur-none" />
        </div>
      )}
      {credit && <MediaCreditLine credit={credit} className="px-2 pb-1.5 pt-1 text-white/70" />}
    </div>
  );
}

/** "0:16" — the review clip is short; tenths are the editor's business. */
const formatClock = (ms: number) => formatMs(ms).replace(/\.\d$/, "");

/**
 * The whole clip's seek bar: the lead-up and the reveal shaded apart, the stop point a tick
 * between them. Press or drag to go anywhere; it is a slider for the keyboard (arrows by a second,
 * Shift by five).
 */
function ClipTimeline({
  atMs,
  stopAt,
  totalMs,
  onSeek,
}: {
  atMs: number;
  stopAt: number | null;
  totalMs: number;
  onSeek: (ms: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const pct = (ms: number) => `${(ms / Math.max(1, totalMs)) * 100}%`;
  const msAt = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    return ((clientX - r.left) / Math.max(1, r.width)) * totalMs;
  };

  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || totalMs <= 0) return;
    onSeek(msAt(e.clientX));
    const move = (ev: PointerEvent) => onSeek(msAt(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const keys = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 5000 : 1000;
    const to =
      e.key === "ArrowRight" ? atMs + step
      : e.key === "ArrowLeft" ? atMs - step
      : e.key === "Home" ? 0
      : e.key === "End" ? totalMs
      : null;
    if (to === null) return;
    e.preventDefault();
    onSeek(to);
  };

  const inReveal = stopAt !== null && atMs >= stopAt;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={totalMs}
      aria-valuenow={Math.round(atMs)}
      aria-valuetext={`${formatClock(atMs)}${stopAt !== null ? (inReveal ? ", in the reveal" : ", before the stop point") : ""}`}
      onPointerDown={drag}
      onKeyDown={keys}
      className="relative h-6 min-w-0 flex-1 cursor-pointer touch-none select-none rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/25">
        {/* What the player saw, then the reveal — the editor's colours. */}
        <div className="absolute inset-y-0 left-0 bg-primary" style={{ width: pct(stopAt ?? totalMs) }} />
        {stopAt !== null && (
          <div className="absolute inset-y-0 bg-white/60" style={{ left: pct(stopAt), right: 0 }} />
        )}
        {/* Played so far: brighter over both. */}
        <div className="absolute inset-y-0 left-0 bg-white/40 mix-blend-overlay" style={{ width: pct(atMs) }} />
      </div>
      {stopAt !== null && (
        <div
          className="pointer-events-none absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
          style={{ left: pct(stopAt) }}
          title="Where the question stopped"
          aria-hidden="true"
        />
      )}
      <div
        className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-primary shadow"
        style={{ left: pct(atMs) }}
        aria-hidden="true"
      />
    </div>
  );
}
