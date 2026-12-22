import { useQuery } from '@tanstack/react-query';
import { apiService } from '@/lib/Api-client';
import { QueryConfig } from '@/lib/React-query';
import type { QuizSession, SessionGradingStatus } from '../../../../types/quiz-session-types';

export const getQuizSession = ({ sessionId }: { sessionId: string }): Promise<QuizSession> => {
  return apiService.get(`/QuizSessions/${sessionId}`);
};

export const getGradingStatus = ({ sessionId }: { sessionId:string }): Promise<SessionGradingStatus> => {
  return apiService.get(`/QuizSessions/${sessionId}/grading-status`);
}

export const getSessionResults = ({ sessionId }: { sessionId: string }): Promise<QuizSession> => {
  return apiService.get(`/QuizSessions/${sessionId}/results`);
};

/**
 * One player's line in a finished multiplayer match (mirrors the API's `MatchPlayerDto`).
 * `sessionId` is the point: it is what the review screen loads to show their answers.
 */
export type MatchPlayer = {
  sessionId: string;
  userId: string;
  username: string;
  profileImageUrl: string | null;
  totalScore: number;
  correctAnswers: number;
  /** Has questions they were not present for — the review screen says "left" rather than blanks. */
  leftEarly: boolean;
  isWinner: boolean;
};

export const getMatchPlayers = ({
  sessionId,
}: {
  sessionId: string;
}): Promise<MatchPlayer[]> =>
  apiService.get(`/QuizSessions/${sessionId}/match-players`);

type UseGetQuizSessionOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getQuizSession>;
};

export const useGetQuizSession = ({ 
  sessionId, 
  queryConfig 
}: UseGetQuizSessionOptions) => {
  return useQuery({
    queryKey: ['quiz-session', sessionId],
    queryFn: () => getQuizSession({ sessionId }),
    enabled: !!sessionId,
    ...queryConfig,
  });
};

type UseGetGradingStatusOptions = {
  sessionId: string;
  // Allow the component to enable/disable polling
  enabled?: boolean; 
  queryConfig?: QueryConfig<typeof getGradingStatus>;
};

export const useGetGradingStatus = ({
  sessionId,
  enabled = true,
  queryConfig,
}: UseGetGradingStatusOptions) => {
  return useQuery({
    queryKey: ['grading-status', sessionId],
    queryFn: () => getGradingStatus({ sessionId }),
    enabled: !!sessionId && enabled,
    // This is the polling magic. It refetches every 2 seconds.
    // It cleverly stops polling once the data indicates grading is complete.
    refetchInterval: (query) => 
      query.state.data?.isGradingComplete ? false : 2000,
    ...queryConfig,
  });
};


type UseGetSessionResultsOptions = {
  sessionId: string;
  /**
   * Hold the request — the results view uses it to fetch another player's session only once
   * you ask for it.
   *
   * Its own option rather than something passed through `queryConfig`, matching
   * `useGetGradingStatus` above. `QueryConfig<T>` is `Omit<ReturnType<T>, …>` and `ReturnType`
   * of a fetcher is its *promise*, so the type resolves to a Promise with two keys removed:
   * it accepts `{}` and rejects every real query option, `enabled` included. Fixing that
   * properly means retyping it off `UseQueryOptions`, which several hooks currently lean on
   * being wrong — a change with its own diff, not a rider on this one.
   */
  enabled?: boolean;
  queryConfig?: QueryConfig<typeof getSessionResults>;
};

/**
 * The finished session, as a query definition rather than a hook.
 *
 * Shared with the route loader (`loaders/quiz-results.loader.tsx`), which warms this exact
 * key before the results page mounts — that is what stopped the page painting a second
 * loading screen the moment the first one finished. The key has to be defined in one place
 * for that to work: a loader that prefetches a *nearly* matching key fills the cache with
 * something the component never reads, and the only symptom is the loader coming back.
 *
 * Distinct from `['quiz-session', id]` on purpose — /results returns the graded session,
 * `getQuizSession` the in-progress one, and they must not share a cache entry.
 */
export const sessionResultsQueryOptions = (sessionId: string) => ({
  queryKey: ['quiz-session-results', sessionId],
  queryFn: () => getSessionResults({ sessionId }),
});

export const useGetSessionResults = ({
  sessionId,
  enabled = true,
  queryConfig,
}: UseGetSessionResultsOptions) => {
  return useQuery({
    ...sessionResultsQueryOptions(sessionId),
    enabled: !!sessionId && enabled,
    ...queryConfig,
  });
};

/** Shared with the results route's loader, which has to warm this exact key. */
export const matchPlayersQueryOptions = (sessionId: string) => ({
  queryKey: ['match-players', sessionId],
  queryFn: () => getMatchPlayers({ sessionId }),
});

/**
 * The other players in this session's match, or an empty list for single player.
 *
 * Asked on every results page, so the empty answer is the common one and is not an error. A match
 * is finished and immutable by the time anyone can see this screen, which is why it never refetches
 * on focus: nothing about a played match changes.
 */
export const useMatchPlayers = ({ sessionId }: { sessionId: string }) => {
  return useQuery({
    ...matchPlayersQueryOptions(sessionId),
    enabled: !!sessionId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    // Whose answers to switch between is an extra: without it, your own review still reads.
    throwOnError: false,
  });
};