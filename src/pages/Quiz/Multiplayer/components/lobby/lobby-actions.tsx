import { LiftedButton } from "@/common/LiftedButton";
import { cn } from "@/utils/cn";
import { Check, CheckCheck, Play } from "lucide-react";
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

const FACE = "flex w-full items-center justify-center gap-2 font-semibold";
const MUTED = "bg-muted text-foreground";

/**
 * The lobby's action row. Everyone gets a Ready toggle; the host gets Start beside it, the same
 * size.
 *
 * **One blue button at a time, and it is the next step** (CLAUDE.md, Styling): *Ready up* until you
 * are ready, then *Start* once everyone is. A blocked Start is muted, with the reason above it —
 * `LiftedButton` keeps its full look when disabled, so a blue one would ask to be pressed.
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
  const readyButton = (
    <LiftedButton
      type="button"
      onClick={onToggleReady}
      liftColor={isReady ? "muted" : undefined}
      outerClassName="w-full"
      className={cn(FACE, isReady && MUTED)}
    >
      {isReady ? (
        <CheckCheck className="h-4 w-4 text-primary" aria-hidden="true" />
      ) : (
        <Check className="h-4 w-4" aria-hidden="true" />
      )}
      {isReady ? "Ready" : "Ready up"}
    </LiftedButton>
  );

  if (!isHost) return readyButton;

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
        <p className="text-center text-sm text-muted-foreground">
          {blockedReason}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        {readyButton}
        <LiftedButton
          type="button"
          onClick={onStartQuiz}
          disabled={!canStartQuiz}
          liftColor={canStartQuiz ? undefined : "muted"}
          outerClassName="w-full"
          className={cn(FACE, !canStartQuiz && "bg-muted text-muted-foreground")}
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          Start
        </LiftedButton>
      </div>
    </div>
  );
};
