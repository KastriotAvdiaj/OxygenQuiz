import { cn } from "@/utils/cn";
import { AvatarCircle } from "@/pages/Quiz/Multiplayer/components/game/floating-avatar-cluster";
import type { FriendUser } from "../api/friends";

/** An avatar with a green dot while they are online. The dot is decoration: say "Online" in text too. */
export const FriendAvatar = ({ user }: { user: Pick<FriendUser, "username" | "profileImageUrl" | "online"> }) => (
  <div className="relative shrink-0">
    <AvatarCircle
      username={user.username}
      profileImageUrl={user.profileImageUrl}
      className="h-11 w-11"
      textClassName="text-sm"
    />
    <span
      aria-hidden="true"
      className={cn(
        "absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-background transition-transform duration-200 motion-reduce:transition-none",
        user.online ? "scale-100" : "scale-0",
      )}
    />
  </div>
);
