import { useRef, type ReactNode } from "react";
import { format, isToday } from "date-fns";
import { SendHorizontal, Smile, ThumbsUp } from "lucide-react";
import { TypingLine } from "@/common/TypingLine";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/cn";
import type { LobbyChatMessage } from "../../hooks/use-lobby-chat";
import type { Participant } from "../../hooks/use-lobby-connection";
import { getAvatarColor } from "../../utils/avatar-colors";
import { typingText, type LobbyChatViewProps } from "./lobby-chat-view";
import { QuizSuggestionCard } from "./quiz-suggestion-card";

const MAX_LENGTH = 500; // The hub truncates at the same length.
/** A quiet stretch this long gets the time written above the next message. */
const TIME_GAP_MS = 15 * 60_000;

const EMOJI = [..."😀😂🤣😅😊😍😎🤔😴😭😡🤯🥳😈👀👋👍👎👏🙏💪🔥🎉🏆💯⭐💙💀🤡🧠🍀⏰"];
/** One to three emoji and nothing else: shown large, without a bubble. */
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?\s?){1,3}$/u;

/** The time above a message, when it is the first or follows a quiet stretch. */
export const timeLabel = (message: LobbyChatMessage, previous?: LobbyChatMessage) => {
  const sent = new Date(message.sentUtc);
  if (Number.isNaN(sent.getTime())) return null;
  if (previous && sent.getTime() - new Date(previous.sentUtc).getTime() < TIME_GAP_MS) return null;
  return format(sent, isToday(sent) ? "HH:mm" : "dd/MM/yyyy, HH:mm");
};

/** Decorative: the name is always written beside it. */
export const PlayerAvatar = ({
  username,
  participants,
  className,
}: {
  username: string;
  participants: Participant[];
  className?: string;
}) => (
  <Avatar className={cn("h-8 w-8 shrink-0", className)} aria-hidden="true">
    <AvatarImage
      src={participants.find((p) => p.username === username)?.profileImageUrl ?? undefined}
      alt=""
    />
    <AvatarFallback className={cn(getAvatarColor(username), "text-xs font-bold text-white")}>
      {username.charAt(0).toUpperCase()}
    </AvatarFallback>
  </Avatar>
);

/**
 * The lobby chat as a Messenger conversation, for the window it opens in under `lg`
 * (docs/quiz/multiplayer.md §4.5). Same props as <LobbyChatView>, the desktop panel's look;
 * <LobbyChat> owns the draft and the sending for both.
 *
 * Messenger's calls, voice clips, photos, stickers and GIFs are left out rather than drawn dead:
 * lobby chat carries text only.
 */
