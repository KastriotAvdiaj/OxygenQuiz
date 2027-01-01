import { create } from "zustand";

/**
 * The friends panel (docs/auth/friends.md), mounted once at the router's root. A store, because it is
 * opened from both headers, the Friends page and a toast raised outside React.
 */
type FriendsPanelStore = {
  isOpen: boolean;
  /** Whose conversation it shows; null for the list. Outlives `isOpen`, so nothing changes while it slides away. */
  chatWith: string | null;
  /** A lobby opened for a friend by *Play*: they are asked once its page is really open. */
  inviteOnArrival: { userId: string; username: string; roomCode: string } | null;
  openList: () => void;
  openChat: (userId: string) => void;
  close: () => void;
};

export const useFriendsPanel = create<FriendsPanelStore>((set) => ({
  isOpen: false,
  chatWith: null,
  inviteOnArrival: null,
  openList: () => set({ isOpen: true, chatWith: null }),
  openChat: (userId) => set({ isOpen: true, chatWith: userId }),
  close: () => set({ isOpen: false }),
}));
