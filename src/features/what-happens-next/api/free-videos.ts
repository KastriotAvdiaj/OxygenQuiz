import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/Api-client";
import { freeVideoKeys } from "@/lib/query-keys";
import type { MediaCredit } from "@/features/media/api/upload-media";
import type { VideoSource } from "./video-cuts";

/**
 * Free video libraries for a Video question (docs/media/free-video-sources.md, ADR 0054): search
 * Pexels, Pixabay, NASA and Wikimedia Commons through our API, and import the chosen video as the
 * question's source. The import names a video by provider and id only — the server finds the file
 * and its credit itself, so nothing here chooses what the server downloads or what licence it claims.
 */

export type FreeVideoProviderId = "pexels" | "pixabay" | "nasa" | "wikimedia";

export type FreeVideoProvider = { id: FreeVideoProviderId; name: string; enabled: boolean };

export type FreeVideo = {
  provider: FreeVideoProviderId;
  id: string;
  /** A still served by the library; the grid shows it, nothing stores it. */
  thumbUrl: string;
  /** Null when the library doesn't say in its results (NASA). */
  durationMs?: number | null;
  width: number;
  height: number;
  title?: string | null;
  author?: string | null;
  license?: string | null;
};

export type FreeVideoPage = { items: FreeVideo[]; page: number; hasMore: boolean };

export type ImportedFreeVideo = {
  source: VideoSource;
  /** A rendition on the library's own host, for the editor's preview only — players never load it. */
  previewUrl: string;
  title?: string | null;
  credit: MediaCredit;
};

/** Mirrors StockImageService.MaxQueryLength, which the video search shares. */
export const MAX_FREE_VIDEO_QUERY = 100;

export const useFreeVideoProviders = (enabled = true) =>
  useQuery({
    queryKey: freeVideoKeys.providers(),
    queryFn: () => api.get<FreeVideoProvider[]>("/media/video-stock/providers").then((r) => r.data),
    staleTime: Infinity, // site settings: they don't change under an open editor
    enabled,
    throwOnError: false,
  });

export const useFreeVideoSearch = (provider: FreeVideoProviderId, q: string) =>
  useInfiniteQuery({
    queryKey: freeVideoKeys.search(provider, q),
    queryFn: ({ pageParam }) =>
      api
        .get<FreeVideoPage>("/media/video-stock/search", {
          params: { provider, q, page: pageParam },
          skipErrorToast: true, // the dialog says why in place
        })
        .then((r) => r.data),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore && last.page < 20 ? last.page + 1 : undefined),
    enabled: q.trim().length > 0,
    staleTime: 5 * 60_000,
    // A busy or switched-off library is normal; the default would throw to the error boundary and
    // take the whole editor — the unsaved quiz with it — down.
    throwOnError: false,
  });

/** Imports a video as the question's source. Called by the editor's session, which outlives the dialog. */
export const importFreeVideo = async (video: Pick<FreeVideo, "provider" | "id">) =>
  (
    await api.post<ImportedFreeVideo>(
      "/media/video-stock/import",
      { provider: video.provider, id: video.id },
      { skipErrorToast: true },
    )
  ).data;
