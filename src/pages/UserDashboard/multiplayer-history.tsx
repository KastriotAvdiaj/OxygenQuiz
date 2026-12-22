import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { ChevronDown, ChevronRight, Swords, Users } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { BlobLoader } from "@/components/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PaginationControls } from "@/components/ui/pagination-control";
import { pagedResponseToPagination } from "@/lib/pagination-query";
import { cn } from "@/utils/cn";
import {
  useMyLobbies,
  type LobbyHistory,
  type MatchSummary,
  type MatchSummaryPlayer,
} from "@/pages/Quiz/Multiplayer/api/matches";
import { initialsFromName } from "@/pages/Quiz/components/quiz-palette";
import { sessionResultsPath } from "@/pages/Quiz/quiz-play-path";
import { groupByDay } from "./history-days";
import { HISTORY_PAGER, HISTORY_ROW, HistoryDays, HistoryEmpty, HistoryPanel } from "./history-parts";
import { PlayReviewPanel } from "./play-review-panel";
import { usePlayReview, type PlayReview } from "./use-play-review";

/**
 * The Multiplayer tab of `/my-dashboard/history`: one row per lobby, not per match
 * (docs/quiz/user-stats-history.md § "Two tabs").
 *
 * An evening of five rematches used to be five history rows that looked like five unrelated
 * plays. Here it is one row — who with, which quiz, and how each match went as a run of W / L / T —
 * that opens into its matches, each linking to the results page that already reviews it.
 *
 * Everything a row shows is derived from the lobby's own `matches`, so the summary line and the
 * list under it cannot disagree.
 */
export const MultiplayerHistory = ({ userId }: { userId: string }) => {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isPlaceholderData } = useMyLobbies({ page });
  const lobbies = data?.items ?? [];
  const review = usePlayReview();

  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <BlobLoader size="sm" />
      </div>
    );
  }

  if (isError) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Your multiplayer history couldn&apos;t be loaded right now.
      </p>
    );
  }

  if (lobbies.length === 0) {
    return (
      <HistoryEmpty
        icon={Swords}
        title="No multiplayer matches yet"
        text="Matches you finish in a lobby show up here, grouped by lobby."
        action={
          <LiftedButton onClick={() => navigate("/multiplayer-menu")} className="flex items-center gap-2">
            <Users className="h-4 w-4" aria-hidden="true" />
            Play together
          </LiftedButton>
        }
      />
    );
  }

  return (
    <HistoryPanel count={`${data!.totalItems.toLocaleString()} ${data!.totalItems === 1 ? "lobby" : "lobbies"}`}>
      <div className={cn("transition-opacity", isPlaceholderData && "opacity-60")}>
        <HistoryDays
          key={lobbies.map((l) => l.lobbyKey).join()}
          days={groupByDay(lobbies, (l) => l.lastPlayedAt)}
          itemKey={(l) => l.lobbyKey}
        >
          {(lobby) => <LobbyRow lobby={lobby} userId={userId} onOpen={review.openFromClick} />}
        </HistoryDays>
      </div>

      {/* The app's standard pagination; it hides itself when there is only one page. */}
      <PaginationControls
        pagination={data ? pagedResponseToPagination(data) : undefined}
        onPageChange={setPage}
        className={HISTORY_PAGER}
      />

      <PlayReviewPanel review={review} ids={reviewableIds(lobbies, userId)} />
    </HistoryPanel>
  );
};

/** The viewer's own session of every match on the page that has answers — a duel has a board instead. */
const reviewableIds = (lobbies: LobbyHistory[], userId: string) =>
  lobbies.flatMap((lobby) =>
    lobby.matches
      .filter((m) => m.format === "Classic")
      .flatMap((m) => m.players.filter((p) => p.userId === userId).map((p) => p.sessionId)),
  );

type OnOpen = PlayReview["openFromClick"];

type Outcome = "Won" | "Lost" | "Tie";

/** What happened to the viewer in one match. A tie has no winner, so nobody "lost" it. */
const outcomeOf = (match: MatchSummary, userId: string): Outcome => {
  if (!match.players.some((p) => p.isWinner)) return "Tie";
  return match.players.some((p) => p.userId === userId && p.isWinner) ? "Won" : "Lost";
};

const OUTCOME_TONE: Record<Outcome, string> = {
  Won: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  Lost: "bg-destructive/10 text-destructive dark:text-red-400",
  Tie: "bg-muted text-muted-foreground",
};

/** W / L / T, as a league table's form guide. The word is there for screen readers. */
const OutcomeMark = ({ outcome }: { outcome: Outcome }) => (
  <span
    className={cn(
      "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold",
      OUTCOME_TONE[outcome],
    )}
  >
    <span aria-hidden="true">{outcome[0]}</span>
    <span className="sr-only">{outcome}</span>
  </span>
);

