import { create } from "zustand";
import { TYPING_LAPSE_MS } from "@/lib/typing";

/**
 * Which friends are writing to you now (docs/auth/messages.md), by account id. Filled by the
 * notification hub, read by the open chat and the friends list.
 */
export const useTypingFriends = create<{ ids: string[] }>(() => ({ ids: [] }));

const lapses = new Map<string, ReturnType<typeof setTimeout>>();

export const friendStoppedTyping = (id: string) => {
  clearTimeout(lapses.get(id));
  lapses.delete(id);
  useTypingFriends.setState(({ ids }) => ({ ids: ids.filter((i) => i !== id) }));
};

export const friendIsTyping = (id: string) => {
  clearTimeout(lapses.get(id));
  lapses.set(id, setTimeout(() => friendStoppedTyping(id), TYPING_LAPSE_MS));
  useTypingFriends.setState(({ ids }) => (ids.includes(id) ? { ids } : { ids: [...ids, id] }));
};
