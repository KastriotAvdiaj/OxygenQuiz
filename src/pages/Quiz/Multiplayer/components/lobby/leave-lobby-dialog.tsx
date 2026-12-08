import { LogOut } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { ConfirmationDialog } from "@/components/ui/dialog/confirmation-dialog";

interface LeaveLobbyDialogProps {
  isOpen: boolean;
  isHost: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /**
   * True when a match is in progress. Changes the copy only — the blocker and its
   * proceed/reset are the same either way. Worth distinguishing because "you can rejoin later
   * with the room code" is actively misleading mid-match: the round clock keeps running on the
   * server while you're away, so leaving costs points rather than nothing.
   */
  inMatch?: boolean;
  /**
   * The match is an Associations Duel: leaving is a forfeit — the opponent wins, whatever the
   * score (docs/adr/0021-a-duel-is-forfeited-when-the-lobby-drops-the-player.md).
   */
  inDuel?: boolean;
}

/**
 * The shared `ConfirmationDialog` — this one was its model for the look (2026-12-08). Not
 * dismissible: Escape or a stray click outside shouldn't answer a question that can disband a
 * lobby; Stay and Leave are the only ways out.
 */
export const LeaveLobbyDialog = ({
  isOpen,
  isHost,
  onConfirm,
  onCancel,
  inMatch = false,
  inDuel = false,
}: LeaveLobbyDialogProps) => (
  <ConfirmationDialog
    isOpen={isOpen}
    onOpenChange={(open) => {
      if (!open) onCancel();
    }}
    dismissible={false}
    title={inMatch ? "Leave the match?" : "Leave the lobby?"}
    body={
      inDuel
        ? "The duel is still on. Leaving now forfeits it: your opponent wins, whatever the score."
        : inMatch
          ? isHost
            ? "The match is still running. Leaving now forfeits your remaining questions, and as host it will end the match for everyone."
            : "The match is still running. The clock keeps going without you, so any questions left will be scored as unanswered."
          : isHost
            ? "You are the host. Leaving will disband the lobby and disconnect all participants."
            : "You will be removed from the lobby. You can rejoin later with the room code."
    }
    cancelButtonText="Stay"
    confirmButton={
      <LiftedButton
        type="button"
        size="sm"
        className="flex items-center gap-2 bg-red-600 text-white"
        liftColor="red-700"
        onClick={onConfirm}
      >
        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
        {inMatch ? "Leave match" : "Leave lobby"}
      </LiftedButton>
    }
  />
);
