import { useState } from "react";
import { ArrowRight, Plus, RotateCw } from "lucide-react";
import { Link } from "react-router-dom";
import { ROOM_CODE_LENGTH, roomCodeFromPaste } from "../../utils/room-code";
import { LiftedButton } from "@/common/LiftedButton";
import { Input } from "@/components/ui/form";

interface JoinFormProps {
  mode: "create" | "join";
  username: string;
  sessionId: string;
  isConnected: boolean;
  isJoining: boolean;
  joinError: string | null;
  onSessionIdChange: (value: string) => void;
  onJoin: () => void;
}

/**
 * The lobby route's "not in a lobby yet" screen. Two audiences reach it:
 *
 *  1. Someone who opened /multiplayer/join with no code — they type one here.
 *  2. Someone whose auto-join failed, almost always a stale invite link (`?code=`). The join
 *     dialog no longer lands people here for a mistyped code (it verifies first, in place), so a
 *     failure that reaches this screen means the code arrived from outside the app.
 *
 * Case 2 used to render as case 1 with a red line under it — a bare code form and no way out. When
 * there's an error it now leads with the failure and offers a route back to the menu, keeping the
 * input only as a "try a different code" affordance.
 */
export const JoinForm = ({
  mode,
  username,
  sessionId,
  isConnected,
  isJoining,
  joinError,
  onSessionIdChange,
  onJoin,
}: JoinFormProps) => {
  const isJoinMode = mode === "join";
  const hasFailed = isJoinMode && Boolean(joinError);
  const Icon = hasFailed ? RotateCw : isJoinMode ? ArrowRight : Plus;
  // Pressed with no code: say so rather than leave the button dead (CLAUDE.md, forms), as the join
  // dialog does.
  const [missing, setMissing] = useState(false);
  const join = () => {
    if (isJoinMode && !sessionId.trim()) return setMissing(true);
    onJoin();
  };

  return (
    <div className="max-w-md mx-auto space-y-6 sm:space-y-8">
      {hasFailed && (
        <div className="space-y-3 text-center">
          <h1 className="text-xl font-bold sm:text-2xl">
            Couldn't join that lobby
          </h1>
          <p className="text-sm text-muted-foreground">{joinError}</p>
        </div>
      )}

      {isJoinMode && (
        // The room code is the whole point of this screen — biggest, most focused element here.
        <div className="space-y-2 sm:space-y-2.5">
          <label
            htmlFor="sessionId"
            className="block text-center text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground sm:text-sm"
          >
            {hasFailed ? "Try another code" : "Room Code"}
          </label>
          <Input
            variant="minimal"
            id="sessionId"
            placeholder="XXXXXX"
            value={sessionId}
            onChange={(e) => {
              onSessionIdChange(e.target.value.toUpperCase());
              setMissing(false);
            }}
            // A pasted invite link gives up its code; the length limit would cut it to "HTTPS:".
            onPaste={(e) => {
              e.preventDefault();
              onSessionIdChange(roomCodeFromPaste(e.clipboardData.getData("text")));
              setMissing(false);
            }}
            onKeyDown={(e) => e.key === "Enter" && !isJoining && join()}
            disabled={!isConnected}
            maxLength={ROOM_CODE_LENGTH}
            className="h-16 border-2 font-quiz border-primary/30 text-center text-2xl tracking-[0.3em] transition-all focus-visible:border-primary sm:h-20 sm:text-4xl"
          />
        </div>
      )}

      {missing && (
        <p role="alert" className="text-center text-sm text-destructive animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none">
          Enter the room code your host shared.
        </p>
      )}

      <LiftedButton
        type="button"
        onClick={join}
        disabled={!isConnected || !username.trim()}
        isPending={isJoining}
        outerClassName={isJoinMode ? "mx-auto block" : "w-full"}
        className="flex items-center justify-center gap-2 px-8 font-quiz font-bold tracking-wider text-white"
      >
        {!isJoining && <Icon className="h-4 w-4" aria-hidden="true" />}
        {isJoining
          ? "Joining…"
          : hasFailed
            ? "Try again"
            : isJoinMode
              ? "Join Lobby"
              : "Create Lobby"}
      </LiftedButton>

      {/* Only shown on failure: without it this screen is a dead end — no back button, and the URL
          still points at a lobby the player isn't in, so a refresh just re-runs the failed join. */}
      {hasFailed && (
        <p className="text-center text-sm">
          <Link
            to="/multiplayer-menu"
            className="text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
          >
            Back to multiplayer
          </Link>
        </p>
      )}

      {/* The non-failure error case (e.g. an empty code submitted by hand) still needs a line. */}
      {joinError && !hasFailed && (
        <p className="text-center text-xs sm:text-sm text-destructive font-quiz">
          {joinError}
        </p>
      )}
    </div>
  );
};