const PlayerAvatar = ({ player, className }: { player: MatchSummaryPlayer; className?: string }) => (
  <Avatar className={className}>
    {player.profileImageUrl && <AvatarImage src={player.profileImageUrl} alt="" className="object-cover" />}
    <AvatarFallback className="bg-primary/10 text-xs text-primary">{initialsFromName(player.username)}</AvatarFallback>
  </Avatar>
);

/** Faces shown before the rest become "+2". */
const MAX_FACES = 3;
/** The run shows the latest matches; a longer evening's earlier ones are in the opened row. */
const MAX_FORM = 5;

const LobbyRow = ({ lobby, userId, onOpen }: { lobby: LobbyHistory; userId: string; onOpen: OnOpen }) => {
  const [open, setOpen] = useState(false);
  const { matches } = lobby;

  const outcomes = matches.map((m) => outcomeOf(m, userId));
  const wins = outcomes.filter((o) => o === "Won").length;
  const quizTitles = [...new Set(matches.map((m) => m.quizTitle))];
  // Everyone the viewer played against here, once each, across all of the lobby's matches.
  const others = [
    ...new Map(
      matches.flatMap((m) => m.players).filter((p) => p.userId !== userId).map((p) => [p.userId, p] as const),
    ).values(),
  ];

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
    >
      <CollapsibleTrigger className={cn(HISTORY_ROW, "flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:gap-4")}>
        <span className="flex shrink-0 -space-x-3" aria-hidden="true">
          {others.length === 0 ? (
            <Avatar className="h-9 w-9 sm:h-12 sm:w-12">
              <AvatarFallback />
            </Avatar>
          ) : (
            others
              .slice(0, MAX_FACES)
              .map((p) => <PlayerAvatar key={p.userId} player={p} className="h-9 w-9 sm:h-12 sm:w-12 bg-card ring-2 ring-card" />)
          )}
          {others.length > MAX_FACES && (
            <span className="relative flex h-9 w-9 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground ring-2 ring-card">
              +{others.length - MAX_FACES}
            </span>
          )}
        </span>

        <span className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">
              {others.length > 0 ? `vs ${others.map((p) => p.username).join(", ")}` : "Played alone"}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {quizTitles.length === 1 ? quizTitles[0] : `${quizTitles.length} quizzes`} · {format(new Date(lobby.lastPlayedAt), "HH:mm")}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="flex gap-1">
              {outcomes.slice(-MAX_FORM).map((outcome, i) => (
                <OutcomeMark key={i} outcome={outcome} />
              ))}
            </span>
            <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground sm:w-28 sm:text-right">
              <span className="font-semibold text-foreground">{wins}</span> of {matches.length} won
            </span>
          </span>
        </span>

        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </CollapsibleTrigger>

      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none">
        <ol className="space-y-1 border-t border-foreground/10 bg-muted/30 p-2 dark:border-foreground/20">
          {matches.map((match, index) => (
            <MatchLine key={match.matchId} match={match} number={index + 1} userId={userId} onOpen={onOpen} />
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
};

/** One match: how it went, the quiz, and everyone's score — the comparison a match is about. */
const MatchLine = ({
  match,
  number,
  userId,
  onOpen,
}: {
  match: MatchSummary;
  number: number;
  userId: string;
  onOpen: OnOpen;
}) => {
  const mine = match.players.find((p) => p.userId === userId);
  const body = (
    <>
      <OutcomeMark outcome={outcomeOf(match, userId)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{match.quizTitle}</span>
        <span className="flex flex-wrap gap-x-3 text-xs tabular-nums text-muted-foreground">
          {match.players.map((p) => (
            <span key={p.userId} className={cn(p.userId === userId && "font-semibold text-foreground")}>
              {p.userId === userId ? "You" : p.username} {p.totalScore.toLocaleString()}
            </span>
          ))}
        </span>
      </span>
    </>
  );
  const line = "flex items-center gap-3 rounded-lg px-2 py-2";

  return (
    <li>
      {mine ? (
        // Opens in the panel, with every player's answers. A duel, or a new tab, gets the page.
        <Link
          to={sessionResultsPath({ id: mine.sessionId, format: match.format })}
          data-play={mine.sessionId}
          onClick={(e) => match.format === "Classic" && onOpen(e, mine.sessionId)}
          aria-label={`Review match ${number}, ${match.quizTitle}`}
          className={cn(
            line,
            "group/match transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
          )}
        >
          {body}
          <ChevronRight
            className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover/match:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      ) : (
        <div className={line}>{body}</div>
      )}
    </li>
  );
};
