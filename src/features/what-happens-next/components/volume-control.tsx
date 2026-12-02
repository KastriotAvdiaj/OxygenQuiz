import { Volume1, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/utils/cn";
import { setClipVolume, useClipVolume } from "../clip-volume";

/**
 * Mute and volume for a clip, over the video: a speaker button, and a slider that opens beside it
 * on hover or focus. White on a dark chip — it sits on a picture of any colour (the editor's
 * preview bar does the same). The setting is shared and remembered (`clip-volume.ts`).
 */
export function VolumeControl({ className }: { className?: string }) {
  const { volume, muted } = useClipVolume();
  const silent = muted || volume === 0;
  const Icon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      className={cn(
        "group/volume flex items-center gap-1 rounded-full bg-black/50 p-1 text-white backdrop-blur-sm",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setClipVolume({ muted: !silent ? true : false, volume: silent && volume === 0 ? 1 : volume })}
        aria-label={silent ? "Unmute" : "Mute"}
        title={silent ? "Unmute" : "Mute"}
        className="flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-150 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={silent ? 0 : volume}
        onChange={(e) => setClipVolume({ volume: Number(e.target.value), muted: Number(e.target.value) === 0 })}
        aria-label="Volume"
        className={cn(
          "h-1 cursor-pointer accent-white transition-[width,opacity] duration-200",
          "w-0 opacity-0 group-hover/volume:w-20 group-hover/volume:opacity-100 group-focus-within/volume:w-20 group-focus-within/volume:opacity-100",
        )}
      />
    </div>
  );
}
