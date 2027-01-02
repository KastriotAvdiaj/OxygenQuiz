import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, MessageCircle, Undo2, Users, X } from "lucide-react";
import { isSameDay, subDays } from "date-fns";
import { LiftedButton } from "@/common/LiftedButton";
import { BlobLoader, Button } from "@/components/ui";
import { useMessagesOverview, type ConversationSummary } from "@/features/messages/api/messages";
import { useTypingFriends } from "@/features/messages/typing-store";
import formatDate from "@/lib/date-format";
import { cn } from "@/utils/cn";
import { useAcceptFriend, useFriends, useRemoveFriend, useUnblockUser, type FriendUser } from "../api/friends";
import { useFriendsPanel } from "../friends-panel-store";
import { Folding } from "./folding";
import { FriendAvatar } from "./friend-avatar";
import { FriendConfirmDialog, FriendMenu, type Confirming } from "./friend-menu";
import { FriendSearch } from "./friend-search";
import { PlayButton } from "./play-button";
import { RoundAction } from "./round-action";

/**
 * The search box and everyone under it (docs/auth/friends.md): what is waiting on you, then who is
 * online, then the rest. `manage` is the Friends page, which adds each person's profile and menu, the requests
 * you sent and who you blocked; the panel leaves those out.
 */
export const FriendsLists = ({ manage = false }: { manage?: boolean }) => {
  const { data, isError } = useFriends({ live: true });
  const overview = useMessagesOverview();
  const { openChat, openProfile } = useFriendsPanel();
  const cancel = useRemoveFriend();
  const unblock = useUnblockUser();
  const [typed, setTyped] = useState("");
  const [confirming, setConfirming] = useState<Confirming | null>(null);

  // Nothing while the message store is down, and nothing to offer someone under 16.
  const canChat = !!overview.data && overview.data.age !== "TooYoung";
  const chats = overview.data?.conversations ?? [];
  const chatOf = (userId: string) => chats.find((c) => c.userId === userId);

  const wanted = typed.trim().toLowerCase();
  const matching = <T extends { username: string }>(people: T[] = []) =>
    people.filter((p) => p.username.toLowerCase().includes(wanted));
  // The latest conversation first, as in any messages app.
  const lastAt = (f: FriendUser) => chatOf(f.userId)?.lastAt ?? "";
  const friends = matching(data?.friends).sort((a, b) => lastAt(b).localeCompare(lastAt(a)));
  // Still here so that what they wrote can be read and reported.
  const former = data ? matching(chats).filter((c) => !data.friends.some((f) => f.userId === c.userId)) : [];

  const menu = (user: FriendUser, isFriend: boolean) =>
    manage && <FriendMenu user={user} isFriend={isFriend} onPick={setConfirming} />;
  const group = (title: string, online: boolean) => (
    <Section
      title={title}
      people={friends.filter((f) => f.online === online)}
      boxed={manage}
      row={(f) => (
        <Person
          user={f}
          chat={canChat ? chatOf(f.userId) : undefined}
          idle={canChat ? "Say hi" : `Friends since ${formatDate(f.since)}`}
          // The panel is where you write; the page is about the people, so there a row is the person.
          onOpen={manage ? () => openProfile(f.userId) : canChat ? () => openChat(f.userId) : undefined}
          actions={
            <>
              {online && <PlayButton user={f} />}
              {manage && canChat && (
                <RoundAction icon={MessageCircle} label={`Message ${f.username}`} tooltip="Message" onClick={() => openChat(f.userId)} />
              )}
              {menu(f, true)}
            </>
          }
        />
      )}
    />
  );

  return (
    <div className={cn(manage && "space-y-5")}>
      <div className={cn(!manage && "px-2 pt-1")}>
        <FriendSearch typed={typed} onType={setTyped} />
      </div>

      {isError && !data ? (
        <p className="p-6 text-center text-destructive">Couldn't load your friends. Try again later.</p>
      ) : !data ? (
        <div className="flex justify-center py-12">
          <BlobLoader size="md" />
        </div>
      ) : (
        <>
          <Section
            title="Requests"
            people={matching(data.received)}
            boxed={manage}
            row={(u) => <Request user={u} actions={menu(u, false)} />}
          />
          {group("Online", true)}
          {group("Offline", false)}
          <Section
            title="Not friends any more"
            people={former}
            boxed={manage}
            row={(c) => <Person user={{ ...c, online: false }} chat={c} idle="" onOpen={() => openChat(c.userId)} />}
          />
          {manage && (
            <>
              <Section
                title="Waiting for an answer"
                people={matching(data.sent)}
                boxed
                row={(u) => (
                  <Person
                    user={u}
                    idle={`Asked ${formatDate(u.since)}`}
                    actions={<SecondaryAction icon={X} label="Cancel request" name={u.username} onClick={() => cancel.mutate(u.userId)} />}
                  />
                )}
              />
              <Section
                title="Blocked"
                people={matching(data.blocked)}
                boxed
                row={(u) => (
                  <Person
                    user={u}
                    idle={`Blocked ${formatDate(u.since)}`}
                    actions={<SecondaryAction icon={Undo2} label="Unblock" name={u.username} onClick={() => unblock.mutate(u.userId)} />}
                  />
                )}
              />
            </>
          )}
          <Folding show={data.friends.length === 0 && !wanted}>
            <div className="flex flex-col items-center gap-3 p-10 text-center text-sm text-muted-foreground">
              <Users className="h-8 w-8" aria-hidden="true" />
              <p>No friends yet. Search for a player's name above, or press Add beside someone in a lobby.</p>
            </div>
          </Folding>
          {overview.isError && !overview.data && data.friends.length > 0 && (
            <p className="p-4 text-center text-sm text-muted-foreground animate-in fade-in-0">Messages aren't available right now.</p>
          )}
        </>
      )}
      {confirming && <FriendConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
    </div>
  );
};

/** One titled list; without people it folds away. */
const Section = <T extends { userId: string }>({
  title,
  people,
  boxed,
  row,
}: {
  title: string;
  people: T[];
  boxed: boolean;
  row: (person: T) => ReactNode;
}) => (
  <Folding show={people.length > 0}>
    <section aria-label={title}>
      <h2 className={cn("px-2 pb-1.5 text-xs font-semibold text-muted-foreground", !boxed && "pt-5")}>
        {title} · {people.length}
      </h2>
      <ul className={cn(boxed && "rounded-xl border p-1.5 dark:border-foreground/30")}>
        <AnimatePresence initial={false}>
          {people.map((p) => (
            <motion.li
              key={p.userId}
              layout="position"
              initial={{ opacity: 0, height: 0, overflow: "hidden" }}
              animate={{ opacity: 1, height: "auto", transitionEnd: { overflow: "visible" } }}
              exit={{ opacity: 0, height: 0, overflow: "hidden" }}
              transition={{ duration: 0.2 }}
            >
              {row(p)}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  </Folding>
);

const Request = ({ user, actions }: { user: FriendUser; actions: ReactNode }) => {
  const accept = useAcceptFriend();
  const decline = useRemoveFriend();
  return (
    <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-primary/10 p-2">
      <FriendAvatar user={user} />
      <div className="min-w-[7rem] flex-1">
        <p className="truncate font-semibold">{user.username}</p>
        <p className="truncate text-xs text-muted-foreground">Wants to be friends</p>
      </div>
      <div className="ml-auto flex items-center gap-1">
        <LiftedButton
          size="sm"
          className="flex items-center gap-2"
          aria-label={`Accept ${user.username}`}
          disabled={accept.isPending}
          onClick={() => accept.mutate(user.userId)}
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Accept
        </LiftedButton>
        <Button
          size="icon"
          variant="ghost"
          className="rounded-full"
          aria-label={`Decline ${user.username}`}
          disabled={decline.isPending}
          onClick={() => decline.mutate(user.userId)}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
        {actions}
      </div>
    </div>
  );
};

const shortTime = (iso: string) => {
  const at = new Date(iso);
  const now = new Date();
  return isSameDay(at, now)
    ? at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : isSameDay(at, subDays(now, 1))
      ? "Yesterday"
      : at.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

/** One person: their last message, or `idle` when there is none. Only a row when there is nothing to open. */
const Person = ({
  user,
  chat,
  idle,
  onOpen,
  actions,
}: {
  user: Pick<FriendUser, "userId" | "username" | "profileImageUrl" | "online">;
  chat?: ConversationSummary;
  idle: string;
  onOpen?: () => void;
  actions?: ReactNode;
}) => {
  const unread = chat?.unread ?? 0;
  const isTyping = useTypingFriends((s) => s.ids.includes(user.userId));
  // No text before they have given a birth year: then only that there is something.
  const line = isTyping ? "Typing…" : chat?.last ? `${chat.last.mine ? "You: " : ""}${chat.last.text}` : unread ? "New message" : idle;
  const content = (
    <>
      {/* Its letter would be read out before the name. */}
      <span aria-hidden="true">
        <FriendAvatar user={user} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{user.username}</span>
        <span
          className={cn(
            "block truncate text-xs transition-colors",
            isTyping ? "text-primary" : unread ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {line}
        </span>
      </span>
      {chat && (
        <span className="flex shrink-0 flex-col items-end gap-1 text-[11px] text-muted-foreground">
          {shortTime(chat.lastAt)}
          <span className="h-[18px]">
            {unread > 0 && (
              <span className="flex h-full min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground animate-in zoom-in-50">
                {unread > 99 ? "99+" : unread}
                <span className="sr-only"> new</span>
              </span>
            )}
          </span>
        </span>
      )}
    </>
  );
  const row = "flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left";
  return (
    // The whole row lights up, its actions included; only the person is the button.
    <div className={cn("flex items-center gap-2 rounded-xl pr-2 transition-colors", onOpen && "hover:bg-muted")}>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className={cn(row, "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}
        >
          {content}
        </button>
      ) : (
        <div className={row}>{content}</div>
      )}
      {actions}
    </div>
  );
};

const SecondaryAction = ({
  icon: Icon,
  label,
  name,
  onClick,
}: {
  icon: React.ElementType;
  label: string;
  name: string;
  onClick: () => void;
}) => (
  <LiftedButton
    size="sm"
    outerClassName="shrink-0"
    className="flex items-center gap-2 bg-muted text-foreground"
    liftColor="muted"
    aria-label={`${label}: ${name}`}
    onClick={onClick}
  >
    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
    {label}
  </LiftedButton>
);
