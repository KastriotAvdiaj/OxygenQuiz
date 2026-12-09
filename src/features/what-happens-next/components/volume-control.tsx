import { Volume1, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/utils/cn";
import { setClipVolume, useClipVolume } from "../clip-volume";

/**
 * Mute and volume for a clip, over the video: a speaker button and, always beside it, a slider —
 * not hidden until hover, where nobody found it (2026-12-02). White on a dark chip — it sits on a picture of any colour (the editor's
 * preview bar does the same). The setting is shared and remembered (`clip-volume.ts`).
 */
export function VolumeControl({
  className,
  sliderOnPhones = true,
}: {
  className?: string;
  /**
   * False: on a phone, the mute button alone — the slider shows from `sm` up. A phone's volume is
   * its own buttons (iOS ignores a page setting a video's volume at all), so mobile players show
   * mute only, and the editor's bar has no room to spare there.
   */
  sliderOnPhones?: boolean;
}) {
  const { volume, muted } = useClipVolume();
  const silent = muted || volume === 0;
  const Icon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      className={cn(
        "flex items-center gap-1.5 rounded-full bg-black/60 py-1 pl-1 pr-3 text-white backdrop-blur-sm",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setClipVolume({ muted: !silent ? true : false, volume: silent && volume === 0 ? 1 : volume })}
        aria-label={silent ? "Unmute" : "Mute"}
        title={silent ? "Unmute" : "Mute"}
        className="flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-150 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={silent ? 0 : volume}
        onChange={(e) => setClipVolume({ volume: Number(e.target.value), muted: Number(e.target.value) === 0 })}
        aria-label="Volume"
        className={cn("h-1 w-16 cursor-pointer accent-white sm:w-24", !sliderOnPhones && "hidden sm:block")}
      />
    </div>
  );
}
