import { Check, UserPlus } from "lucide-react";
import { useNotifications } from "@/common/Notifications";
import { cn } from "@/utils/cn";
import { relationTo, useAcceptFriend, useFriends, useSendFriendRequest } from "../api/friends";

interface AddFriendChipProps {
  /** Missing for a player whose account isn't known (Storybook) — then there is nothing to add. */
  userId?: string;
  username: string;
  className?: string;
}

/**
 * Add someone you are playing with, from beside their name: *Add* → *Asked*, or *Accept* when they
 * asked first. Nothing for a friend, or someone you've blocked. A small flat control on purpose —
 * the lobby and the results have their own lifted action.
 */
export const AddFriendChip = ({ userId, ...props }: AddFriendChipProps) =>
  userId ? <Chip userId={userId} {...props} /> : null;

const Chip = ({ userId, username, className }: AddFriendChipProps & { userId: string }) => {
  const { data } = useFriends();
  const send = useSendFriendRequest();
  const accept = useAcceptFriend();
  const { addNotification } = useNotifications();

  if (!data) return null;
  const relation = relationTo(data, userId);
  if (relation === "friends" || relation === "blocked") return null;

  const base = "inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-semibold animate-in fade-in-0";
  if (relation === "sent")
    return (
      <span className={cn(base, "text-muted-foreground", className)}>
        <Check className="h-3 w-3" aria-hidden="true" />
        Asked
      </span>
    );

  const received = relation === "received";
  return (
    <button
      type="button"
      disabled={send.isPending || accept.isPending}
      aria-label={received ? `Accept ${username}'s friend request` : `Add ${username} as a friend`}
      onClick={() =>
        received
          ? accept.mutate(userId, {
              onSuccess: () => addNotification({ type: "success", title: `You and ${username} are friends now` }),
            })
          : send.mutate({ userId })
      }
      className={cn(
        base,
        // The invisible edge makes it 36px to tap without making it 36px tall.
        "relative border transition-colors after:absolute after:-inset-1.5 disabled:opacity-60",
        received
          ? "border-transparent bg-primary text-white hover:bg-primary/90"
          : "border-foreground/20 text-muted-foreground hover:border-primary/60 hover:text-primary",
        className,
      )}
    >
      {received ? <Check className="h-3 w-3" aria-hidden="true" /> : <UserPlus className="h-3 w-3" aria-hidden="true" />}
      {received ? "Accept" : "Add"}
    </button>
  );
};
