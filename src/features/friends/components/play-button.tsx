import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { PlayTriangle } from "@/components/icons/play-triangle";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { useNotifications } from "@/common/Notifications";
import { useMultiplayer } from "@/hooks/useMultiplayer";
import { useUser } from "@/lib/Auth";
import { generateRoomCode } from "@/pages/Quiz/Multiplayer/utils/room-code";
import { useInviteToLobby, type FriendUser } from "../api/friends";
import { useFriendsPanel } from "../friends-panel-store";
import { RoundAction } from "./round-action";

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
 * It says which first, since either reaches someone else. `labelled` is the full button, where there
 * is room for its word.
 */
export const PlayButton = ({ user, labelled = false }: { user: Friend; labelled?: boolean }) => {
  const { currentLobby, createSession } = useMultiplayer();
  const { addNotification } = useNotifications();
  const me = useUser().data;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const invite = useInviteWithToast();
  const [isOpening, setIsOpening] = useState(false);
  // Which lobby, decided on the press. It outlives `open`, so the dialog keeps its words while it closes.
  const [asking, setAsking] = useState<{ open: boolean; here: string | null }>({ open: false, here: null });
  const { here } = asking;
  const close = () => setAsking({ ...asking, open: false });

  const ask = () =>
    // On its page too: a lobby that was opened but never gone to is nowhere to invite someone.
    setAsking({ open: true, here: pathname.startsWith("/multiplayer/") ? currentLobby() : null });

  const play = async () => {
    if (here) {
      close();
      return invite({ ...user, roomCode: here });
    }
    setIsOpening(true);
    try {
      const roomCode = generateRoomCode();
      await createSession(roomCode, `${me?.username}'s Quiz Lobby`, 4); // the create dialog's own default
      useFriendsPanel.setState({ inviteOnArrival: { userId: user.userId, username: user.username, roomCode } });
      close();
      navigate(`/multiplayer/lobby/${roomCode}`);
    } catch (err) {
      addNotification({ type: "error", title: err instanceof Error ? err.message : "Couldn't open a lobby." });
    } finally {
      setIsOpening(false);
    }
  };

  const Icon = here ? UserPlus : PlayTriangle;
  return (
    <>
      {labelled ? (
        <LiftedButton
          type="button"
          size="sm"
          className="flex items-center gap-2 bg-muted text-foreground"
          liftColor="muted"
          aria-label={`Play with ${user.username}`}
          onClick={ask}
        >
          <PlayTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          Play
        </LiftedButton>
      ) : (
        <RoundAction primary icon={PlayTriangle} label={`Play with ${user.username}`} tooltip="Play together" onClick={ask} />
      )}
      <ConfirmationDialog
        isOpen={asking.open}
        onOpenChange={(open) => !open && close()}
        title={here ? `Invite ${user.username}?` : `Play with ${user.username}?`}
        body={
          here
            ? "They get an invite to the lobby you're in."
            : `This opens a new lobby, takes you there and invites ${user.username}. You choose the quiz there.`
        }
        confirmButton={
          <LiftedButton type="button" size="sm" className="flex items-center gap-2" isPending={isOpening} onClick={play}>
            {!isOpening && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
            {here ? "Send invite" : "Open lobby"}
          </LiftedButton>
        }
      />
    </>
  );
};
