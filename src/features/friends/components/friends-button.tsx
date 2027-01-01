import { Users } from "lucide-react";
import { useMessagesOverview } from "@/features/messages/api/messages";
import { useFriends } from "../api/friends";
import { useFriendsPanel } from "../friends-panel-store";

/** In both headers, for someone signed in: opens the friends panel, and counts what is waiting there. */
export const FriendsButton = () => {
  const openList = useFriendsPanel((s) => s.openList);
  const requests = useFriends().data?.received.length ?? 0;
  const unread = useMessagesOverview().data?.conversations.filter((c) => c.unread).length ?? 0;
  const waiting = requests + unread;

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={`Friends${waiting ? ` (${waiting} waiting)` : ""}`}
      onClick={openList}
      className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent/50 sm:h-9 sm:w-9"
    >
      <Users className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
      {waiting > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground animate-in zoom-in-50 duration-200 motion-reduce:animate-none">
          {waiting > 99 ? "99+" : waiting}
        </span>
      )}
    </button>
  );
};
