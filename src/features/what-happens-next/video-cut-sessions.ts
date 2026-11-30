import { useSyncExternalStore } from "react";
import {
  apiMessage,
  requestCut,
  toCutSelection,
  uploadSourceVideo,
  type VideoCutSelection,
  type VideoSource,
} from "./api/video-cuts";
import { defaultCut, MAX_SOURCE_SECONDS, validateCut, type CutTimes } from "./cut-rules";

/**
 * A question's video editing, kept apart from the editor that shows it
 * (docs/quiz/what-happens-next-questions.md, "Authoring").
 *
 * The builder shows one question at a time, so the editor unmounts the moment the author clicks
 * another one. Its work did too: the chosen file, the handles, an upload half done, a cut on its
 * way — the video was simply gone from the question. Here it outlives the editor:
 *
 * - the **upload** and the **cut request** run here, so they finish with nobody watching;
 * - coming back to the question finds the same file playing and the handles where they were;
 * - **leaving uses the cut as it is** (`leave`): a video whose handles were never confirmed with
 *   *Use this cut* is cut anyway and given to the question through `onCommit`, which writes to the
 *   builder directly — there may be no editor left to tell.
 *
 * It also owns the preview's object URL, revoked when its file is replaced or removed. One session
 * per question id; `clearVideoCutSessions` drops them all when the builder goes.
 */
export type VideoCutSession = {
  file: File;
  /** The preview plays the file from here — the uploaded source is never served back. */
  url: string;
  durationMs: number | null;
  times: CutTimes | null;
  /** 0–1 while uploading. */
  progress: number;
  uploading: boolean;
  source: VideoSource | null;
  requesting: boolean;
  problem: string | null;
  /** Leave was called while the upload ran: cut as soon as it is done. */
  cutWhenUploaded: boolean;
};

export type SessionKey = string | number;

/** Where a cut made for a question goes: the question's own video. */
export type CommitCut = (cut: VideoCutSelection) => void;

const sessions = new Map<SessionKey, VideoCutSession>();
/** The cut each question has right now, as its editor last said — what `leave` compares against. */
const committedTimes = new Map<SessionKey, CutTimes | null>();
const commits = new Map<SessionKey, CommitCut>();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Replaces a session's fields — a new object, so `useSyncExternalStore` sees the change. */
const update = (key: SessionKey, file: File, fields: Partial<VideoCutSession>) => {
  const current = sessions.get(key);
  if (!current || current.file !== file) return; // a file since replaced or removed: ignore
  sessions.set(key, { ...current, ...fields });
  emit();
};

export const getVideoCutSession = (key: SessionKey) => sessions.get(key) ?? null;

export const useVideoCutSession = (key: SessionKey) =>
  useSyncExternalStore(subscribe, () => getVideoCutSession(key));

/** Starts over with this file. The previous file's preview URL is released. */
export function chooseVideo(key: SessionKey, file: File) {
  removeVideo(key);
  sessions.set(key, {
    file,
    url: URL.createObjectURL(file),
    durationMs: null,
    times: null,
    progress: 0,
    uploading: false,
    source: null,
    requesting: false,
    problem: null,
    cutWhenUploaded: false,
  });
  emit();
}

/** Back to nothing chosen; the preview URL is released. */
export function removeVideo(key: SessionKey) {
  const session = sessions.get(key);
  if (!session) return;
  URL.revokeObjectURL(session.url);
  sessions.delete(key);
  emit();
}

/**
 * The browser has read the file's header. Too long → the session ends with the reason (returned,
 * for the editor to show); otherwise the handles get their defaults and the upload starts — it is
 * usually done before the author has placed them.
 */
export function videoMetadataLoaded(key: SessionKey, durationMs: number): string | null {
  const session = sessions.get(key);
  if (!session) return null;
  if (!Number.isFinite(durationMs) || durationMs > MAX_SOURCE_SECONDS * 1000) {
    removeVideo(key);
    return `That video is longer than ${MAX_SOURCE_SECONDS / 60} minutes. Trim it, then upload it.`;
  }
  if (session.durationMs !== null) return null; // metadata again for the same file (remount)

  const { file } = session;
  update(key, file, { durationMs, times: defaultCut(durationMs), uploading: true });
  uploadSourceVideo(file, (progress) => update(key, file, { progress })).then(
    (source) => {
      update(key, file, { source, uploading: false });
      if (sessions.get(key)?.cutWhenUploaded) cut(key);
    },
    (error) =>
      update(key, file, { uploading: false, problem: apiMessage(error, "The video couldn't be uploaded. Try again.") }),
  );
  return null;
}

export function setCutTimes(key: SessionKey, times: CutTimes) {
  const session = sessions.get(key);
  if (session) update(key, session.file, { times });
}

/**
 * Asks the server for the session's cut and gives it to the question. Called by *Use this cut*,
 * and by `leave` for a cut nobody confirmed. Resolves when the request is answered.
 */
export async function cut(key: SessionKey): Promise<VideoCutSelection | null> {
  const session = sessions.get(key);
  if (!session?.source || !session.times || !session.durationMs) return null;
  if (validateCut(session.times, session.durationMs)) return null;

  const { file, times } = session;
  update(key, file, { requesting: true, problem: null, cutWhenUploaded: false });
  try {
    const selection = toCutSelection(await requestCut({ sourceAssetId: session.source.assetId, ...times }));
    update(key, file, { requesting: false });
    if (sessions.get(key)?.file === file) {
      committedTimes.set(key, times);
      commits.get(key)?.(selection);
    }
    return selection;
  } catch (error) {
    update(key, file, { requesting: false, problem: apiMessage(error, "The cut couldn't be made. Try again.") });
    return null;
  }
}

/**
 * The editor showing this question says where the question's video is and how to give it a new
 * one. Called on every render that changes either; cheap.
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
 * The editor is going (the author opened another question). If the handles don't match the
 * question's cut — or it has none — the cut is made as they are now: at once, or when the upload
 * is done. Checked a tick later, so StrictMode's unmount-and-remount in development (or the same
 * question shown again straight away) isn't taken for leaving.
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
      if (!mounted.get(key)) cutIfUnconfirmed(key);
    }, 0),
  );
}

function cutIfUnconfirmed(key: SessionKey) {
  const session = sessions.get(key);
  if (!session?.times || session.requesting) return;
  const committed = committedTimes.get(key);
  const same =
    !!committed &&
    committed.startMs === session.times.startMs &&
    committed.stopMs === session.times.stopMs &&
    committed.endMs === session.times.endMs;
  if (same) return;
  if (session.uploading) update(key, session.file, { cutWhenUploaded: true });
  else if (session.source) void cut(key);
}

/** Drops every session and releases their preview URLs — the builder is closing. */
export function clearVideoCutSessions() {
  pendingLeaves.forEach((t) => clearTimeout(t));
  pendingLeaves.clear();
  mounted.clear();
  sessions.forEach((s) => URL.revokeObjectURL(s.url));
  sessions.clear();
  committedTimes.clear();
  commits.clear();
  emit();
}
