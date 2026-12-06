import { useSyncExternalStore } from "react";

/**
 * How loud clips play — the What happens next? player and the results' review clip share it, so
 * a player who turns it down once isn't ambushed by the next clip. Per browser (`localStorage`),
 * like any playback preference; separate from the app's sound effects (`@/lib/audio`), which are
 * a different thing to want off.
 */
export type ClipVolume = { volume: number; muted: boolean };

const KEY = "oxygenquiz:clip-volume";
const DEFAULT: ClipVolume = { volume: 1, muted: false };

const read = (): ClipVolume => {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT;
    const parsed = JSON.parse(raw) as Partial<ClipVolume>;
    const volume = typeof parsed.volume === "number" ? Math.min(1, Math.max(0, parsed.volume)) : 1;
    return { volume, muted: parsed.muted === true };
  } catch {
    return DEFAULT; // storage blocked or garbled: full volume, as a video would be
  }
};

let current: ClipVolume | null = null;
const listeners = new Set<() => void>();

const snapshot = () => (current ??= read());

export function setClipVolume(next: Partial<ClipVolume>) {
  current = { ...snapshot(), ...next };
  // Turning it up from silence unmutes, as on every player.
  if (next.volume !== undefined && next.volume > 0 && next.muted === undefined) current.muted = false;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // not remembered — it still applies for this page
  }
  listeners.forEach((l) => l());
}

export const useClipVolume = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    snapshot,
  );

/** Applies the setting to a video element — call from a ref or an Effect on the element. */
export function applyClipVolume(video: HTMLVideoElement | null, { volume, muted }: ClipVolume) {
  if (!video) return;
  video.volume = volume;
  video.muted = muted;
}

/** For tests: forget what was read, so the next read sees storage afresh. */
export const resetClipVolumeForTests = () => {
  current = null;
};
