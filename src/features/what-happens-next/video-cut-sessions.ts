import { useSyncExternalStore } from "react";
import {
  apiMessage,
  requestCut,
  toCutSelection,
  uploadSourceVideo,
  type VideoCutSelection,
  type VideoSource,
} from "./api/video-cuts";
import { importFreeVideo, type FreeVideo } from "./api/free-videos";
import type { MediaCredit } from "@/features/media/api/upload-media";
import { defaultCut, MAX_SOURCE_SECONDS, validateCut, type CutTimes } from "./cut-rules";

/**
 * A question's video editing, kept apart from the editor that shows it
 * (docs/quiz/what-happens-next-questions.md, "Authoring").
 *
 * **The cut saves itself.** There is no button to confirm it: once the source is uploaded, the
 * handles as they are become the question's cut, and again `AUTO_CUT_DELAY_MS` after each time
 * the author stops moving them. Each save is one cut on the server — a queued ffmpeg job, free to
 * the author (a cut's parts don't count as unsaved uploads, and the sweep drops the ones no
 * question kept after a day), which is why it waits for the handles to settle rather than
 * following every drag.
 *
 * **It outlives the editor.** The builder shows one question at a time, so the editor unmounts
 * the moment the author clicks another one. The upload and the cut run here and finish with
 * nobody watching; leaving saves a cut that was still waiting for its delay at once (`leave`);
 * coming back finds the same file playing and the handles where they were. A new cut reaches the
 * question through `onCommit`, which writes to the builder directly — there may be no editor
 * left to tell.
 *
 * It also owns the preview's object URL, revoked when its file is replaced or removed. One session
 * per question id; `clearVideoCutSessions` drops them all when the builder goes.
 *
 * **Two ways in, one way on.** A file from the author's device is uploaded (`chooseVideo`); a
 * video from a free library is imported by the server (`chooseFreeVideo`,
 * docs/media/free-video-sources.md). Either way the result is a source, and the handles, the
 * auto-saving cut and everything after are the same.
 */
export type VideoCutSession = {
  /** What this session is about: the file, or the library pick — a stale answer for another is ignored. */
  token: object;
  /** The author's file, when it came from their device. */
  file: File | null;
  /** The library video, when it came from one: what to call it, and its credit once imported. */
  library: { provider: string; title: string; credit: MediaCredit | null } | null;
  /**
   * The preview plays from here: the author's own file (an object URL), or — for a library video
   * — a rendition on the library's own host. The source we stored is never served back. Empty
   * until a library import answers.
   */
  url: string;
  durationMs: number | null;
  times: CutTimes | null;
  /** 0–1 while uploading. */
  progress: number;
  uploading: boolean;
  source: VideoSource | null;
  /** A cut is being asked for. */
  requesting: boolean;
  /** The handles moved since the question's cut, and a save is due. */
  unsaved: boolean;
  problem: string | null;
};

export type SessionKey = string | number;

/** Where a cut made for a question goes: the question's own video. */
export type CommitCut = (cut: VideoCutSelection) => void;

/** How long the handles must rest before their cut is saved. */
export const AUTO_CUT_DELAY_MS = 1500;

const sessions = new Map<SessionKey, VideoCutSession>();
/** The cut each question has right now, as its editor last said — what a save compares against. */
const committedTimes = new Map<SessionKey, CutTimes | null>();
const commits = new Map<SessionKey, CommitCut>();
const saveTimers = new Map<SessionKey, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Replaces a session's fields — a new object, so `useSyncExternalStore` sees the change. */
const update = (key: SessionKey, token: object, fields: Partial<VideoCutSession>) => {
  const current = sessions.get(key);
  if (!current || current.token !== token) return; // a video since replaced or removed: ignore
  sessions.set(key, { ...current, ...fields });
  emit();
};

