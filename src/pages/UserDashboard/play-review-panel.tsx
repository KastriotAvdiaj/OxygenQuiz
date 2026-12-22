import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronDown, ChevronUp, Maximize2 } from "lucide-react";
import { BlobLoader, Button } from "@/components/ui";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/utils/cn";
import { AnswerStatus, type QuizSession } from "@/types/quiz-session-types";
import { PlayAgainButton } from "@/pages/Quiz/components/play-again-button";
import { sessionResultsPath } from "@/pages/Quiz/quiz-play-path";
import { sessionResultsQueryOptions, useMatchPlayers } from "@/pages/Quiz/Sessions/api/get-quiz-session";
import { matchOutcome } from "@/pages/Quiz/Sessions/components/quiz-results/match-outcome";
import { MatchPlayerTabs } from "@/pages/Quiz/Sessions/components/quiz-results/match-player-tabs";
import { QuestionReview } from "@/pages/Quiz/Sessions/components/quiz-results/question-review";
import { SCORE_TILE, scoreTone } from "./score-tone";
import type { PlayReview } from "./use-play-review";

/** The same cache entry as the results page; a failure is a line in the panel, not the page's error screen. */
const usePlay = (sessionId: string) =>
  useQuery({ ...sessionResultsQueryOptions(sessionId), enabled: !!sessionId, throwOnError: false });

/**
 * A past play, reviewed beside the list it came from (docs/quiz/user-stats-history.md, "Opening a
 * play"). The results page is the finish line — fanfare, a score that counts up, *New Quiz* — which
 * is wrong for looking something up a week later. This is the answers, and the next play one press
 * away.
 *
 * `ids` is the list the panel steps through, in the order the page shows it.
 */
export const PlayReviewPanel = ({ review, ids }: { review: PlayReview; ids: string[] }) => {
  const { playId, step, close } = review;
  // Kept while the panel slides out, so it doesn't leave empty.
  const [lastId, setLastId] = useState(playId);
  if (playId && playId !== lastId) setLastId(playId);
  const shownId = playId ?? lastId ?? "";

  const index = ids.indexOf(shownId);
  const previous = index > 0 ? ids[index - 1] : undefined;
  const next = index >= 0 ? ids[index + 1] : undefined;

  return (
    <Sheet open={playId !== null} onOpenChange={(open) => !open && close()}>
      <SheetContent
        side="right"
        // The list is why this is a panel and not a page, so it stays visible.
        overlayClassName="bg-black/40"
        className="flex w-full flex-col gap-0 p-0 sm:w-[90vw] sm:max-w-2xl"
        // Radix returns focus to a trigger, and this panel has none: give it back to the row.
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          document.querySelector<HTMLElement>(`[data-play="${CSS.escape(shownId)}"]`)?.focus();
        }}
      >
        {shownId && (
          <Play
            key={shownId}
            sessionId={shownId}
            stepper={
              index >= 0 &&
              ids.length > 1 && (
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    aria-label="Previous play"
                    disabled={!previous}
                    onClick={() => previous && step(previous)}
                  >
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    aria-label="Next play"
                    disabled={!next}
                    onClick={() => next && step(next)}
                  >
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              )
            }
          />
        )}
      </SheetContent>
    </Sheet>
  );
};

const scoreOf = (session: QuizSession) => {
  const correct = session.userAnswers.filter((a) => a.status === AnswerStatus.Correct).length;
  const total = session.totalQuestions || session.userAnswers.length;
  return { correct, total, score: total > 0 ? Math.round((correct / total) * 100) : 0 };
};

const Play = ({ sessionId, stepper }: { sessionId: string; stepper: React.ReactNode }) => {
  const { data: session, isError } = usePlay(sessionId);
  const { data: players = [], isLoading: loadingPlayers } = useMatchPlayers({ sessionId });

  // Whose answers: yours, until you pick someone else from the match.
  const [reviewedId, setReviewedId] = useState(sessionId);
  const { data: reviewed, isError: reviewedFailed } = usePlay(reviewedId);

  if (!session)
    return (
      <>
        <SheetTitle className="sr-only">Your answers</SheetTitle>
        <SheetDescription className="sr-only">A past play</SheetDescription>
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
          {isError ? "This play couldn't be loaded right now." : <BlobLoader size="sm" />}
        </div>
      </>
    );

  const { correct, total, score } = scoreOf(session);
  const abandoned = session.abandonmentReason != null;
  const outcome = matchOutcome(players, sessionId);

  return (
    <div className="flex min-h-0 flex-1 animate-in flex-col fade-in-0 duration-200 motion-reduce:animate-none">
      <header className="flex items-center gap-3 border-b p-4 pr-14 dark:border-foreground/20 sm:px-6">
        <span className={cn(SCORE_TILE, abandoned ? "bg-muted text-muted-foreground" : scoreTone(score))}>
          {score}
          <span className="sr-only">/100</span>
        </span>
        <div className="min-w-0 flex-1">
          <SheetTitle className="truncate">{session.quizTitle}</SheetTitle>
          <SheetDescription className="text-xs tabular-nums sm:text-sm">
            {outcome && <span className="font-semibold text-foreground">{outcome.headline} · </span>}
            {correct}/{total} correct · {session.totalScore.toLocaleString()} pts ·{" "}
            {format(new Date(session.startTime), "MMM d, HH:mm")}
            {abandoned && " · Abandoned"}
          </SheetDescription>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <MatchPlayerTabs players={players} value={reviewedId} onValueChange={setReviewedId} ownSessionId={sessionId} />
        {reviewedFailed ? (
          <p className="text-sm text-muted-foreground">Couldn&apos;t load that player&apos;s answers.</p>
        ) : !reviewed ? (
          <div className="flex justify-center py-8">
            <BlobLoader size="sm" />
          </div>
        ) : reviewed.userAnswers.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No questions were answered in this play.</p>
        ) : (
          <QuestionReview key={reviewedId} session={reviewed} defaultView="list" isOwn={reviewedId === sessionId} />
        )}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t p-4 dark:border-foreground/20 sm:px-6">
        <PlayAgainButton size="sm" session={session} playerCount={loadingPlayers ? undefined : players.length} />
        {stepper}
        <Link
          to={sessionResultsPath({ id: sessionId, format: session.format })}
          className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          Full page
        </Link>
      </footer>
    </div>
  );
};
