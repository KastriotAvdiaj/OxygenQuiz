import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/Api-client";
import { friendKeys, messageKeys } from "@/lib/query-keys";

/** Friends, requests and blocks (docs/auth/friends.md). Mirrors DTOs/Friends/FriendDTOs.cs. */
export type FriendUser = {
  userId: string;
  username: string;
  profileImageUrl?: string | null;
  /** Friends since, asked at, or blocked at — by the list it is in. */
  since: string;
  /** Has the app open now. Only ever true for friends. */
  online: boolean;
};

export type FriendsOverview = {
  friends: FriendUser[];
  received: FriendUser[];
  sent: FriendUser[];
  blocked: FriendUser[];
};

/** What the signed-in account has with another one. */
export type FriendRelation = "none" | "friends" | "received" | "sent" | "blocked";

export const relationTo = (overview: FriendsOverview, userId: string): FriendRelation => {
  const lists = ["friends", "received", "sent", "blocked"] as const;
  return lists.find((list) => overview[list].some((u) => u.userId === userId)) ?? "none";
};

export const friendsQueryOptions = () =>
  queryOptions({
    queryKey: friendKeys.overview(),
    queryFn: async () => (await api.get("/friends")).data as FriendsOverview,
  });

/**
 * `live` for a list that shows who is online: read afresh when it opens and every 15 seconds while
 * it is up. The server pushes nothing when a friend comes or goes.
 */
export const useFriends = ({ live = false } = {}) =>
  useQuery({ ...friendsQueryOptions(), ...(live && { refetchInterval: 15_000, refetchOnMount: "always" as const }) });

/** A friend's own page: no "last played", as there is no "last seen". */
export type FriendProfile = Pick<FriendUser, "userId" | "username" | "profileImageUrl"> & {
  friendsSince: string;
  joinedAt: string;
  quizzesPlayed: number;
  questionsAnswered: number;
  correctAnswers: number;
  matchesPlayed: number;
  matchesWon: number;
  matchesTied: number;
};

/** The profile shows its own error. */
export const useFriendProfile = (userId: string) =>
  useQuery({
    queryKey: friendKeys.profile(userId),
    queryFn: async () => (await api.get(`/friends/${userId}/profile`, { skipErrorToast: true })).data as FriendProfile,
    retry: false,
  });

/** Someone a name search found. `exact`: it is the name that was typed, not one close to it. */
export type FoundUser = Pick<FriendUser, "userId" | "username" | "profileImageUrl"> & { exact: boolean };

/** Nothing is asked while `name` is empty. The search shows its own errors. */
export const useFindUsers = (name: string) =>
  useQuery({
    queryKey: friendKeys.search(name),
    queryFn: async () => ({
      name,
      people: (await api.get("/friends/search", { params: { name }, skipErrorToast: true })).data as FoundUser[],
    }),
    enabled: !!name,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

const useFriendMutation = <TInput, TResult = unknown>(mutationFn: (input: TInput) => Promise<TResult>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // Refused too: "that request is no longer there" means the list on screen is out of date.
    // Messages too: who is a friend decides who can write.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: friendKeys.all }),
        queryClient.invalidateQueries({ queryKey: messageKeys.all }),
      ]),
  });
};

/** `accepted`: they had already asked, so you are friends now. */
export type FriendRequestResult = { username: string; accepted: boolean };

export const useSendFriendRequest = () =>
  useFriendMutation(
    async (to: { userId: string }) => (await api.post("/friends/requests", to)).data as FriendRequestResult,
  );

export const useAcceptFriend = () =>
  useFriendMutation((userId: string) => api.post(`/friends/requests/${userId}/accept`));

/** Declines their request, cancels yours, or ends the friendship. */
export const useRemoveFriend = () => useFriendMutation((userId: string) => api.delete(`/friends/${userId}`));

export const useBlockUser = () => useFriendMutation((userId: string) => api.put(`/friends/blocks/${userId}`));

export const useUnblockUser = () => useFriendMutation((userId: string) => api.delete(`/friends/blocks/${userId}`));

/** Tells an online friend about the lobby you're in. */
export const useInviteToLobby = () =>
  useFriendMutation(({ userId, roomCode }: { userId: string; roomCode: string }) =>
    api.post(`/friends/${userId}/lobby-invite`, { roomCode }),
  );