export const LobbyChatMessenger = ({
  messages,
  username,
  participants = [],
  typing = [],
  draft,
  sending,
  onDraftChange,
  onSubmit,
  onLike,
  selectedQuizId,
  onPickQuiz,
}: LobbyChatViewProps & { onLike: () => void }) => {
  const input = useRef<HTMLInputElement>(null);
  const hasText = draft.trim() !== "";

  const insertEmoji = (emoji: string) => {
    const at = input.current?.selectionStart ?? draft.length;
    const end = input.current?.selectionEnd ?? at;
    const next = draft.slice(0, at) + emoji + draft.slice(end);
    if (next.length <= MAX_LENGTH) onDraftChange(next);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* column-reverse measures the scroll from the bottom, so it opens on the newest message and
          stays there as more arrive (the same trick as messages between friends). */}
      <div
        role="log"
        aria-label="Lobby chat messages"
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain"
      >
        <div className="px-3 pb-1 pt-4">
          {messages.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">Say hi while you wait…</p>
          )}
          {messages.map((m, i) => {
            const previous = messages[i - 1];
            const next = messages[i + 1];
            const time = timeLabel(m, previous);
            const startsRun = !!time || !previous || previous.isSystem || previous.username !== m.username;
            const endsRun = !next || next.isSystem || next.username !== m.username || !!timeLabel(next, m);
            return (
              <div key={i} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-200 motion-reduce:animate-none">
                {time && <p className="py-3 text-center text-xs text-muted-foreground">{time}</p>}
                {m.isSystem ? (
                  <p className="py-1.5 text-center text-xs text-muted-foreground">{m.text}</p>
                ) : (
                  <Line
                    message={m}
                    isOwn={m.username === username}
                    startsRun={startsRun}
                    endsRun={endsRun}
                    avatar={<PlayerAvatar username={m.username} participants={participants} />}
                  >
                    {m.suggestedQuiz && (
                      <QuizSuggestionCard
                        quiz={m.suggestedQuiz}
                        picked={m.suggestedQuiz.id === selectedQuizId}
                        onPick={onPickQuiz}
                      />
                    )}
                  </Line>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <TypingLine text={typingText(typing.filter((name) => name !== username))} />

      <form
        className="flex items-center gap-1.5 px-3 pb-3 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          // Nothing written: no error, just back to the box.
          if (hasText) onSubmit();
          input.current?.focus();
        }}
      >
        <div className="flex min-w-0 flex-1 items-center rounded-full bg-muted pl-4 pr-1 focus-within:ring-2 focus-within:ring-primary/50 dark:bg-foreground/[0.14]">
          <input
            ref={input}
            value={draft}
            maxLength={MAX_LENGTH}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder="Message"
            aria-label="Message"
            autoComplete="off"
            enterKeyHint="send"
            className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
          />
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" aria-label="Add an emoji" className={ICON_BUTTON}>
                <Smile className="h-6 w-6" aria-hidden="true" />
              </button>
            </PopoverTrigger>
            <PopoverContent side="top" align="end" aria-label="Emoji" className="grid w-auto grid-cols-8 gap-0.5 p-2">
              {EMOJI.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`Add ${emoji}`}
                  onClick={() => insertEmoji(emoji)}
                  className="flex h-9 w-9 items-center justify-center rounded-md text-xl transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {emoji}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
        {/* One button, as in Messenger: a thumbs-up until there is something to send. Keyed, so the
            icon that takes over fades in. */}
        <button
          type={hasText ? "submit" : "button"}
          onClick={hasText ? undefined : onLike}
          disabled={sending}
          aria-label={hasText ? "Send message" : "Send a thumbs up"}
          className={cn(ICON_BUTTON, "h-11 w-11")}
        >
          <span key={String(hasText)} className="animate-in fade-in-0 zoom-in-75 duration-150 motion-reduce:animate-none">
            {hasText ? (
              <SendHorizontal className="h-6 w-6" fill="currentColor" aria-hidden="true" />
            ) : (
              <ThumbsUp className="h-6 w-6" fill="currentColor" aria-hidden="true" />
            )}
          </span>
        </button>
      </form>
    </div>
  );
};

const ICON_BUTTON =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-primary transition-[background-color,transform] hover:bg-foreground/10 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

/** One message. A run from one player has the name above it and the avatar beside its last bubble. */
const Line = ({
  message,
  isOwn,
  startsRun,
  endsRun,
  avatar,
  children,
}: {
  message: LobbyChatMessage;
  isOwn: boolean;
  startsRun: boolean;
  endsRun: boolean;
  avatar: ReactNode;
  /** Shown in place of the text. */
  children?: ReactNode;
}) => (
  <div className={cn("flex items-end gap-2", isOwn && "justify-end", startsRun ? "pt-2.5" : "pt-0.5")}>
    {!isOwn && (endsRun ? avatar : <span className="w-8 shrink-0" />)}
    <div className={cn("flex min-w-0 max-w-[78%] flex-col", isOwn ? "items-end" : "items-start")}>
      {!isOwn && startsRun && (
        <span className="max-w-full truncate pb-0.5 pl-3 text-xs text-muted-foreground">{message.username}</span>
      )}
      {children ??
        (EMOJI_ONLY.test(message.text) ? (
          <span className="text-4xl leading-tight">{message.text}</span>
        ) : (
          <span
            className={cn(
              "max-w-full rounded-[1.25rem] px-3.5 py-2 text-[0.9375rem] leading-snug [overflow-wrap:anywhere]",
              isOwn ? "bg-primary text-white" : "bg-muted text-foreground dark:bg-foreground/[0.14]",
              // Inside a run, the corners on the sender's side tuck in.
              isOwn && !startsRun && "rounded-tr-md",
              isOwn && !endsRun && "rounded-br-md",
              !isOwn && !startsRun && "rounded-tl-md",
              !isOwn && !endsRun && "rounded-bl-md",
            )}
          >
            {message.text}
          </span>
        ))}
    </div>
  </div>
);
