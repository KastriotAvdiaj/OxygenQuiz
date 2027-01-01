import { TypingLine } from "@/common/TypingLine";
import { useEffect, useRef } from "react";
import { Send } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Message, MessageContent } from "@/components/ui/message";
import type { LobbyChatMessage } from "../../hooks/use-lobby-chat";
import type { Participant } from "../../hooks/use-lobby-connection";
import type { SelectedQuiz } from "@/types/quiz-types";
import { getAvatarColor } from "../../utils/avatar-colors";
import { QuizSuggestionCard } from "./quiz-suggestion-card";

export interface LobbyChatViewProps {
  messages: LobbyChatMessage[];
  username: string;
  /** The roster, for the avatars. Someone who has left keeps their name and an initial. */
  participants?: Participant[];
  /** Who is writing now. */
  typing?: string[];
  draft: string;
  sending: boolean;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  /** The lobby's current pick, marked on the suggestion it came from. */
  selectedQuizId?: string;
  /** Host only: play a suggested quiz. */
  onPickQuiz?: (quiz: SelectedQuiz) => void;
}

export const typingText = (names: string[]) =>
  names.length === 0
    ? null
    : names.length === 1
    ? `${names[0]} is typing`
    : names.length === 2
      ? `${names[0]} and ${names[1]} are typing`
      : "Several players are typing";

/**
 * Presentational half of LobbyChat: message list + composer. Split out of the hook-wired
 * component (useLobbyChat owns the SignalR subscription) so it can be previewed in Storybook
 * with no backend — same pattern as MultiplayerGame / QuizInterface.
 *
 * Renders headerless: it lives inside a <LobbyPanel> whose title bar already says "Chat".
 */
export const LobbyChatView = ({
  messages,
  username,
  participants = [],
  typing = [],
  draft,
  sending,
  onDraftChange,
  onSubmit,
  selectedQuizId,
  onPickQuiz,
}: LobbyChatViewProps) => {
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  // Keep the view pinned to the newest message. ScrollArea's actual scrollable element is the
  // Radix viewport it renders internally, not the Root the ref is attached to.
  useEffect(() => {
    const viewport = scrollAreaRef.current?.querySelector<HTMLDivElement>(
      "[data-radix-scroll-area-viewport]",
    );
    viewport?.scrollTo({ top: viewport.scrollHeight });
  }, [messages]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* `flex-1 min-h-0`, not a fixed height: the board gives this a definite height to divide up, a
          viewport-height grid with a `1fr` row. `min-h-0` is load-bearing; without it the flex child's
          default `min-height: auto` floors it at content size and the message list grows its container
          instead of scrolling.
          This used to be a hard-coded `lg:h-[17rem]` because no ancestor resolved to a definite
          height, which is what pushed the desktop board past the fold on a laptop. */}
      <ScrollArea ref={scrollAreaRef} className="min-h-0 flex-1 px-2.5 py-2 lg:px-3">
        <div className="space-y-1.5 pr-3">
          {messages.length === 0 ? (
            <p className="py-8 text-center font-quiz text-sm text-muted-foreground/70 lg:text-base">
              Say hi while you wait…
            </p>
          ) : (
            messages.map((m, i) => {
              // System notices are the room talking about itself, not a participant — they
              // stay a centred line rather than a bubble with an author.
              if (m.isSystem)
                return (
                  <p
                    key={i}
                    className="text-center text-[11px] italic text-muted-foreground/70"
                  >
                    {m.text}
                  </p>
                );

              // `from` is what drives the whole layout: shadcn's Message marks the row
              // `is-user` / `is-assistant` and MessageContent aligns and skins itself off
              // that. "user" means *this* account, so your own messages sit right.
              const isOwn = m.username === username;
              // Several in a row from one player are one block: who it is, once, on the first.
              const previous = messages[i - 1];
              const startsRun =
                !previous || previous.isSystem || previous.username !== m.username;
              const message = (
                <Message from={isOwn ? "user" : "assistant"}>
                  {/* Both sides get a bubble; the theme's `secondary` and `muted` are the
                      same value in dark mode, so "mine" is a primary tint rather than
                      upstream's secondary — alignment alone is a weak cue in a 2-column
                      panel this narrow. */}
                  <MessageContent className="gap-0.5 rounded-lg group-[.is-assistant]:bg-muted group-[.is-assistant]:px-3 group-[.is-assistant]:py-2 group-[.is-user]:bg-primary/15 group-[.is-user]:px-3 group-[.is-user]:py-2">
                    {!isOwn && startsRun && (
                      <span className="text-xs font-semibold text-primary">
                        {m.username}
                      </span>
                    )}
                    {m.suggestedQuiz ? (
                      <QuizSuggestionCard
                        quiz={m.suggestedQuiz}
                        picked={m.suggestedQuiz.id === selectedQuizId}
                        onPick={onPickQuiz}
                      />
                    ) : (
                      <span className="leading-snug [overflow-wrap:anywhere]">
                        {m.text}
                      </span>
                    )}
                  </MessageContent>
                </Message>
              );
              if (isOwn) return <div key={i}>{message}</div>;
              return (
                <div key={i} className="flex items-start gap-2">
                  {startsRun ? (
                    // Decorative: the name is written in the bubble.
                    <Avatar className="mt-1 h-7 w-7 shrink-0" aria-hidden="true">
                      <AvatarImage
                        src={
                          participants.find((p) => p.username === m.username)
                            ?.profileImageUrl ?? undefined
                        }
                        alt=""
                      />
                      <AvatarFallback
                        className={`${getAvatarColor(m.username)} text-xs font-bold text-white`}
                      >
                        {m.username.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                  ) : (
                    <span className="w-7 shrink-0" />
                  )}
                  {message}
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>

      <TypingLine text={typingText(typing.filter((name) => name !== username))} />

      {/* Composer as a flush bottom rail rather than a boxed field — the panel border is the
          only frame this needs, and it keeps the message list the visual focus. */}
      <div className="flex items-center gap-1 border-t border-border bg-background/60 px-2 py-1.5">
        <input
          value={draft}
          maxLength={500}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder="Press enter to send a message"
          // `enterKeyHint` relabels the phone keyboard's return key as "Send". It is only a
          // *label* — Enter already sends via onKeyDown above, with or without it. Without the
          // hint the key reads "return", which reads as "new line" in a single-line field and
          // leaves no obvious way to send other than aiming for the icon.
          enterKeyHint="send"
          // 16px on phones, denser on the desktop panel. Below 16px iOS Safari zooms the whole
          // page when the field takes focus and never zooms back out — which is what pushed the
          // send button off the right edge of the screen.
          // See docs/RESPONSIVE.md.
          className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-base text-foreground outline-none placeholder:text-muted-foreground/70 lg:text-sm"
        />
        <Button
          size="icon"
          variant="ghost"
          // 36px on touch, 32px on the desktop panel where the pointer is precise.
          className="h-9 w-9 shrink-0 rounded-md text-muted-foreground hover:text-primary lg:h-8 lg:w-8"
          onClick={onSubmit}
          disabled={sending || !draft.trim()}
          aria-label="Send message"
        >
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
};
