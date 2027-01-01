import { useState } from "react";
import type { LobbyChatMessage } from "../../hooks/use-lobby-chat";
import type { Participant } from "../../hooks/use-lobby-connection";
import { LobbyChatMessenger } from "./lobby-chat-messenger";
import { LobbyChatView } from "./lobby-chat-view";
import type { SelectedQuiz } from "@/types/quiz-types";

/** Where the chat is drawn: the desktop board's panel, or the Messenger-style window under `lg`. */
export type ChatShell = "panel" | "window";

interface LobbyChatProps {
  shell: ChatShell;
  messages: LobbyChatMessage[];
  username: string;
  /** The roster, for the avatars beside the messages. */
  participants: Participant[];
  /** Who is writing now. */
  typing: string[];
  onTyping: () => void;
  onSend: (text: string) => Promise<void>;
  /** The lobby's current pick, marked on the suggestion it came from. */
  selectedQuizId?: string;
  /** Host only: play a suggested quiz. */
  onPickQuiz?: (quiz: SelectedQuiz) => void;
}

/**
 * Composer half of the lobby chat: owns the draft and the in-flight state, and delegates
 * rendering to LobbyChatView (desktop panel) or LobbyChatMessenger (window under `lg`).
 *
 * **It deliberately owns no subscription.** `useLobbyChat` lives up in MultiplayerLobbyPage and
 * the messages arrive here as props, which is what lets the lobby render chat in two shells —
 * the desktop panel and the window under `lg`. The hook registers handlers on the *shared* SignalR
 * connection and its cleanup calls `connection.off("ChatHistory")`, which removes handlers for
 * that event globally: a second mounted copy would mean unmounting either one silently killed
 * the other's messages. See docs/RESPONSIVE.md ("a shared child that owns live state").
 *
 * With the window open both shells are mounted (CSS hides one), so two copies of this component
 * exist and keep independent drafts. Harmless in practice — only one is ever visible, and the only way to
 * swap is to cross the `lg` breakpoint mid-sentence.
 */
export const LobbyChat = ({
  shell,
  messages,
  username,
  participants,
  typing,
  onTyping,
  onSend,
  selectedQuizId,
  onPickQuiz,
}: LobbyChatProps) => {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  /** True once it is sent. */
  const send = async (text: string) => {
    if (!text || sending) return false;
    setSending(true);
    try {
      await onSend(text);
      return true;
    } catch {
      // Notification is surfaced by the context layer; keep the draft so they can retry.
      return false;
    } finally {
      setSending(false);
    }
  };

  const submit = async () => {
    // Only what was sent: they may be writing the next one already.
    if (await send(draft.trim())) setDraft((now) => (now === draft ? "" : now));
  };

  const changeDraft = (value: string) => {
    setDraft(value);
    if (value.trim()) onTyping();
  };

  const view = {
    messages,
    username,
    participants,
    typing,
    draft,
    sending,
    onDraftChange: changeDraft,
    onSubmit: submit,
    selectedQuizId,
    onPickQuiz,
  };
  return shell === "window" ? (
    <LobbyChatMessenger {...view} onLike={() => send("👍")} />
  ) : (
    <LobbyChatView {...view} />
  );
};
