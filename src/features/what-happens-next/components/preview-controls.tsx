import { Pause, Play, RotateCcw, RotateCw, SkipBack, SkipForward } from "lucide-react";
import { cn } from "@/utils/cn";
import { formatMs, type CutTimes } from "../cut-rules";
import { VolumeControl } from "./volume-control";

export const RATES = [1, 2, 4] as const;
export type Rate = (typeof RATES)[number];

const HANDLE_NAMES: Record<keyof CutTimes, string> = {
  startMs: "the start",
  stopMs: "the stop point",
  endMs: "the reveal end",
};

interface PreviewControlsProps {
  playing: boolean;
  atMs: number;
  durationMs: number;
  rate: Rate;
  /** Where ⏮ / ⏭ would go from here — named in their labels, so a hover says what a press does. */
  backTo: keyof CutTimes;
  forwardTo: keyof CutTimes;
  onTogglePlay: () => void;
  onSkip: (direction: "back" | "forward") => void;
  onNudge: (direction: "back" | "forward") => void;
  onRate: (rate: Rate) => void;
}

/**
 * The cut editor's preview controls, docked inside the bottom sixth of the video like a player's
 * own — the editor is tall enough without a row of buttons under it. Icons only; each button's
 * name (its tooltip too) says what it does, ⏮ / ⏭ including where they go.
 *
 * Over a picture of any colour, in either theme, so the bar is white on a black fade — the one
 * place the editor uses raw black and white (CLAUDE.md: theme token first, raw colour last; no
 * theme token stays dark in dark mode). Dense tooling, so flat buttons, not `LiftedButton`.
 */
export function PreviewControls({
  playing,
  atMs,
  durationMs,
  rate,
  backTo,
  forwardTo,
  onTogglePlay,
  onSkip,
  onNudge,
  onRate,
}: PreviewControlsProps) {
  return (
    <div
      role="group"
      aria-label="Preview controls"
      className="absolute inset-x-0 bottom-0 grid h-1/6 min-h-11 grid-cols-[1fr_auto_1fr] items-center gap-2 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-2 text-white sm:px-3"
    >
      {/* The time, then the sound — where players put the volume, beside the time. The same
          setting as the player's and the review clip's (clip-volume.ts), so an author who turns
          a loud clip down has it down everywhere. On the bar's own dark fade, so no chip. Tight
          on a phone, where the time and mute share a third of a 360px bar. */}
      <div className="flex min-w-0 items-center sm:gap-2">
        <span className="font-mono text-[11px] tabular-nums text-white/90 sm:text-xs" aria-label="Where the preview is">
          {formatMs(atMs)}
          <span className="hidden text-white/60 sm:inline"> / {formatMs(durationMs)}</span>
        </span>
        <VolumeControl sliderOnPhones={false} className="bg-transparent p-0 backdrop-blur-none" />
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        <ControlButton label={`Back to ${HANDLE_NAMES[backTo]}`} onClick={() => onSkip("back")}>
          <SkipBack className="h-4 w-4" aria-hidden="true" />
        </ControlButton>
        <ControlButton label="Back 5 seconds" onClick={() => onNudge("back")}>
          <Nudge icon={RotateCcw} />
        </ControlButton>
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={playing ? "Pause" : "Play"}
          title={playing ? "Pause" : "Play — stops at the stop point, then at the reveal end"}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
        >
          {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="ml-0.5 h-4 w-4" aria-hidden="true" />}
        </button>
        <ControlButton label="On 5 seconds" onClick={() => onNudge("forward")}>
          <Nudge icon={RotateCw} />
        </ControlButton>
        <ControlButton label={`On to ${HANDLE_NAMES[forwardTo]}`} onClick={() => onSkip("forward")}>
          <SkipForward className="h-4 w-4" aria-hidden="true" />
        </ControlButton>
      </div>

      <div role="group" aria-label="Playback speed" className="flex items-center justify-self-end rounded-md bg-white/10 p-0.5">
        {RATES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={rate === r}
            aria-label={`${r}× speed`}
            onClick={() => onRate(r)}
            className={cn(
              "rounded px-1.5 py-0.5 font-mono text-[11px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white",
              rate === r ? "bg-white text-black" : "text-white/70 hover:text-white",
            )}
          >
            {r}×
          </button>
        ))}
      </div>
    </div>
  );
}

function ControlButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-full text-white/90 transition-colors duration-150 hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      {children}
    </button>
  );
}

/** A circular arrow with the 5 inside — the usual mark for a five-second jump. */
function Nudge({ icon: Icon }: { icon: typeof RotateCcw }) {
  return (
    <span className="relative flex h-5 w-5 items-center justify-center" aria-hidden="true">
      <Icon className="absolute h-5 w-5" strokeWidth={1.75} />
      <span className="mt-px text-[8px] font-bold leading-none">5</span>
    </span>
  );
}
