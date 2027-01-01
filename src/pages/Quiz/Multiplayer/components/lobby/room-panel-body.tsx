import { Check, Copy, ListChecks, LogOut, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Participant } from "../../hooks/use-lobby-connection";
import { InviteFriends } from "./invite-friends";

interface RoomPanelBodyProps {
  sessionId: string;
  participants: Participant[];
  maxPlayers: number;
  copied: boolean;
  onCopyInvite: () => void;
  onLeave: () => void;
  /** Matches already played in this lobby that the viewer can review. 0 hides the button. */
  reviewableMatchCount?: number;
  onOpenReview?: () => void;
}

/**
 * Body of the "Room" panel — the invite hub. The room code is the single most-shared thing on
 * this screen, so the whole block is one big copy target rather than a code plus a separate
 * copy button.
 */
export const RoomPanelBody = ({
  sessionId,
  participants,
  maxPlayers,
  copied,
  onCopyInvite,
  onLeave,
  reviewableMatchCount = 0,
  onOpenReview,
}: RoomPanelBodyProps) => (
  <div className="flex h-full flex-col gap-4 lg:gap-2.5">
    <button
      type="button"
      onClick={onCopyInvite}
      title="Copy invite link"
      className="group flex w-full flex-col items-center gap-0.5 rounded-lg px-3 py-2.5 transition-colors hover:bg-primary/15 lg:py-3"
    >
      {/* <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary/70">
        Room code
      </span> */}
      <span className="flex items-center gap-2">
        <span className="font-mono text-2xl font-extrabold tracking-[0.2em] text-primary">
          {sessionId}
        </span>
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-primary transition-transform group-active:scale-90">
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </span>
      </span>
      <span className="text-xs text-muted-foreground lg:text-[11px]">
        {copied ? "Invite link copied" : "Click to copy invite link"}
      </span>
    </button>

    <InviteFriends sessionId={sessionId} participants={participants} />

    {/* Only once there is something to review: before the first match it would be a button that
        opens an empty dialog. */}
    {onOpenReview && reviewableMatchCount > 0 && (
      <Button
        type="button"
        variant="outline"
        size="none"
        onClick={onOpenReview}
        className="h-10 w-full gap-1.5 rounded-md border-border text-sm"
      >
        <ListChecks className="h-3.5 w-3.5" />
        Match review
        <span className="tabular-nums text-muted-foreground">({reviewableMatchCount})</span>
      </Button>
    )}

    {/* One row: neither the count nor the Leave button needs the full width, and pairing them
        keeps the panel from turning into a stack of full-bleed bars. */}
    <div className="mt-auto flex items-center gap-3 lg:gap-2">
      {/* bg-muted in light mode — the panel body is --background there, so a translucent
          background tint would be invisible against it. */}
      <div className="flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-muted px-3 text-sm dark:bg-background/60">
        <Users className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="font-semibold tabular-nums text-foreground">
          {participants.length}
        </span>
        {maxPlayers > 0 && (
          <span className="text-muted-foreground">/ {maxPlayers}</span>
        )}
      </div>

      <Button
        type="button"
        variant="outline"
        size="none"
        onClick={onLeave}
        className="h-10 flex-1 gap-1.5 rounded-md border-border text-sm text-muted-foreground hover:border-destructive hover:bg-destructive hover:text-white"
      >
        <LogOut className="h-3.5 w-3.5" />
        Leave lobby
      </Button>
    </div>
  </div>
);
