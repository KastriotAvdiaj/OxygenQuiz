import { MotionConfig } from "framer-motion";
import { Card } from "@/components/ui";
import { FriendsLists } from "@/features/friends/components/friends-lists";

/** `/my-dashboard/friends` (docs/auth/friends.md): the panel's lists, with everything you can change about them. */
export const FriendsPage = () => (
  <MotionConfig reducedMotion="user">
    <div className="container mx-auto max-w-3xl space-y-6 px-4 py-8 md:px-0">
      <h1 className="text-3xl font-bold">Friends</h1>
      <Card className="border bg-card p-3 dark:border-foreground/30 sm:p-5">
        <FriendsLists manage />
      </Card>
    </div>
  </MotionConfig>
);