const sameTimes = (a: CutTimes | null | undefined, b: CutTimes | null | undefined) =>
  !!a && !!b && a.startMs === b.startMs && a.stopMs === b.stopMs && a.endMs === b.endMs;

export const getVideoCutSession = (key: SessionKey) => sessions.get(key) ?? null;

export const useVideoCutSession = (key: SessionKey) =>
  useSyncExternalStore(subscribe, () => getVideoCutSession(key));

/** Starts over with this file. The previous file's preview URL is released. */
export function chooseVideo(key: SessionKey, file: File) {
  removeVideo(key);
  sessions.set(key, {
    token: file,
    file,
    library: null,
    url: URL.createObjectURL(file),
    durationMs: null,
    times: null,
    progress: 0,
    uploading: false,
    source: null,
    requesting: false,
    unsaved: false,
    problem: null,
  });
  emit();
}

/**
 * Starts over with a video from a free library: the server imports it (it can take a few seconds
 * — the editor shows it importing), and once it answers, the preview plays the library's own
 * rendition and the handles get their defaults, as an upload's do. Its length was checked by the
 * server against the import limit, not the upload's three minutes.
 */
export function chooseFreeVideo(key: SessionKey, video: FreeVideo, providerName: string) {
  removeVideo(key);
  const token = {};
  sessions.set(key, {
    token,
    file: null,
    library: { provider: providerName, title: video.title?.trim() || `${providerName} video`, credit: null },
    url: "",
    durationMs: null,
    times: null,
    progress: 0,
    uploading: true,
    source: null,
    requesting: false,
    unsaved: true,
    problem: null,
  });
  emit();
  importFreeVideo(video).then(
    (imported) => {
      const durationMs = imported.source.durationMs;
      update(key, token, {
        url: imported.previewUrl,
        source: imported.source,
        durationMs,
        times: defaultCut(durationMs),
        uploading: false,
        library: { provider: providerName, title: imported.title?.trim() || `${providerName} video`, credit: imported.credit },
      });
      if (!saveTimers.has(key)) saveNow(key);
    },
    (error) =>
      update(key, token, { uploading: false, problem: apiMessage(error, "The video couldn't be imported. Try another.") }),
  );
}

/** Back to nothing chosen; the preview URL is released and a pending save dropped. */
export function removeVideo(key: SessionKey) {
  clearTimeout(saveTimers.get(key));
  saveTimers.delete(key);
  const session = sessions.get(key);
  if (!session) return;
  if (session.file) URL.revokeObjectURL(session.url);
  sessions.delete(key);
  emit();
}

/**
 * The browser has read the file's header. Too long → the session ends with the reason (returned,
 * for the editor to show); otherwise the handles get their defaults and the upload starts. When
 * it is done, the handles as they are by then are saved.
 */
export function videoMetadataLoaded(key: SessionKey, durationMs: number): string | null {
  const session = sessions.get(key);
  if (!session) return null;
  // A library video's length came from the server's import; the upload limit isn't its limit.
  if (session.library) return null;
  if (!session.file) return null;
  if (!Number.isFinite(durationMs) || durationMs > MAX_SOURCE_SECONDS * 1000) {
    removeVideo(key);
    return `That video is longer than ${MAX_SOURCE_SECONDS / 60} minutes. Trim it, then upload it.`;
  }
  if (session.durationMs !== null) return null; // metadata again for the same file (remount)

  const file = session.file;
  update(key, file, { durationMs, times: defaultCut(durationMs), uploading: true, unsaved: true });
  uploadSourceVideo(file, (progress) => update(key, file, { progress })).then(
    (source) => {
      update(key, file, { source, uploading: false });
      if (!saveTimers.has(key)) saveNow(key); // otherwise the handles are moving: their timer saves
    },
    (error) =>
      update(key, file, { uploading: false, problem: apiMessage(error, "The video couldn't be uploaded. Try again.") }),
  );
  return null;
}

