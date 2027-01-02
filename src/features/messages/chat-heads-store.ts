import { create } from "zustand";

/**
 * Which chats have been put on screen or taken off it since the app was opened, by account id
 * (docs/auth/messages.md). Someone in neither list shows while they have something unread.
 */
export const useChatHeads = create<{ shown: Record<string, boolean> }>(() => ({ shown: {} }));

export const showChatHead = (id: string) => useChatHeads.setState(({ shown }) => ({ shown: { ...shown, [id]: true } }));
export const hideChatHead = (id: string) => useChatHeads.setState(({ shown }) => ({ shown: { ...shown, [id]: false } }));
