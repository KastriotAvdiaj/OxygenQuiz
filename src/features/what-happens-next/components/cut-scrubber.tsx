import { useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/utils/cn";
import { formatMs, moveHandle, type CutTimes } from "../cut-rules";

interface CutScrubberProps {
  durationMs: number;
  value: CutTimes;
  onChange: (next: CutTimes) => void;
  /** Where the video is, to draw the playhead. */
  playheadMs?: number | null;
  /**
   * Move the video to a time — pressing or dragging anywhere on the track, or the playhead's own
   * keys. Only moves where the video *is*; it never changes the cut. Without it the track is inert.
   */
  onSeek?: (ms: number) => void;
  /**
   * Steps the stop point by whole frames (−1 / +1), for the frame the player's video freezes on —
   * dragging lands wherever the pointer lets go. Without it there are no step buttons.
   */
  onStepStop?: (frames: number) => void;
  disabled?: boolean;
  /**
   * The walkthrough's step (`CutGuide`), drawn on the track itself: **whole** brackets the first
   * and last handle — the clip that is kept; **parts** brackets the two spans the middle handle
   * splits it into. The handles a step is about are ringed, the others fade.
   */
  guide?: CutGuideStep | null;
}

export type CutGuideStep = "whole" | "parts";

/** Per step: which handles it is about (ringed) and which it isn't (faded). */
const GUIDE_FOCUS: Record<CutGuideStep, Record<keyof CutTimes, "on" | "off" | "plain">> = {
  whole: { startMs: "on", stopMs: "off", endMs: "on" },
  parts: { startMs: "plain", stopMs: "on", endMs: "plain" },
};

const HANDLES: { key: keyof CutTimes; label: string; thumb: string }[] = [
  { key: "startMs", label: "Start", thumb: "bg-background border-foreground" },
  { key: "stopMs", label: "Stop point", thumb: "bg-primary border-primary" },
  { key: "endMs", label: "Reveal end", thumb: "bg-foreground border-foreground" },
];

/** Arrows by 0.1 s, Shift+arrows by 1 s, Home/End to the limits — or null for any other key. */
const keyTarget = (e: React.KeyboardEvent, from: number, durationMs: number) => {
  const step = e.shiftKey ? 1000 : 100;
  return e.key === "ArrowRight" || e.key === "ArrowUp" ? from + step
    : e.key === "ArrowLeft" || e.key === "ArrowDown" ? from - step
    : e.key === "Home" ? 0
    : e.key === "End" ? durationMs
    : null;
};

/**
 * The editor's three handles on one track: where the video starts, where it stops for the
 * player to guess, and where the reveal ends (docs/quiz/what-happens-next-questions.md,
 * "Authoring"). The stop point is shared: **Start → Stop point** is what plays first, **Stop point
 * → Reveal end** is the reveal — both spans are labelled over the track. Every move goes through
 * `moveHandle`, so the handles can't cross or break the 25-second and 1-second rules — the one
 * being dragged wins, the others are pushed.
 *
 * The playhead is separate from the cut: pressing anywhere else on the track moves the video
 * there (`onSeek`), to look around without touching a handle.
 *
 * Each thumb is a `role="slider"`, the playhead included: arrows move it by 0.1 s, Shift+arrows by
 * 1 s, Home/End to the limits — the keyboard reaches everything the pointer does.
 */
export function CutScrubber({
  durationMs,
  value,
  onChange,
  playheadMs,
  onSeek,
  onStepStop,
  disabled = false,
  guide = null,
}: CutScrubberProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const pct = (ms: number) => `${(ms / Math.max(1, durationMs)) * 100}%`;

  const msAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    const ms = ((clientX - rect.left) / Math.max(1, rect.width)) * durationMs;
    return Math.min(durationMs, Math.max(0, Math.round(ms)));
  };

  /** Follows the pointer until it is released, calling `to` with each position. */
  const follow = (e: React.PointerEvent<HTMLElement>, to: (ms: number) => void) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent) => to(msAt(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const drag = (key: keyof CutTimes) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation(); // a handle, not the track: don't seek too
    if (disabled) return;
    let current = value;
    follow(e, (ms) => {
      current = moveHandle(current, key, ms, durationMs);
      onChange(current);
    });
  };

  const seekFromTrack = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !onSeek || e.button !== 0) return;
    onSeek(msAt(e.clientX));
    follow(e, onSeek);
  };

  const keyboard = (key: keyof CutTimes) => (e: React.KeyboardEvent) => {
    const to = keyTarget(e, value[key], durationMs);
    if (to === null) return;
    e.preventDefault();
    onChange(moveHandle(value, key, to, durationMs));
  };

  const playheadKeys = (e: React.KeyboardEvent) => {
    const to = keyTarget(e, playheadMs ?? 0, durationMs);
    if (to === null || !onSeek) return;
    e.preventDefault();
    onSeek(Math.min(durationMs, Math.max(0, to)));
  };

  const leadUp = { left: pct(value.startMs), width: pct(value.stopMs - value.startMs) };
  const reveal = { left: pct(value.stopMs), width: pct(value.endMs - value.stopMs) };
  const whole = { left: pct(value.startMs), width: pct(value.endMs - value.startMs) };

  return (
    <div className="space-y-1">
      {/* What each span of the cut is, over the span itself — bracketed during the walkthrough. */}
      <div className="relative h-8 text-[11px] font-medium leading-4" aria-hidden="true">
        <AnimatePresence initial={false} mode="popLayout">
          {guide === "whole" ? (
            <motion.div key="whole" {...FADE} className="absolute inset-0">
              <Bracket style={whole} label="The whole clip" tone="whole" />
            </motion.div>
          ) : guide === "parts" ? (
            <motion.div key="parts" {...FADE} className="absolute inset-0">
              <Bracket style={leadUp} label="Plays to the player" tone="leadUp" />
              <Bracket style={reveal} label="The reveal" tone="reveal" />
            </motion.div>
          ) : (
            <motion.div key="labels" {...FADE} className="absolute inset-0">
              <span className="absolute bottom-0 truncate text-center text-primary" style={leadUp}>
                Plays first
              </span>
              <span className="absolute bottom-0 truncate text-center text-foreground/70" style={reveal}>
                Reveal
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div
        ref={trackRef}
        onPointerDown={seekFromTrack}
        className={cn("relative h-10 select-none touch-none", onSeek && !disabled && "cursor-pointer")}
      >
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-muted" />
        {/* The lead-up and the reveal, shaded differently, so the stop point reads as the seam. */}
        <div className="absolute top-1/2 h-2 -translate-y-1/2 rounded-l-full bg-primary/40" style={leadUp} />
        <div className="absolute top-1/2 h-2 -translate-y-1/2 rounded-r-full bg-foreground/40" style={reveal} />
        {playheadMs != null &&
          (onSeek ? (
            <button
              type="button"
              role="slider"
              aria-label="Playhead"
              aria-valuemin={0}
              aria-valuemax={durationMs}
              aria-valuenow={Math.round(playheadMs)}
              aria-valuetext={formatMs(playheadMs)}
              disabled={disabled}
              onKeyDown={playheadKeys}
              className="absolute top-0 bottom-0 w-3 -translate-x-1/2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{ left: pct(playheadMs) }}
            >
              <span className="mx-auto block h-full w-0.5 rounded-full bg-foreground" />
            </button>
          ) : (
            <div className="absolute top-1 bottom-1 w-0.5 bg-foreground" style={{ left: pct(playheadMs) }} aria-hidden="true" />
          ))}
        {HANDLES.map(({ key, label, thumb }) => (
          <button
            key={key}
            type="button"
            role="slider"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={durationMs}
            aria-valuenow={value[key]}
            aria-valuetext={formatMs(value[key])}
            disabled={disabled}
            onPointerDown={drag(key)}
            onKeyDown={keyboard(key)}
            className={cn(
              "absolute top-1/2 z-10 h-6 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-sm border-2 shadow-sm",
              "transition-[opacity,box-shadow] duration-200",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              "disabled:cursor-not-allowed disabled:opacity-50",
              guide && GUIDE_FOCUS[guide][key] === "on" && "ring-4 ring-primary/40 ring-offset-2 ring-offset-background",
              guide && GUIDE_FOCUS[guide][key] === "off" && "opacity-30",
              thumb,
            )}
            style={{ left: pct(value[key]) }}
          />
        ))}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
        {HANDLES.map(({ key, label }) => (
          <div key={key} className="flex flex-col items-center">
            <dt>{label}</dt>
            <dd className="flex items-center gap-1 font-mono text-sm text-foreground">
              {key === "stopMs" && onStepStop && (
                <FrameStep label="Stop point: one frame back" onClick={() => onStepStop(-1)} disabled={disabled}>
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </FrameStep>
              )}
              {formatMs(value[key])}
              {key === "stopMs" && onStepStop && (
                <FrameStep label="Stop point: one frame on" onClick={() => onStepStop(1)} disabled={disabled}>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </FrameStep>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const FADE = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0 },
  transition: { duration: 0.2 },
} as const;

const BRACKET_TONE = {
  whole: { line: "border-foreground/60", text: "text-foreground" },
  leadUp: { line: "border-primary", text: "text-primary" },
  reveal: { line: "border-foreground/50", text: "text-foreground/70" },
} as const;

/** A label over a span, with a bracket down to the track at both of its ends. */
function Bracket({ style, label, tone }: { style: React.CSSProperties; label: string; tone: keyof typeof BRACKET_TONE }) {
  const { line, text } = BRACKET_TONE[tone];
  return (
    <div className="absolute inset-y-0 flex flex-col px-0.5" style={style}>
      <span className={cn("truncate text-center", text)}>{label}</span>
      <span className={cn("mt-0.5 flex-1 rounded-t-md border-x-2 border-t-2", line)} />
    </div>
  );
}

/** A small icon button beside the stop point's time — dense tooling, so flat (CLAUDE.md). */
function FrameStep({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="rounded p-0.5 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      {children}
    </button>
  );
}
