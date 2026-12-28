import { Button } from "@/components/ui/button";
import { Check, Play } from "lucide-react";
import type { Participant, SelectedQuiz } from "../../hooks/use-lobby-connection";
import { startBlockedReason } from "../../utils/lobby-start";

interface LobbyActionsProps {
  isHost: boolean;
  isReady: boolean;
  canStartQuiz: boolean;
  participants: Participant[];
  hasSelectedQuiz: boolean;
  /** The pick — its format decides the player count (a Board is a Duel, for exactly 2). */
  selectedQuiz: SelectedQuiz | null;
  onToggleReady: () => void;
  onStartQuiz: () => void;
}

/**
 * Both buttons share this so Ready and Start stay the same size next to each other. Sized to
 * their labels rather than stretched full-width — at full width the pill reads as a banner and
 * the corner radius stops registering; at this width `rounded-md` matches the rest of the app.
 */
const ACTION_SIZE =
  "h-8 rounded-md px-3 text-xs font-bold tracking-wide lg:h-9 lg:px-4 lg:text-sm";

/**
 * The lobby's action row. Everyone gets a Ready toggle; the host gets Start Quiz beside it at
 * matching size — starting is the host's goal, but it isn't worth shouting when it's blocked
 * most of the time anyway.
 *
 * Before a quiz is picked the host gets nothing here: the quiz panel's own prompt says what to do
 * and holds the one button for it. A second "pick a quiz" under it said the same thing twice.
 */
export const LobbyActions = ({
  isHost,
  isReady,
  canStartQuiz,
  participants,
  hasSelectedQuiz,
  selectedQuiz,
  onToggleReady,
  onStartQuiz,
}: LobbyActionsProps) => {
  // Outlined in both states — toggling ready shouldn't make the button jump between a solid
  // and a hollow shape. The readied state is carried by the fill tint and the check instead.
  const readyButton = (
    <Button
      type="button"
      onClick={onToggleReady}
      size="none"
      variant="outline"
      className={`${ACTION_SIZE} gap-1.5 border-primary text-primary ${
        isReady
          ? "bg-primary/15 hover:bg-primary/25"
          : "bg-transparent hover:bg-primary/10"
      }`}
    >
      {isReady && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      {isReady ? "Ready" : "Ready up"}
    </Button>
  );

  if (!isHost) {
    return <div className="flex justify-end">{readyButton}</div>;
  }

  if (!hasSelectedQuiz) return null;

  // Why the game can't start yet — shown as text, not as a dead-looking button. The same rule
  // that disables the button (lobby-start.ts), so the two can't disagree; a Board's is exactly 2.
  const blockedReason = canStartQuiz
    ? null
    : (startBlockedReason({ participants, selectedQuiz }) ?? "Waiting to start…");

  return (
    <div className="space-y-3">
      {/* On its own line: the panel is too narrow to sit this beside two buttons without
          wrapping them apart, and the buttons staying side by side matters more. */}
      {blockedReason && (
        <p className="text-center text-[11px] text-muted-foreground">
          {blockedReason}
        </p>
      )}

      <div className="flex flex-nowrap items-center justify-end gap-2">
        {readyButton}
        <Button
          type="button"
          onClick={onStartQuiz}
          disabled={!canStartQuiz}
          size="none"
          className={`${ACTION_SIZE} gap-1.5 text-white`}
        >
          <Play className="h-3.5 w-3.5" />
          Start
        </Button>
      </div>
    </div>
  );
};
