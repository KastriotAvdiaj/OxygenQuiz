import { useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Check, Send, UserPlus } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { BlobLoader } from "@/components/ui";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useFriends, useInviteToLobby } from "@/features/friends/api/friends";
import { useFriendsPanel } from "@/features/friends/friends-panel-store";
import { FriendAvatar } from "@/features/friends/components/friend-avatar";
import type { Participant } from "../../hooks/use-lobby-connection";

interface InviteFriendsProps {
  sessionId: string;
  participants: Participant[];
}

/** *Invite friends* in the Room panel: the friends who are online, each one press away (docs/auth/friends.md). */
export const InviteFriends = (props: InviteFriendsProps) => (
  <Dialog>
    <DialogTrigger asChild>
      <LiftedButton
        size="sm"
        outerClassName="w-full"
        className="flex items-center justify-center gap-2 bg-muted text-foreground"
        liftColor="muted"
      >
        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
        Invite friends
      </LiftedButton>
    </DialogTrigger>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Invite friends</DialogTitle>
        <DialogDescription>Friends who are online now.</DialogDescription>
      </DialogHeader>
      {/* Mounted with the dialog: closing it forgets who was asked, so a missed invite can be sent again. */}
      <OnlineFriends {...props} />
    </DialogContent>
  </Dialog>
);

const OnlineFriends = ({ sessionId, participants }: InviteFriendsProps) => {
  const { data, isError } = useFriends({ live: true });
  const invite = useInviteToLobby();
  const [invited, setInvited] = useState<string[]>([]);
  const openFriends = useFriendsPanel((s) => s.openList);

  if (isError && !data) return <p className="py-6 text-center text-destructive">Couldn't load your friends. Try again later.</p>;
  if (!data)
    return (
      <div className="flex justify-center py-6">
        <BlobLoader size="md" />
      </div>
    );

  const here = (userId: string) => participants.some((p) => p.userId === userId);
  const online = data.friends.filter((f) => f.online && !here(f.userId));

  return (
    <MotionConfig reducedMotion="user">
      <ul aria-label="Friends online">
        <AnimatePresence initial={false}>
          {online.map((f) => (
            <motion.li
              key={f.userId}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto", transitionEnd: { overflow: "visible" } }}
              exit={{ opacity: 0, height: 0, overflow: "hidden" }}
              transition={{ duration: 0.2 }}
            >
              <div className="flex items-center gap-3 py-2">
                <FriendAvatar user={f} />
                <p className="min-w-0 flex-1 truncate font-semibold">{f.username}</p>
                {invited.includes(f.userId) ? (
                  <span role="status" className="flex h-9 items-center gap-1.5 text-sm text-muted-foreground animate-in fade-in-0">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Invited
                  </span>
                ) : (
                  <LiftedButton
                    size="sm"
                    className="flex items-center gap-2"
                    aria-label={`Invite ${f.username}`}
                    disabled={invite.isPending}
                    onClick={() =>
                      invite.mutate(
                        { userId: f.userId, roomCode: sessionId },
                        { onSuccess: () => setInvited((ids) => [...ids, f.userId]) },
                      )
                    }
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Invite
                  </LiftedButton>
                )}
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {online.length === 0 && (
        <p className="py-4 text-center text-sm text-muted-foreground animate-in fade-in-0">
          {data.friends.length === 0 ? (
            <>
              No friends yet.{" "}
              {/* The panel, not the Friends page: that would mean leaving the lobby. */}
              <DialogClose asChild>
                <button
                  type="button"
                  onClick={openFriends}
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  Add someone
                </button>
              </DialogClose>
              , or share the room code.
            </>
          ) : data.friends.every((f) => here(f.userId)) ? (
            "All your friends are already here."
          ) : (
            "No friends to invite right now. You can still share the room code."
          )}
        </p>
      )}
    </MotionConfig>
  );
};
