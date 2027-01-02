import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Flag, Send } from "lucide-react";
import { isSameDay, subDays } from "date-fns";
import { LiftedButton } from "@/common/LiftedButton";
import { useFriendsPanel } from "@/features/friends/friends-panel-store";
import { TypingDots } from "@/common/TypingLine";
import { BlobLoader, Button } from "@/components/ui";
import { Input, Label } from "@/components/ui/form";
import { SheetTitle } from "@/components/ui/sheet";
import { useFriends } from "@/features/friends/api/friends";
import { FriendAvatar } from "@/features/friends/components/friend-avatar";
import { FriendConfirmDialog, FriendMenu, type Confirming } from "@/features/friends/components/friend-menu";
import { PlayButton } from "@/features/friends/components/play-button";
import {
  MAX_MESSAGE_LENGTH,
  birthYearSchema,
  markConversationRead,
  messageSchema,
  sayTyping,
  useConversation,
  useSendMessage,
  useSetBirthYear,
  type ChatMessage,
} from "@/features/messages/api/messages";
import { useTypingFriends } from "@/features/messages/typing-store";
import { ReportDialog } from "@/features/reports/components/report-dialog";
import { apiErrorMessage } from "@/lib/Api-client";
import formatDate from "@/lib/date-format";
import { messageKeys } from "@/lib/query-keys";
import { TYPING_EVERY_MS } from "@/lib/typing";
import { cn } from "@/utils/cn";

/** Messages with one friend, inside the friends panel (docs/auth/messages.md). Key it by person. */
export const Conversation = ({ userId, onBack }: { userId: string; onBack: () => void }) => {
  const { data, error, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } = useConversation(userId);
  const friend = useFriends({ live: true }).data?.friends.find((f) => f.userId === userId);
  const openProfile = useFriendsPanel((s) => s.openProfile);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const isTyping = useTypingFriends((s) => s.ids.includes(userId));

  const conversation = data?.pages[0];
  const messages = data ? [...data.pages].reverse().flatMap((page) => page.messages) : [];
  useMarkRead(userId, messages.at(-1));

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border pl-2 pr-12">
        <Button size="icon" variant="ghost" aria-label="Back to friends" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        {conversation ? (
          <>
            <FriendAvatar user={{ ...conversation, online: !!friend?.online }} />
            <div className="ml-1 min-w-0 flex-1">
              <SheetTitle className="truncate font-bold leading-tight">
                {friend ? (
                  <button
                    type="button"
                    title="View profile"
                    onClick={() => openProfile(userId)}
                    className="max-w-full truncate rounded-sm align-bottom underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {conversation.username}
                  </button>
                ) : (
                  conversation.username
                )}
              </SheetTitle>
              {friend && (
                <p className={cn("truncate text-xs transition-colors", isTyping ? "text-primary" : "text-muted-foreground")}>
                  {isTyping ? "Typing…" : friend.online ? "Online" : "Offline"}
                </p>
              )}
            </div>
            {friend?.online && <PlayButton user={friend} />}
            <FriendMenu user={conversation} isFriend={!!friend} onPick={setConfirming} />
          </>
        ) : (
          <SheetTitle className="sr-only">Messages</SheetTitle>
        )}
      </header>

      {isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <BlobLoader size="lg" />
        </div>
      ) : !conversation ? (
        <p role="alert" className="m-auto p-6 text-center text-muted-foreground">
          {apiErrorMessage(error)}
        </p>
      ) : conversation.age === "Unknown" ? (
        <BirthYear />
      ) : conversation.age === "TooYoung" ? (
        <p className="m-auto p-6 text-center text-muted-foreground">
          Messages are for people aged 16 and over. You can still add friends and play together.
        </p>
      ) : (
        <>
          <Messages
            messages={messages}
            name={conversation.username}
            onOlder={hasNextPage ? () => fetchNextPage() : undefined}
            loadingOlder={isFetchingNextPage}
            isTyping={isTyping}
          />
          {conversation.closedBecause ? (
            <p className="border-t border-border p-4 text-center text-sm text-muted-foreground">
              {conversation.closedBecause}
            </p>
          ) : (
            <Composer userId={userId} name={conversation.username} />
          )}
        </>
      )}
      {confirming && <FriendConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
    </>
  );
};

/**
 * Tells the server the newest message has been seen, once this tab is really being looked at: an
 * Effect for the page's visibility, which React doesn't know about.
 */
