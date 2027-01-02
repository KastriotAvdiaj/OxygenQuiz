import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { X } from "lucide-react";
import { useFriendsPanel } from "@/features/friends/friends-panel-store";
import { useUser } from "@/lib/Auth";
import { AvatarCircle } from "@/pages/Quiz/Multiplayer/components/game/floating-avatar-cluster";
import { useMessagesOverview } from "../api/messages";
import { hideChatHead, showChatHead, useChatHeads } from "../chat-heads-store";

/** More would climb over the page; the rest are in the friends panel. */
const MAX_HEADS = 4;

/**
 * Whoever wrote to you, as a round picture in the bottom right corner, on every page
 * (docs/auth/messages.md). Instead of a toast for each message. Pressing it opens the chat; the X
 * takes it away until they write again.
 */
export const ChatHeads = () => {
  const { data: user } = useUser();
  return user ? <Heads /> : null;
};

const Heads = () => {
  const conversations = useMessagesOverview().data?.conversations ?? [];
  const shown = useChatHeads((s) => s.shown);
  const { isOpen, openChat } = useFriendsPanel();
  // The open panel has every chat in it already.
  const heads = isOpen ? [] : conversations.filter((c) => shown[c.userId] ?? c.unread > 0).slice(0, MAX_HEADS);

  return (
    <MotionConfig reducedMotion="user">
      <p role="status" className="sr-only">
        {heads.filter((c) => c.unread > 0).map((c) => `New message from ${c.username}.`).join(" ")}
      </p>
      {/* Under `lg` the corner belongs to the dashboard's menu and the lobby's chat button: above them. */}
      <ul
        aria-label="Chats"
        className="pointer-events-none fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4 z-30 flex flex-col-reverse gap-3 empty:hidden lg:bottom-6 lg:right-6"
      >
        <AnimatePresence initial={false}>
          {heads.map(({ userId, username, profileImageUrl, unread }) => (
            <motion.li
              key={userId}
              layout="position"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.5 }}
              transition={{ duration: 0.2 }}
              className="group pointer-events-auto relative"
            >
              <button
                type="button"
                title={username}
                aria-label={`Chat with ${username}${unread ? `, ${unread} new` : ""}`}
                onClick={() => {
                  // Read, it would count as nothing waiting and vanish: it stays until they remove it.
                  showChatHead(userId);
                  openChat(userId);
                }}
                className="block rounded-full shadow-lg shadow-black/25 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                <AvatarCircle username={username} profileImageUrl={profileImageUrl} className="h-14 w-14" textClassName="text-lg" />
              </button>
              {unread > 0 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-background bg-destructive px-1 text-xs font-bold leading-none text-white animate-in zoom-in-50 duration-200"
                >
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
              {/* On hover and focus, and always where nothing can hover. */}
              <button
                type="button"
                aria-label={`Remove the chat with ${username}`}
                onClick={() => hideChatHead(userId)}
                className="absolute -left-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background text-foreground opacity-0 shadow transition-opacity before:absolute before:-inset-1.5 hover:bg-muted focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group-hover:opacity-100 [@media(hover:none)]:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </MotionConfig>
  );
};
