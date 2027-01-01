import { useRef, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { MessageCircle, X } from "lucide-react";
import type { Participant } from "../../hooks/use-lobby-connection";
import { PlayerAvatar } from "./lobby-chat-messenger";

interface LobbyChatWindowProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** Messages that arrived while the window was closed. 0 hides the badge. */
  unreadCount: number;
  participants: Participant[];
  username: string;
  children: ReactNode;
}

/**
 * Chat under `lg`: a round button that opens a Messenger-style window docked to the bottom right
 * (docs/quiz/multiplayer.md §4.5). Full width on a phone.
 *
 * Not a modal: the lobby behind it stays usable, so a player can ready up or the host can pick a
 * quiz with the conversation open. Rendered `lg:hidden`; the desktop board has its own chat panel.
 */
export const LobbyChatWindow = ({
  isOpen,
  onOpenChange,
  unreadCount,
  participants,
  username,
  children,
}: LobbyChatWindowProps) => {
  const launcher = useRef<HTMLButtonElement>(null);
  const close = () => {
    onOpenChange(false);
    launcher.current?.focus();
  };

  return (
    <MotionConfig reducedMotion="user">
      {/* Stays mounted under the window, which covers it, so focus has somewhere to return to. */}
      <button
        ref={launcher}
        type="button"
        onClick={() => onOpenChange(true)}
        aria-expanded={isOpen}
        aria-label={
          unreadCount > 0
            ? `Open chat, ${unreadCount} unread message${unreadCount === 1 ? "" : "s"}`
            : "Open chat"
        }
        className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-black/25 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:hidden"
      >
        <MessageCircle className="h-6 w-6" aria-hidden="true" />
        {unreadCount > 0 && (
          // aria-hidden: the count is already in the button's accessible name.
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-background bg-destructive px-1 text-xs font-bold leading-none text-white animate-in zoom-in-50 duration-200"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.section
            role="dialog"
            aria-label="Lobby chat"
            tabIndex={-1}
            // Focus goes to the window, or straight to the box where that raises no keyboard over
            // the messages (docs/RESPONSIVE.md, "Dialogs and drawers steal focus on open").
            ref={(el: HTMLElement | null) => {
              if (!el || el.contains(document.activeElement)) return;
              const canHover = window.matchMedia?.("(hover: hover)").matches;
              ((canHover && el.querySelector("input")) || el).focus({ preventScroll: true });
            }}
            onKeyDown={(e) => {
              // An open emoji picker takes Escape for itself and marks it handled.
              if (e.key === "Escape" && !e.defaultPrevented) close();
            }}
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.96 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="fixed bottom-0 right-0 z-40 flex h-[75dvh] w-full origin-bottom-right flex-col overflow-hidden rounded-t-xl border border-b-0 border-border bg-card pb-[env(safe-area-inset-bottom)] font-quiz shadow-2xl outline-none dark:border-foreground/20 sm:right-4 sm:h-[36rem] sm:max-h-[calc(100dvh-var(--header-height,4rem)-1rem)] sm:w-[25rem] lg:hidden"
          >
            <ChatHeader participants={participants} username={username} onClose={close} />
            <div className="min-h-0 flex-1">{children}</div>
          </motion.section>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
};

/** Who you are talking to: the other player in a lobby of two, everyone's names in a bigger one. */
const ChatHeader = ({
  participants,
  username,
  onClose,
}: {
  participants: Participant[];
  username: string;
  onClose: () => void;
}) => {
  const others = participants.filter((p) => p.username !== username);

  return (
    <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-3 shadow-sm">
      {others.length > 0 && (
        <div className="flex shrink-0 -space-x-4">
          {others.slice(0, 2).map((p) => (
            <PlayerAvatar
              key={p.username}
              username={p.username}
              participants={participants}
              className="h-9 w-9 ring-2 ring-card"
            />
          ))}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-base font-bold leading-tight">
          {others.map((p) => p.username).join(", ") || "Lobby chat"}
        </h2>
        <p className="truncate text-xs text-muted-foreground">
          {others.length === 0
            ? "Nobody else is here yet"
            : others.length === 1
              ? "In the lobby"
              : `${participants.length} players in the lobby`}
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close chat"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-primary transition-colors hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <X className="h-6 w-6" aria-hidden="true" />
      </button>
    </header>
  );
};
