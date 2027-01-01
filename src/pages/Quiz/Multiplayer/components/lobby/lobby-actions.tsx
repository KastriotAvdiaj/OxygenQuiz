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

/** Every face has a border, seen or not, so the two buttons stay the same height side by side. */
const FACE = "flex w-full items-center justify-center gap-2 font-semibold";
/**
 * The Ready toggle's two faces. Waiting for you: the primary, softened — mixed into the page's
 * background rather than made see-through, or the button's edge would show through its face. Ready:
 * the green of the ready ring on the avatars, a shade that white text can be read on.
 */
const READY_UP =
  "border border-primary/60 bg-[color-mix(in_srgb,hsl(var(--primary))_20%,hsl(var(--background)))] text-[color-mix(in_srgb,hsl(var(--primary)),black_30%)] dark:bg-[color-mix(in_srgb,hsl(var(--primary))_38%,hsl(var(--background)))] dark:text-foreground";
const READY_UP_EDGE = "color-mix(in srgb, hsl(var(--primary)) 55%, hsl(var(--background)))";
const READY = "border border-emerald-500/60 bg-emerald-700 text-white";

/**
 * The lobby's action row. Everyone gets a Ready toggle; the host gets Start beside it, the same
 * size.
 *
 * **Full blue is Start's alone**, once everyone is ready. *Ready up* is a soft blue and turns green
 * when you are (asked for 2026-12-29). A blocked Start is muted, with the reason above it —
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
      liftColor={isReady ? "emerald-800" : READY_UP_EDGE}
      outerClassName="w-full"
      className={cn(
        FACE,
        "transition-[transform,background-color,color]",
        isReady ? READY : READY_UP
      )}
    >
      {isReady ? (
        <CheckCheck className="h-4 w-4" aria-hidden="true" />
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
          className={cn(
            FACE,
            canStartQuiz
              ? "border border-transparent"
              : "border border-foreground/20 bg-muted text-muted-foreground"
          )}
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          Start
        </LiftedButton>
      </div>
    </div>
  );
};