/** The author moved a handle. Its cut is saved once the handles have rested. */
export function setCutTimes(key: SessionKey, times: CutTimes) {
  const session = sessions.get(key);
  if (!session) return;
  update(key, session.token, { times, unsaved: !sameTimes(times, committedTimes.get(key)) });
  clearTimeout(saveTimers.get(key));
  saveTimers.set(
    key,
    setTimeout(() => {
      saveTimers.delete(key);
      saveNow(key);
    }, AUTO_CUT_DELAY_MS),
  );
}

/**
 * Saves the handles as the question's cut, if they differ from it and can be cut — not before the
 * upload is done (its completion calls this), and never two requests at once: a save asked for
 * while one is answering runs when it has been answered.
 */
function saveNow(key: SessionKey) {
  const session = sessions.get(key);
  if (!session?.source || !session.times || !session.durationMs || session.requesting) return;
  if (sameTimes(session.times, committedTimes.get(key))) {
    if (session.unsaved) update(key, session.token, { unsaved: false });
    return;
  }
  if (validateCut(session.times, session.durationMs)) return;
  void cut(key, session.token, session.source, session.times);
}

async function cut(key: SessionKey, token: object, source: VideoSource, times: CutTimes) {
  update(key, token, { requesting: true, problem: null });
  try {
    const selection = toCutSelection(await requestCut({ sourceAssetId: source.assetId, ...times }));
    if (sessions.get(key)?.token !== token) return; // the video was changed or removed meanwhile
    committedTimes.set(key, times);
    commits.get(key)?.(selection);
    update(key, token, { requesting: false, unsaved: !sameTimes(sessions.get(key)?.times, times) });
    if (!saveTimers.has(key)) saveNow(key); // moved again while this one was answering
  } catch (error) {
    update(key, token, { requesting: false, problem: apiMessage(error, "The cut couldn't be saved. Try again.") });
  }
}

/**
 * The editor showing this question says where the question's video is and how to give it a new
 * one. Called after every render; cheap.
 */
export function registerEditor(key: SessionKey, value: CutTimes | null, commit: CommitCut) {
  committedTimes.set(key, value);
  commits.set(key, commit);
}

const pendingLeaves = new Map<SessionKey, ReturnType<typeof setTimeout>>();
/** Editors showing each question right now — the builder's panel and the overview's dialog can both. */
const mounted = new Map<SessionKey, number>();

/** An editor for this question has mounted: it isn't being left after all (StrictMode remounts). */
export function enterEditor(key: SessionKey) {
  mounted.set(key, (mounted.get(key) ?? 0) + 1);
  clearTimeout(pendingLeaves.get(key));
  pendingLeaves.delete(key);
}

/**
 * The editor is going (the author opened another question): a save still waiting for the handles
 * to rest happens now. Checked a tick later, so StrictMode's unmount-and-remount in development
 * (or the same question shown again straight away) isn't taken for leaving.
 */
export function leave(key: SessionKey) {
  const left = Math.max(0, (mounted.get(key) ?? 1) - 1);
  mounted.set(key, left);
  if (left > 0) return; // still shown elsewhere
  clearTimeout(pendingLeaves.get(key));
  pendingLeaves.set(
    key,
    setTimeout(() => {
      pendingLeaves.delete(key);
      if (mounted.get(key) || !saveTimers.has(key)) return;
      clearTimeout(saveTimers.get(key));
      saveTimers.delete(key);
      saveNow(key);
    }, 0),
  );
}

/** Drops every session and releases their preview URLs — the builder is closing. */
export function clearVideoCutSessions() {
  [...pendingLeaves.values(), ...saveTimers.values()].forEach((t) => clearTimeout(t));
  pendingLeaves.clear();
  saveTimers.clear();
  mounted.clear();
  sessions.forEach((s) => s.file && URL.revokeObjectURL(s.url));
  sessions.clear();
  committedTimes.clear();
  commits.clear();
  emit();
}
