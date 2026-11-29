import { useRef } from "react";
import { cn } from "@/utils/cn";
import { formatMs, moveHandle, type CutTimes } from "../cut-rules";

interface CutScrubberProps {
  durationMs: number;
  value: CutTimes;
  onChange: (next: CutTimes) => void;
  /** Where the preview is playing, to draw the playhead. */
  playheadMs?: number | null;
  disabled?: boolean;
}

const HANDLES: { key: keyof CutTimes; label: string; thumb: string }[] = [
  { key: "startMs", label: "Start", thumb: "bg-background border-foreground" },
  { key: "stopMs", label: "Stop point", thumb: "bg-primary border-primary" },
  { key: "endMs", label: "Reveal end", thumb: "bg-foreground border-foreground" },
];

/**
 * The editor's three handles on one track: where the video starts, where it stops for the
 * player to guess, and where the reveal ends (docs/quiz/what-happens-next-questions.md,
 * "Authoring"). Every move goes through `moveHandle`, so the handles can't cross or break the
 * 25-second and 1-second rules — the one being dragged wins, the others are pushed.
 *
 * Each thumb is a `role="slider"`: arrows move it by 0.1 s, Shift+arrows by 1 s, Home/End to the
 * limits — the keyboard reaches everything the pointer does.
 */
export function CutScrubber({ durationMs, value, onChange, playheadMs, disabled = false }: CutScrubberProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const pct = (ms: number) => `${(ms / Math.max(1, durationMs)) * 100}%`;

  const msAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    return ((clientX - rect.left) / Math.max(1, rect.width)) * durationMs;
  };

  const drag = (key: keyof CutTimes) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    let current = value;
    const move = (ev: PointerEvent) => {
      current = moveHandle(current, key, msAt(ev.clientX), durationMs);
      onChange(current);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const keyboard = (key: keyof CutTimes) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 1000 : 100;
    const to =
      e.key === "ArrowRight" || e.key === "ArrowUp" ? value[key] + step
      : e.key === "ArrowLeft" || e.key === "ArrowDown" ? value[key] - step
      : e.key === "Home" ? 0
      : e.key === "End" ? durationMs
      : null;
    if (to === null) return;
    e.preventDefault();
    onChange(moveHandle(value, key, to, durationMs));
  };

  return (
    <div className="space-y-2">
      <div ref={trackRef} className="relative h-10 select-none touch-none">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-muted" />
        {/* The lead-up and the reveal, shaded differently, so the stop point reads as the seam. */}
        <div
          className="absolute top-1/2 h-2 -translate-y-1/2 rounded-l-full bg-primary/40"
          style={{ left: pct(value.startMs), width: pct(value.stopMs - value.startMs) }}
        />
        <div
          className="absolute top-1/2 h-2 -translate-y-1/2 rounded-r-full bg-foreground/40"
          style={{ left: pct(value.stopMs), width: pct(value.endMs - value.stopMs) }}
        />
        {playheadMs != null && (
          <div className="absolute top-1 bottom-1 w-0.5 bg-foreground" style={{ left: pct(playheadMs) }} aria-hidden="true" />
        )}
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
              "absolute top-1/2 h-6 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-sm border-2 shadow-sm",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              "disabled:cursor-not-allowed disabled:opacity-50",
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
            <dd className="font-mono text-sm text-foreground">{formatMs(value[key])}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
