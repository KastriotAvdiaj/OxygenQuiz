import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { MotionConfig, motion } from "framer-motion";
import { Settings } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Conversation } from "@/features/messages/components/conversation";
import { useUser } from "@/lib/Auth";
import { useFriendsPanel } from "../friends-panel-store";
import { FriendProfile } from "./friend-profile";
import { FriendsLists } from "./friends-lists";
import { useInviteWithToast } from "./play-button";

/**
 * Friends, requests and chats over whatever page you are on (docs/auth/friends.md), so answering
 * someone never means leaving a lobby. `/my-dashboard/friends` stays the place to manage the lists.
 */
export const FriendsPanel = () => {
  const { isOpen, chatWith, profileOf, openList, close } = useFriendsPanel();
  const { data: user } = useUser();
  const { pathname } = useLocation();
  // The router moved on (a link here, or the lobby's game starting): the panel must not cover the
  // new page. An Effect because a game starting is nobody's click.
  useEffect(() => close, [pathname, close]);

  // *Play* opened a lobby and the router got there. Not asked before: a page with unsaved work can
  // stop the move, and the friend would be called to a lobby nobody is in.
  const invite = useInviteWithToast();
  useEffect(() => {
    const { inviteOnArrival } = useFriendsPanel.getState();
    if (!inviteOnArrival || pathname !== `/multiplayer/lobby/${inviteOnArrival.roomCode}`) return;
    useFriendsPanel.setState({ inviteOnArrival: null });
    invite(inviteOnArrival);
  }, [pathname, invite]);

  return (
    <Sheet open={isOpen && !!user} onOpenChange={(open) => !open && close()}>
      <SheetContent
        aria-describedby={undefined}
        overlayClassName="bg-black/40"
        // The panel itself: otherwise the Close button opens with a focus ring around it.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        // No border: the dimmed page already ends it. Close lines up with the 3.5rem headers below.
        className="flex w-full flex-col gap-0 border-0 p-0 text-foreground focus:outline-none sm:max-w-md [&>button:first-child]:top-5"
      >
        <MotionConfig reducedMotion="user">
          <motion.div
            // By person too: a toast goes from one chat straight to another, and the draft must not follow.
            key={profileOf ? `profile-${profileOf}` : (chatWith ?? "list")}
            initial={{ opacity: 0, x: chatWith || profileOf ? 24 : -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18 }}
            className="flex min-h-0 flex-1 flex-col"
          >
            {profileOf ? (
              <FriendProfile userId={profileOf} />
            ) : chatWith ? <Conversation userId={chatWith} onBack={openList} /> : <FriendsList />}
          </motion.div>
        </MotionConfig>
      </SheetContent>
    </Sheet>
  );
};

const FriendsList = () => {
  const close = useFriendsPanel((s) => s.close);
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 pl-4 pr-12">
        <SheetTitle className="flex-1 text-lg font-bold">Friends</SheetTitle>
        <Link
          to="/my-dashboard/friends"
          onClick={close}
          aria-label="Manage friends"
          title="Manage friends"
          className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <FriendsLists />
      </div>
    </>
  );
};
