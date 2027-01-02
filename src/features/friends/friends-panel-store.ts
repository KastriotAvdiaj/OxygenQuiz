import { create } from "zustand";

/**
 * The friends panel (docs/auth/friends.md), mounted once at the router's root. A store, because it is
 * opened from both headers, the Friends page and a toast raised outside React.
 */
type FriendsPanelStore = {
  isOpen: boolean;
  /** Whose conversation it shows; null for the list. Outlives `isOpen`, so nothing changes while it slides away. */
  chatWith: string | null;
  /** Whose profile it shows, over the list or the chat it was opened from. */
  profileOf: string | null;
  /** A lobby opened for a friend by *Play*: they are asked once its page is really open. */
  inviteOnArrival: { userId: string; username: string; roomCode: string } | null;
  openList: () => void;
  openChat: (userId: string) => void;
  openProfile: (userId: string) => void;
  closeProfile: () => void;
  close: () => void;
};

export const useFriendsPanel = create<FriendsPanelStore>((set) => ({
  isOpen: false,
  chatWith: null,
  profileOf: null,
  inviteOnArrival: null,
  openList: () => set({ isOpen: true, chatWith: null, profileOf: null }),
  openChat: (userId) => set({ isOpen: true, chatWith: userId, profileOf: null }),
  // `chatWith` outlives a closed panel: only one that is on screen is somewhere to go back to.
  openProfile: (userId) => set((s) => ({ isOpen: true, profileOf: userId, chatWith: s.isOpen ? s.chatWith : null })),
  closeProfile: () => set({ profileOf: null }),
  close: () => set({ isOpen: false }),
}));
