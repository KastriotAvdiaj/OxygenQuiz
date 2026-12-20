import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import Axios from "axios";
import { api, authoredApiMessage } from "@/lib/Api-client";
import { videoCutKeys } from "@/lib/query-keys";

/**
 * The video behind a what-happens-next question (docs/media/video-cuts.md): upload the source
 * straight to storage, record it, ask for a cut, poll the cut until it is ready.
 */

export type VideoSourceUpload = {
  uploadId: string;
  uploadUrl: string;
  contentType: string;
  /** The URL is this API (development): relative to its base, sent with credentials. */
  throughApi: boolean;
  expiresAt: string;
};

export type VideoSource = { assetId: string; durationMs: number; width: number; height: number };

export type VideoCutStatus = "Processing" | "Ready" | "Failed";

export type VideoCut = {
  id: string;
  status: VideoCutStatus;
  error?: string | null;
  startMs: number;
  stopMs: number;
  endMs: number;
  leadUpUrl?: string | null;
  revealUrl?: string | null;
  stopFrameUrl?: string | null;
  leadUpDurationMs?: number | null;
};

/**
 * Uploads a source video and returns it recorded. The bytes go straight to storage on a signed
 * URL — never through the API in production, so a 200 MB file meets neither Cloudflare's request
 * limit nor the server (docs/media/video-cuts.md, "Straight to storage").
 */
export async function uploadSourceVideo(
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<VideoSource> {
  const start = (
    await api.post<VideoSourceUpload>(
      "/media/video-sources",
      // Reaching this call means the editor's declaration was ticked (ADR 0053); the API refuses
      // the upload without it.
      { byteSize: file.size, contentType: file.type || "video/mp4", rightsConfirmed: true },
      { skipErrorToast: true },
    )
  ).data;

  const progress = (e: { loaded: number; total?: number }) =>
    onProgress?.(e.total ? e.loaded / e.total : 0);
  if (start.throughApi) {
    await api.put(start.uploadUrl, file, {
      headers: { "Content-Type": start.contentType },
      onUploadProgress: progress,
      skipErrorToast: true,
    });
  } else {
    // A plain client: the app's sends the access token and the API's base URL, and a signed
    // storage URL must get neither.
    await Axios.put(start.uploadUrl, file, {
      headers: { "Content-Type": start.contentType },
      onUploadProgress: progress,
    });
  }

  return (
    await api.post<VideoSource>(`/media/video-sources/${start.uploadId}/complete`, null, {
      skipErrorToast: true,
    })
  ).data;
}

export const useUploadSourceVideo = () =>
  useMutation({
    mutationFn: ({ file, onProgress }: { file: File; onProgress?: (f: number) => void }) =>
      uploadSourceVideo(file, onProgress),
  });

/** Asks for a cut. Carries the same declaration as the upload: the cut is what keeps the record. */
export const requestCut = async (body: { sourceAssetId: string; startMs: number; stopMs: number; endMs: number }) =>
  (await api.post<VideoCut>("/media/video-cuts", { ...body, rightsConfirmed: true }, { skipErrorToast: true })).data;

export const useRequestCut = () => useMutation({ mutationFn: requestCut });

/** How often a cut still processing is asked about. A 25-second cut takes a few seconds. */
export const CUT_POLL_MS = 1500;

export const videoCutQueryOptions = (id: string) =>
  queryOptions({
    queryKey: videoCutKeys.detail(id),
    queryFn: async () => (await api.get<VideoCut>(`/media/video-cuts/${id}`)).data,
    refetchInterval: (query) => (query.state.data?.status === "Processing" ? CUT_POLL_MS : false),
  });

export const useVideoCut = (id: string | null | undefined) =>
  useQuery({ ...videoCutQueryOptions(id ?? ""), enabled: !!id });

/**
 * What an editor holds for a what-happens-next question's video: the cut it will send on save
 * (only `cutId` goes to the API), and what it needs to show the cut again. A question can be saved
 * while the cut is still processing — it waits, and is attached when the cut is ready.
 */
export type VideoCutSelection = {
  cutId: string;
  startMs: number;
  stopMs: number;
  endMs: number;
  stopFrameUrl?: string | null;
};

export const toCutSelection = (cut: VideoCut): VideoCutSelection => ({
  cutId: cut.id,
  startMs: cut.startMs,
  stopMs: cut.stopMs,
  endMs: cut.endMs,
  stopFrameUrl: cut.stopFrameUrl ?? null,
});

/** The API's own sentence for a refused upload or cut (a 400's `message`), or the fallback. */
/**
 * What to tell the author when an upload, import or cut fails: the server's own sentence when it
 * wrote one, else `fallback`. Until 2026-12-17 this read only `{ message }`, but the API's typed
 * errors arrive as ProblemDetails (`title`) — so "You have 10 free videos waiting…" and every
 * other reason showed as the fallback.
 */
export const apiMessage = (error: unknown, fallback: string): string => authoredApiMessage(error) ?? fallback;
