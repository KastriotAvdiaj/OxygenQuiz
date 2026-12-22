import { useState } from "react";
import { Input } from "@/components/ui/form";
import { ArrowRight, LogIn, ServerOff, WifiOff, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  // DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog/dialog";
import { LiftedButton } from "@/common/LiftedButton";
import type { ConnectionStatus } from "@/hooks/use-connection-status";
import { ROOM_CODE_LENGTH, roomCodeFromPaste } from "../utils/room-code";

export interface JoinLobbyDialogViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  username: string;
  /**
   * False for a guest. The game connection is only opened for an account, so to a guest it
   * always reads "server unavailable" — which is not what is wrong, and refreshing never fixes
   * it. A guest gets no connection warning and a live button that leads to the login page.
   */
  signedIn?: boolean;
  roomCode: string;
  onRoomCodeChange: (value: string) => void;
  error: string | null;
  /** True while the room code is being verified against the server, before navigating. */
  isChecking?: boolean;
  connectionStatus: ConnectionStatus;
  onJoin: () => void;
  onCancel: () => void;
}

/**
 * Presentational half of the "join lobby" dialog: room code entry + connection warning + dialog
 * shell. Split out of JoinLobbyDialog (which owns the account/URL/connection-status wiring —
 * including a real network ping via useConnectionStatus) so it can be previewed in Storybook with
 * no backend — same pattern as MultiplayerGame / QuizInterface.
 */
export const JoinLobbyDialogView = ({
  open,
  onOpenChange,
  username,
  signedIn = true,
  roomCode,
  onRoomCodeChange,
  error,
  isChecking = false,
  connectionStatus,
  onJoin,
  onCancel,
}: JoinLobbyDialogViewProps) => {
  const showConnectionWarning = signedIn && connectionStatus.status !== "connected";
  const canJoin = !showConnectionWarning && !isChecking;
  const JoinIcon = signedIn ? ArrowRight : LogIn;
  // Join pressed with no code: say so here rather than leave the button dead (CLAUDE.md, forms).
  const [missing, setMissing] = useState(false);
  const join = () => {
    if (!roomCode.trim()) return setMissing(true);
    onJoin();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setMissing(false); // a reopened dialog starts without the old complaint
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md font-quiz bg-background">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-center tracking-wider">
            Join Quiz Lobby
          </DialogTitle>
          {/* <DialogDescription className="text-center">
            Enter the room code to join
          </DialogDescription> */}
        </DialogHeader>

        <div className="py-4 space-y-4 font-quiz">
          {showConnectionWarning && (
            <div className="flex items-center justify-center gap-2 text-sm text-destructive bg-destructive/10 rounded-lg p-2.5">
              {connectionStatus.status === "no-internet" ? (
                <WifiOff className="h-4 w-4 flex-shrink-0" />
              ) : (
                <ServerOff className="h-4 w-4 flex-shrink-0" />
              )}
              <span>{connectionStatus.message}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-center text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
              Enter the room code to join
            </label>
            <Input
              type="text"
              variant="minimal"
              placeholder="XXXXXX"
              value={roomCode}
              onChange={(e) => {
                onRoomCodeChange(e.target.value.toUpperCase());
                setMissing(false);
              }}
              // A pasted invite link gives up its code; the length limit would cut it to "HTTPS:".
              onPaste={(e) => {
                e.preventDefault();
                onRoomCodeChange(roomCodeFromPaste(e.clipboardData.getData("text")));
                setMissing(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canJoin) join();
              }}
              disabled={isChecking}
              className="h-16 border-2 border-primary/30 text-center text-2xl font-extrabold tracking-[0.3em] uppercase transition-all focus-visible:border-primary"
              maxLength={ROOM_CODE_LENGTH}
            />
          </div>

          {signedIn ? (
            <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              Joining as{" "}
              <span className="font-bold text-foreground">{username || "…"}</span>
            </div>
          ) : (
            <p className="text-center text-xs text-muted-foreground">
              You need an account to join. We&apos;ll ask you to log in or sign up, then bring you
              to this lobby.
            </p>
          )}

          {(error || missing) && (
            <div role="alert" className="bg-destructive/20 text-destructive p-3 rounded-lg text-sm">
              {missing ? "Enter the room code your host shared." : error}
            </div>
          )}
        </div>

        <DialogFooter>
          <LiftedButton
            type="button"
            size="sm"
            onClick={join}
            disabled={!canJoin}
            isPending={isChecking}
            outerClassName="w-full sm:w-auto"
            className="flex w-full items-center justify-center gap-2 text-white sm:w-auto"
          >
            {!isChecking && <JoinIcon className="h-3.5 w-3.5" aria-hidden="true" />}
            {isChecking ? "Checking…" : signedIn ? "Join Lobby" : "Log in to join"}
          </LiftedButton>
          <LiftedButton
            type="button"
            size="sm"
            onClick={() => {
              setMissing(false);
              onCancel();
            }}
            liftColor="muted"
            outerClassName="w-full sm:w-auto"
            className="flex w-full items-center justify-center gap-2 border border-foreground/30 bg-background text-foreground sm:w-auto"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </LiftedButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
