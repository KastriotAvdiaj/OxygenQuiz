import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Play } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { useNotifications } from "@/common/Notifications";
import { useMultiplayer } from "@/hooks/useMultiplayer";
import { useUser } from "@/lib/Auth";
import { generateRoomCode } from "@/pages/Quiz/Multiplayer/utils/room-code";
import { cn } from "@/utils/cn";
import { useInviteToLobby, type FriendUser } from "../api/friends";
import { useFriendsPanel } from "../friends-panel-store";

type Friend = Pick<FriendUser, "userId" | "username">;

/** A refusal (gone offline, already in the lobby) is the API client's own toast. */
export const useInviteWithToast = () => {
  const { mutate } = useInviteToLobby();
  const { addNotification } = useNotifications();
  return useCallback(
    ({ userId, username, roomCode }: Friend & { roomCode: string }) =>
      mutate({ userId, roomCode }, { onSuccess: () => addNotification({ type: "success", title: `Invited ${username}` }) }),
    [mutate, addNotification],
  );
};

/**
 * For a friend who is online: asks them into the lobby you are in, or opens one and asks them there.
 * `compact` is only the icon on a phone, where a row has a menu beside it too.
 */
export const PlayButton = ({ user, compact = false }: { user: Friend; compact?: boolean }) => {
  const { currentLobby, createSession } = useMultiplayer();
  const { addNotification } = useNotifications();
  const me = useUser().data;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const invite = useInviteWithToast();
  const [isOpening, setIsOpening] = useState(false);

  const play = async () => {
    const here = currentLobby();
    // On its page too: a lobby that was opened but never gone to is nowhere to invite someone.
    if (here && pathname.startsWith("/multiplayer/")) return invite({ ...user, roomCode: here });

    setIsOpening(true);
    try {
      const roomCode = generateRoomCode();
      await createSession(roomCode, `${me?.username}'s Quiz Lobby`, 4); // the create dialog's own default
      useFriendsPanel.setState({ inviteOnArrival: { userId: user.userId, username: user.username, roomCode } });
      navigate(`/multiplayer/lobby/${roomCode}`);
    } catch (err) {
      addNotification({ type: "error", title: err instanceof Error ? err.message : "Couldn't open a lobby." });
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <LiftedButton
      size="sm"
      outerClassName="shrink-0"
      className="flex items-center gap-1.5 bg-muted text-foreground"
      liftColor="muted"
      aria-label={`Play with ${user.username}`}
      isPending={isOpening}
      onClick={play}
    >
      {!isOpening && <Play className="h-3.5 w-3.5" aria-hidden="true" />}
      <span className={cn(compact && "sr-only sm:not-sr-only")}>Play</span>
    </LiftedButton>
  );
};