const useMarkRead = (userId: string, newest?: ChatMessage) => {
  const queryClient = useQueryClient();
  const unseen = newest && !newest.mine ? newest.id : undefined;
  useEffect(() => {
    if (!unseen) return;
    let done = false;
    const read = () => {
      if (done || document.visibilityState !== "visible") return;
      done = true;
      markConversationRead(userId, unseen)
        .then(() => queryClient.invalidateQueries({ queryKey: messageKeys.overview() }))
        .catch(() => {
          done = false; // tried again the next time the tab comes to the front
        });
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [queryClient, unseen, userId]);
};

const dayOf = (at: Date) => {
  const now = new Date();
  return isSameDay(at, now) ? "Today" : isSameDay(at, subDays(now, 1)) ? "Yesterday" : formatDate(at.toISOString());
};

/** Said in one breath: the same person, the same day, no more than five minutes apart. */
const together = (one?: ChatMessage, next?: ChatMessage) => {
  if (!one || !next || one.mine !== next.mine) return false;
  const [a, b] = [new Date(one.sentAt), new Date(next.sentAt)];
  return isSameDay(a, b) && b.getTime() - a.getTime() < 5 * 60_000;
};

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

const Messages = ({
  messages,
  name,
  onOlder,
  loadingOlder,
  isTyping,
}: {
  messages: ChatMessage[];
  name: string;
  onOlder?: () => void;
  loadingOlder: boolean;
  isTyping: boolean;
}) => {
  // The id outlives `open`, so the dialog keeps its content while it closes.
  const [reporting, setReporting] = useState<{ id: string; open: boolean }>();

  return (
    // column-reverse measures the scroll from the bottom: it opens on the newest message, stays there
    // as more arrive, and older ones added above don't move what is being read.
    <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto" tabIndex={0} aria-label={`Messages with ${name}`} role="log">
      {/* The bottom of a reversed column, so it lifts the messages instead of covering them. Hidden
          from screen readers, as this is a log: the header says it in words. */}
      <AnimatePresence>
        {isTyping && (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="shrink-0 overflow-hidden px-4"
          >
            <span className="mb-3 flex w-fit rounded-[18px] rounded-bl-[5px] bg-muted px-3.5 py-3.5 text-muted-foreground">
              <TypingDots className="h-1.5 w-1.5" />
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="px-4 pb-3 pt-2">
        {onOlder && (
          <div className="flex justify-center">
            <Button size="sm" variant="ghost" disabled={loadingOlder} onClick={onOlder}>
              {loadingOlder ? "Loading…" : "Show older messages"}
            </Button>
          </div>
        )}
        {messages.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Say hi to {name}. Messages are deleted after 90 days.
          </p>
        )}
        <AnimatePresence initial={false}>
          {messages.map((m, i) => {
            const previous = messages[i - 1];
            const at = new Date(m.sentAt);
            const follows = together(previous, m);
            const isLast = !together(m, messages[i + 1]);
            return (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={cn("group flex flex-col", m.mine ? "items-end" : "items-start", follows ? "pt-0.5" : "pt-3")}
              >
                {(!previous || !isSameDay(new Date(previous.sentAt), at)) && (
                  <p className="self-center pb-3 text-center text-xs text-muted-foreground">{dayOf(at)}</p>
                )}
                <div className="flex max-w-[85%] items-center gap-1">
                  <p
                    className={cn(
                      "min-w-0 rounded-[18px] px-3.5 py-2 text-sm",
                      m.mine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                      // The last of a group points at who said it.
                      isLast && (m.mine ? "rounded-br-[5px]" : "rounded-bl-[5px]"),
                    )}
                  >
                    <span className="sr-only">{m.mine ? "You" : name}:</span>
                    <span className="whitespace-pre-wrap leading-snug [overflow-wrap:anywhere]">{m.text}</span>
                  </p>
                  {!m.mine && (
                    // Shown on hover and focus, and always where nothing can hover.
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 shrink-0 rounded-full text-muted-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                      aria-label={`Report: ${m.text.slice(0, 60)}`}
                      onClick={() => setReporting({ id: m.id, open: true })}
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                {isLast && (
                  <time dateTime={m.sentAt} className="px-1 pt-1 text-[11px] leading-none text-muted-foreground">
                    {timeOf(m.sentAt)}
                  </time>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      {reporting && (
        <ReportDialog
          open={reporting.open}
          onOpenChange={(open) => setReporting({ ...reporting, open })}
          messageId={reporting.id}
        />
      )}
    </div>
  );
};

const Composer = ({ userId, name }: { userId: string; name: string }) => {
  const send = useSendMessage(userId);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const lastTyping = useRef(-Infinity);

  return (
    <form
      ref={form}
      className="border-t border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (send.isPending) return;
        const parsed = messageSchema.safeParse(draft);
        // Nothing written: no error, a chat box isn't a form to fill in. Back to the box to write.
        if (!parsed.success) return form.current?.querySelector("textarea")?.focus();
        send.mutate(parsed.data, {
          // Only what was sent: they may be writing the next one already.
          onSuccess: () => {
            setDraft((now) => (now === draft ? "" : now));
            // The message ended it on their side, so the next one's first key says it again at once.
            lastTyping.current = -Infinity;
          },
          onError: (failure) => setError(apiErrorMessage(failure)),
        });
      }}
    >
      <div className="flex items-end gap-2">
        <textarea
          aria-label={`Message ${name}`}
          placeholder={`Message ${name}`}
          rows={1}
          maxLength={MAX_MESSAGE_LENGTH}
          enterKeyHint="send"
          // Straight to writing, but not where that would push a keyboard over the messages.
          autoFocus={window.matchMedia?.("(hover: hover)").matches}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
            if (!e.target.value.trim() || Date.now() - lastTyping.current < TYPING_EVERY_MS) return;
            lastTyping.current = Date.now();
            sayTyping(userId);
          }}
          onKeyDown={(e) => {
            // Shift+Enter is a new line. Not while a word is being composed (Japanese, Chinese…).
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            form.current?.requestSubmit();
          }}
          aria-invalid={!!error}
          aria-describedby={error ? "message-error" : undefined}
          // Grows with the text where the browser can (field-sizing), scrolls where it can't.
          // text-base on phones: iOS zooms into anything smaller (docs/RESPONSIVE.md).
          className="max-h-32 min-h-[2.5rem] min-w-0 flex-1 resize-none rounded-[1.25rem] border border-input bg-background px-4 py-2 text-base leading-5 [field-sizing:content] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
        />
        {/* 38px and its 2px lift are as tall as the box beside it. */}
        <LiftedButton
          type="submit"
          variant="icon"
          round
          aria-label="Send"
          outerClassName="shrink-0"
          className="h-[38px] w-[38px] p-0"
          isPending={send.isPending}
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </LiftedButton>
      </div>
      <FieldError id="message-error" error={error} />
    </form>
  );
};

/** Asked once, before the first message. It doesn't say which answer opens messages. */
const BirthYear = () => {
  const save = useSetBirthYear();
  const [year, setYear] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="m-auto w-full max-w-sm space-y-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = birthYearSchema.safeParse(year);
        if (!parsed.success) return setError(parsed.error.issues[0].message);
        save.mutate(parsed.data, { onError: (failure) => setError(apiErrorMessage(failure)) });
      }}
    >
      <Label htmlFor="birth-year">What year were you born?</Label>
      <Input
        id="birth-year"
        variant="minimal"
        inputMode="numeric"
        autoComplete="bday-year"
        maxLength={4}
        value={year}
        onChange={(e) => {
          setYear(e.target.value);
          setError(null);
        }}
        aria-invalid={!!error}
        aria-describedby={error ? "birth-year-error" : "birth-year-hint"}
      />
      <FieldError id="birth-year-error" error={error} />
      <p id="birth-year-hint" className="text-sm text-muted-foreground">
        We ask once, before your first message. Nobody else sees it, and you can't change it later.
      </p>
      <LiftedButton type="submit" size="sm" className="flex items-center gap-2" isPending={save.isPending}>
        {!save.isPending && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
        Continue
      </LiftedButton>
    </form>
  );
};

const FieldError = ({ id, error }: { id: string; error: string | null }) => (
  <AnimatePresence initial={false}>
    {error && (
      <motion.p
        id={id}
        role="alert"
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: "auto" }}
        exit={{ opacity: 0, height: 0 }}
        transition={{ duration: 0.18 }}
        className="overflow-hidden pt-1 text-sm text-destructive"
      >
        {error}
      </motion.p>
    )}
  </AnimatePresence>
);
