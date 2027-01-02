import { useState } from "react";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { BlobLoader, Button } from "@/components/ui";
import { SheetTitle } from "@/components/ui/sheet";
import { SplitBar } from "@/components/ui/split-bar";
import { useMessagesOverview } from "@/features/messages/api/messages";
import { apiErrorMessage } from "@/lib/Api-client";
import formatDate from "@/lib/date-format";
import { AvatarCircle } from "@/pages/Quiz/Multiplayer/components/game/floating-avatar-cluster";
import { useFriendProfile, useFriends } from "../api/friends";
import { useFriendsPanel } from "../friends-panel-store";
import { FriendConfirmDialog, FriendMenu, type Confirming } from "./friend-menu";
import { PlayButton } from "./play-button";

/** One friend, in the friends panel (docs/auth/friends.md): who they are and how they play. */
export const FriendProfile = ({ userId }: { userId: string }) => {
  const { data: profile, error } = useFriendProfile(userId);
  const friends = useFriends({ live: true }).data?.friends;
  const friend = friends?.find((f) => f.userId === userId);
  const overview = useMessagesOverview().data;
  const { openChat, closeProfile } = useFriendsPanel();
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  // Removed from here, or by them while it is open: the numbers are for friends only.
  const ended = !!friends && !friend;

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border pl-2 pr-12">
        <Button size="icon" variant="ghost" aria-label="Back" onClick={closeProfile}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <SheetTitle className="flex-1 font-bold">Profile</SheetTitle>
        {friend && <FriendMenu user={friend} isFriend onPick={setConfirming} />}
      </header>

      {ended || (error && !profile) ? (
        <p role="alert" className="m-auto p-6 text-center text-muted-foreground animate-in fade-in-0">
          {ended ? "You're not friends any more." : apiErrorMessage(error)}
        </p>
      ) : !profile || !friend ? (
        <div className="flex flex-1 items-center justify-center">
          <BlobLoader size="lg" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto p-6 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
          <div className="flex flex-col items-center gap-3 text-center">
            <AvatarCircle
              username={profile.username}
              profileImageUrl={profile.profileImageUrl}
              className="h-24 w-24"
              textClassName="text-3xl"
            />
            <div className="w-full min-w-0">
              <h3 className="truncate text-xl font-bold">{profile.username}</h3>
              <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
                {friend.online && <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />}
                {friend.online ? "Online" : "Offline"}
              </p>
            </div>
            <div className="flex gap-3 pt-1">
              {overview && overview.age !== "TooYoung" && (
                <LiftedButton type="button" size="sm" className="flex items-center gap-2" onClick={() => openChat(userId)}>
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Message
                </LiftedButton>
              )}
              {friend.online && <PlayButton user={friend} labelled />}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 border-y border-border py-4 text-center">
            <Fact label="Friends since" value={formatDate(profile.friendsSince)} />
            <Fact label="Joined" value={formatDate(profile.joinedAt)} />
          </dl>

          <section aria-label="Quizzes" className="space-y-3">
            <Count value={profile.quizzesPlayed} one="quiz played" many="quizzes played" />
            {profile.questionsAnswered > 0 && (
              <SplitBar
                headline={`${percent(profile.correctAnswers, profile.questionsAnswered)}% of answers correct`}
                shares={[
                  { label: "correct", count: profile.correctAnswers, bar: "bg-emerald-500" },
                  { label: "missed", count: profile.questionsAnswered - profile.correctAnswers, bar: "bg-foreground/15" },
                ]}
              />
            )}
          </section>

          <section aria-label="Matches" className="space-y-3">
            <Count value={profile.matchesPlayed} one="match played" many="matches played" />
            {profile.matchesPlayed > 0 && (
              <SplitBar
                headline={`${percent(profile.matchesWon, profile.matchesPlayed)}% of matches won`}
                shares={[
                  { label: "won", count: profile.matchesWon, bar: "bg-emerald-500" },
                  { label: "tied", count: profile.matchesTied, bar: "bg-foreground/15" },
                  { label: "lost", count: profile.matchesPlayed - profile.matchesWon - profile.matchesTied, bar: "bg-red-400" },
                ]}
              />
            )}
          </section>
        </div>
      )}
      {confirming && <FriendConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
    </>
  );
};

const percent = (part: number, whole: number) => Math.round((part / whole) * 100);

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="text-sm font-semibold">{value}</dd>
  </div>
);

const Count = ({ value, one, many }: { value: number; one: string; many: string }) => (
  <p className="flex items-center gap-2">
    <span className="text-3xl font-bold leading-none tabular-nums text-primary">{value.toLocaleString()}</span>
    <span className="font-semibold">{value === 1 ? one : many}</span>
  </p>
);
