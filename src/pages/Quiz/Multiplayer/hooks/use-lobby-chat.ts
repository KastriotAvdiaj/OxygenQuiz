import { useEffect, useRef, useState, useCallback } from "react";
import { useMultiplayer } from "@/hooks/useMultiplayer";
import { TYPING_EVERY_MS, TYPING_LAPSE_MS } from "@/lib/typing";
import type { SelectedQuiz } from "@/types/quiz-types";

// Mirrors the server's LobbyChatMessage (SignalR serializes it camelCased).
export interface LobbyChatMessage {
  username: string;
  text: string;
  sentUtc: string;
  isSystem: boolean;
  /** Set when the line is a player suggesting a quiz (docs/quiz/multiplayer.md §4.6). */
  suggestedQuiz?: SelectedQuiz | null;
}

/**
 * Ephemeral lobby chat. Subscribes to ChatHistory (sent on join) and ChatMessageReceived on the
 * shared SignalR connection, and exposes a `send` that invokes the hub. Messages are not stored
 * anywhere on the client beyond this state.
 */
/** Newest N messages kept in state — the list is scrollback-only, so older ones are just DOM
 *  nodes nobody scrolls back to. Keeps a long-lived lobby from unbounded growth. */
const MAX_MESSAGES = 200;

const appendCapped = (prev: LobbyChatMessage[], message: LobbyChatMessage) => {
  const next = [...prev, message];
  return next.length > MAX_MESSAGES ? next.slice(-MAX_MESSAGES) : next;
};

export const useLobbyChat = (sessionId: string) => {
  const { connection, sendLobbyMessage } = useMultiplayer();
  const [messages, setMessages] = useState<LobbyChatMessage[]>([]);
  /** Who is writing now, longest first. */
  const [typing, setTyping] = useState<string[]>([]);
  const lastTypingSent = useRef(-Infinity);

  useEffect(() => {
    if (!connection) return;

    const lapses = new Map<string, ReturnType<typeof setTimeout>>();
    const stopped = (name: string) => {
      clearTimeout(lapses.get(name));
      lapses.delete(name);
      setTyping((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : prev));
    };

    connection.on("PlayerTyping", (name: string) => {
      clearTimeout(lapses.get(name));
      lapses.set(name, setTimeout(() => stopped(name), TYPING_LAPSE_MS));
      setTyping((prev) => (prev.includes(name) ? prev : [...prev, name]));
    });

    connection.on("ChatHistory", (history: LobbyChatMessage[]) => {
      setMessages((history ?? []).slice(-MAX_MESSAGES));
    });

    connection.on("ChatMessageReceived", (message: LobbyChatMessage) => {
      setMessages((prev) => appendCapped(prev, message));
      stopped(message.username);
    });

    return () => {
      connection.off("ChatHistory");
      connection.off("ChatMessageReceived");
      connection.off("PlayerTyping");
      lapses.forEach(clearTimeout);
      setTyping([]);
    };
  }, [connection]);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      await sendLobbyMessage(sessionId, trimmed);
      // The message cleared it for the others, so the next one's first key says it again at once.
      lastTypingSent.current = -Infinity;
    },
    [sendLobbyMessage, sessionId]
  );

  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current < TYPING_EVERY_MS) return;
    lastTypingSent.current = now;
    // Nothing to tell the player if this fails: it is only a hint to the others.
    connection?.send("Typing", sessionId).catch(() => {});
  }, [connection, sessionId]);

  return { messages, send, typing, notifyTyping };
};
