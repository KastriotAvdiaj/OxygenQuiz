/**
 * The limits a cut's three handles obey. Each mirrors the API's `Media:Video` options
 * (`VideoOptions`) and `VideoCutRules.Validate`, which is the gate; this gives the editor's
 * handles the same limits so a bad cut is never sent.
 */
export const MAX_CUT_MS = 25_000;
export const MIN_PART_MS = 1_000;
export const MAX_SOURCE_BYTES = 200 * 1024 * 1024;
export const MAX_SOURCE_SECONDS = 180;

export interface CutTimes {
  startMs: number;
  stopMs: number;
  endMs: number;
}

/** Why these times can't be cut, or null. Same order and wording as the API. */
export function validateCut({ startMs, stopMs, endMs }: CutTimes, durationMs: number): string | null {
  if (startMs < 0 || stopMs <= startMs || endMs <= stopMs)
    return "The video must start, then stop, then end — in that order.";
  if (endMs > durationMs) return "The end is past the end of the video.";
  if (stopMs - startMs < MIN_PART_MS) return "Let the video play at least 1 s before it stops.";
  if (endMs - stopMs < MIN_PART_MS) return "The reveal must be at least 1 s long.";
  if (endMs - startMs > MAX_CUT_MS) return "From start to end can be at most 25 seconds.";
  return null;
}

/**
 * Where the handles start for a fresh video: the whole thing when it fits, otherwise its first
 * 25 seconds, with the stop point three quarters in — most "what happens next" moments are near
 * the end of the setup.
 */
export function defaultCut(durationMs: number): CutTimes {
  const endMs = Math.min(durationMs, MAX_CUT_MS);
  const stopMs = Math.max(MIN_PART_MS, Math.min(endMs - MIN_PART_MS, Math.round(endMs * 0.75)));
  return { startMs: 0, stopMs, endMs };
}

/**
 * Moves one handle and keeps the other two valid around it — the handle being dragged wins, the
 * others are pushed, never the reverse. Every result passes `validateCut` when the video is long
 * enough to cut at all (≥ 2 × MIN_PART_MS).
 */
export function moveHandle(cut: CutTimes, handle: keyof CutTimes, toMs: number, durationMs: number): CutTimes {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
  let { startMs, stopMs, endMs } = cut;

  if (handle === "startMs") {
    startMs = clamp(toMs, 0, durationMs - 2 * MIN_PART_MS);
    stopMs = clamp(stopMs, startMs + MIN_PART_MS, startMs + MAX_CUT_MS - MIN_PART_MS);
    endMs = clamp(endMs, stopMs + MIN_PART_MS, Math.min(durationMs, startMs + MAX_CUT_MS));
  } else if (handle === "stopMs") {
    stopMs = clamp(toMs, MIN_PART_MS, durationMs - MIN_PART_MS);
    startMs = clamp(startMs, Math.max(0, stopMs - MAX_CUT_MS + MIN_PART_MS), stopMs - MIN_PART_MS);
    endMs = clamp(endMs, stopMs + MIN_PART_MS, Math.min(durationMs, startMs + MAX_CUT_MS));
  } else {
    endMs = clamp(toMs, 2 * MIN_PART_MS, durationMs);
    stopMs = clamp(stopMs, Math.max(MIN_PART_MS, endMs - MAX_CUT_MS + MIN_PART_MS), endMs - MIN_PART_MS);
    startMs = clamp(startMs, Math.max(0, endMs - MAX_CUT_MS), stopMs - MIN_PART_MS);
  }
  return { startMs, stopMs, endMs };
}

/** "0:07.4" — what the scrubber's handles read. */
export const formatMs = (ms: number) => {
  const total = Math.max(0, ms) / 1000;
  const minutes = Math.floor(total / 60);
  const seconds = (total - minutes * 60).toFixed(1).padStart(4, "0");
  return `${minutes}:${seconds}`;
};

/** Why a file can't be used, before a byte is sent — or null. Mirrors the API's checks on the
 *  upload (VideoCutService), which decide; ffprobe there judges what the file really is. */
export function precheckVideo(file: File): string | null {
  if (file.type && !file.type.startsWith("video/")) return "Choose a video — MP4, MOV or WebM.";
  if (file.size > MAX_SOURCE_BYTES) return "That video is larger than 200 MB. Trim it, then upload it.";
  return null;
}

// ── Previewing a cut in the editor ──────────────────────────────────────────────────────────

/**
 * One frame, for stepping the stop point. The browser doesn't say the video's frame rate; 30 fps
 * is the common phone rate, and at 25 or 24 fps a step still lands on the next frame or the one
 * after — which the preview then shows.
 */
export const FRAME_MS = Math.round(1000 / 30);

/**
 * Within this of a limit counts as parked on it: Play from the stop point plays the reveal rather
 * than stopping again at once.
 */
export const PARK_MS = 60;

/**
 * Where to put the preview to show the frame at a handle. The cut's lead-up ends *before* the stop
 * point, so its last frame — the one the player's video freezes on — is the one showing just
 * before it, not at it. Same for the reveal's end.
 */
export const frameAt = (handle: keyof CutTimes, times: CutTimes) =>
  handle === "startMs" ? times.startMs : Math.max(0, times[handle] - 1);

/** Where a play from `atMs` stops: at the stop point from before it, at the reveal end from in it. */
export const limitFrom = (atMs: number, times: CutTimes): "stopMs" | "endMs" | null =>
  atMs < times.stopMs - PARK_MS ? "stopMs" : atMs < times.endMs - PARK_MS ? "endMs" : null;

/** What −5 / +5 move the preview by. */
export const NUDGE_MS = 5_000;

/**
 * Where −5 / +5 take the preview from `atMs`: five seconds on or back — but never across the stop
 * point in one press. A press that would cross it lands on it instead (its frame, as ⏭ and ⏮ do:
 * the lead-up's last, the one the player freezes on), and the next press goes on past (asked
 * 2026-12-09). The line between the lead-up and the reveal is the one an author is checking, so
 * a coarse step shouldn't jump over it. Parked on the stop point counts as on it, both ways.
 */
export const nudgeTo = (
  atMs: number,
  deltaMs: number,
  times: CutTimes,
  durationMs: number,
): number | "stopMs" => {
  const target = Math.min(durationMs, Math.max(0, atMs + deltaMs));
  const before = (ms: number) => ms < times.stopMs - PARK_MS;
  const after = (ms: number) => ms > times.stopMs + PARK_MS;
  if (deltaMs > 0 && before(atMs) && !before(target)) return "stopMs";
  if (deltaMs < 0 && after(atMs) && !after(target)) return "stopMs";
  return target;
};

const LANDMARKS = ["startMs", "stopMs", "endMs"] as const;

/**
 * Where ⏭ takes the preview from `atMs`: the next handle ahead — the stop point from anywhere
 * before it, so a first press lands on the frame the player freezes on, and the reveal end from
 * there. Past the reveal end it stays there.
 */
export const skipForwardTo = (atMs: number, times: CutTimes): keyof CutTimes =>
  LANDMARKS.find((h) => times[h] > atMs + PARK_MS) ?? "endMs";

/**
 * Where ⏮ takes it: the previous handle behind — from inside the reveal, back to the stop point;
 * from between the start and the stop point (or parked on it), back to the start.
 */
export const skipBackTo = (atMs: number, times: CutTimes): keyof CutTimes =>
  [...LANDMARKS].reverse().find((h) => times[h] < atMs - PARK_MS) ?? "startMs";
