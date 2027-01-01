import { Ban, MoreHorizontal, UserMinus } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Button } from "@/components/ui";
import { ConfirmationDialog } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBlockUser, useRemoveFriend, type FriendUser } from "../api/friends";

export type Confirming = { user: Pick<FriendUser, "userId" | "username">; action: "remove" | "block" };

/** What you can do about a person: the friends list and their conversation both have it. */
export const FriendMenu = ({
  user,
  isFriend = false,
  onPick,
}: {
  user: Pick<FriendUser, "userId" | "username">;
  isFriend?: boolean;
  onPick: (confirming: Confirming) => void;
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button size="icon" variant="ghost" className="rounded-xl" aria-label={`More for ${user.username}`}>
        <MoreHorizontal className="h-4 w-4" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="bg-background">
      {isFriend && (
        <DropdownMenuItem onSelect={() => onPick({ user, action: "remove" })}>
          <UserMinus className="mr-2 h-4 w-4" aria-hidden="true" />
          Remove friend
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => onPick({ user, action: "block" })}>
        <Ban className="mr-2 h-4 w-4" aria-hidden="true" />
        Block
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

/** Render it outside the menu, so a closing menu can't take the dialog with it. */
export const FriendConfirmDialog = ({ user, action, onClose }: Confirming & { onClose: () => void }) => {
  const remove = useRemoveFriend();
  const block = useBlockUser();
  const blocking = action === "block";
  const mutation = blocking ? block : remove;
  const Icon = blocking ? Ban : UserMinus;

  return (
    <ConfirmationDialog
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={blocking ? `Block ${user.username}?` : `Remove ${user.username}?`}
      body={
        blocking
          ? "You stop being friends and they can't send you requests or messages. They aren't told. You can still meet in a lobby."
          : "You stop being friends. They aren't told, and either of you can ask again."
      }
      confirmButton={
        <LiftedButton
          size="sm"
          type="button"
          className="flex items-center gap-2 bg-red-600 text-white"
          liftColor="red-700"
          isPending={mutation.isPending}
          onClick={() => mutation.mutate(user.userId, { onSuccess: onClose })}
        >
          {!mutation.isPending && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
          {blocking ? "Block" : "Remove"}
        </LiftedButton>
      }
    />
  );
};
