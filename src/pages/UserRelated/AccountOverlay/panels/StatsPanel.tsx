import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { History, Play } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { BlobLoader } from "@/components/ui";
import { SplitBar } from "@/components/ui/split-bar";
import { useUser } from "@/lib/Auth";
import formatDate from "@/lib/date-format";
import { rule } from "@/lib/filtering";
import { SESSION_HISTORY_STATUS, useUserSessions } from "@/pages/Quiz/Sessions/api/get-user-sessions";
import { SCORE_TILE, scoreTone } from "@/pages/UserDashboard/score-tone";
import { useUserQuizStats } from "@/pages/UserRelated/Profile/api/get-user-quiz-stats";
import { sessionScore } from "@/pages/UserRelated/Profile/components/quiz-history-columns";
import type { QuizSessionSummary, UserQuizStats } from "@/types/quiz-session-types";
import { cn } from "@/utils/cn";

const number = (n: number) => Math.round(n).toLocaleString();

const RECENT_COUNT = 10;

/** Finished solo plays, newest first (the endpoint's default order): the history page's first tab. */
const RECENT_QUERY = {
  pageSize: RECENT_COUNT,
  filters: [rule.eq("status", SESSION_HISTORY_STATUS.Completed), rule.eq("mode", 0)],
};

/**
 * The last solo scores as the history rows' tiles, each opening that play's answers on the history
 * page. Boards have no /100, so they are left out and the row may be shorter than ten.
 */
const RecentScores = ({ sessions }: { sessions: QuizSessionSummary[] }) => {
  const scored = sessions.flatMap((session) => {
    const score = sessionScore(session);
    return score === null ? [] : [{ session, score }];
  });
  if (scored.length === 0) return null;

  return (
    <section aria-labelledby="recent-scores">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h3 id="recent-scores" className="text-sm font-semibold">
          Recent solo scores
        </h3>
        <span className="text-xs text-muted-foreground">Newest first, out of 100</span>
      </div>
      <ol className="grid grid-cols-5 gap-2 sm:grid-cols-10">
        {scored.map(({ session, score }) => {
          const played = format(new Date(session.startTime), "MMM d");
          return (
            <li key={session.id}>
              <Link
                to={`/my-dashboard/history?play=${session.id}`}
                title={`${session.quizTitle} · ${played}`}
                aria-label={`${session.quizTitle}, ${score} out of 100, ${played}`}
                className={cn(
                  SCORE_TILE,
                  "w-full transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:hover:translate-y-0",
                  scoreTone(score)
                )}
              >
                {score}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

/** A secondary number: no box, only a line between it and the next. */
const Figure = ({ label, value }: { label: string; value: string }) => (
  <div className="flex min-w-0 flex-col-reverse px-3 first:pl-0 last:pr-0 sm:px-6">
    <dt className="text-xs text-muted-foreground sm:text-sm">{label}</dt>
    <dd className="text-xl font-bold tabular-nums sm:text-2xl">{value}</dd>
  </div>
);

/**
 * One number leads, then how the answers went, the latest scores, and three figures. No cards
 * (2026-12-23): it was four equal tiles over a list that repeated three of them, which gave every
 * number the same weight and said "163 of 554 correct" three times. Each fact is here once.
 */
export const StatsContent = ({ stats, recent }: { stats: UserQuizStats; recent: QuizSessionSummary[] }) => (
  <div className="animate-in space-y-8 fade-in-0 duration-200 motion-reduce:animate-none">
    <div className="flex items-center gap-4">
      <span className="text-5xl font-bold leading-none tabular-nums text-primary sm:text-6xl">
        {number(stats.quizzesPlayed)}
      </span>
      <div className="min-w-0">
        <p className="text-lg font-semibold leading-tight">
          {stats.quizzesPlayed === 1 ? "quiz played" : "quizzes played"}
        </p>
        <p className="text-sm text-muted-foreground">
          {number(stats.distinctQuizzesPlayed)} different
          {stats.lastPlayedAt && ` · last on ${formatDate(stats.lastPlayedAt)}`}
        </p>
      </div>
    </div>

    {stats.totalQuestionsAnswered > 0 && (
      <SplitBar
        headline={`${Math.round(stats.accuracyPercent)}% of answers correct, ${number(stats.averageAnswerTimeSeconds)}s each on average`}
        shares={[
          { label: "correct", count: stats.totalCorrectAnswers, bar: "bg-emerald-500" },
          // Not red: a missed question isn't an error (the history page's rule).
          { label: "missed", count: stats.totalQuestionsAnswered - stats.totalCorrectAnswers, bar: "bg-foreground/15" },
        ]}
      />
    )}

    <RecentScores sessions={recent} />

    {/* Points, not the /100 above: they grow with a quiz's length and speed bonus. Abandoned plays
        are counted apart and kept out of the averages. */}
    <dl className="grid grid-cols-3 divide-x divide-border">
      <Figure label="Best points" value={number(stats.bestScore)} />
      <Figure label="Average points" value={number(stats.averageScore)} />
      <Figure label="Abandoned" value={number(stats.quizzesAbandoned)} />
    </dl>
  </div>
);

/**
 * Play statistics inside the account overlay: numbers to glance at. The list of plays is
 * `/my-dashboard/history`, since a list you page through and click into fights a panel you open
 * over your page and dismiss. Going there drops `?settings=`, which closes the overlay by itself.
 */
export const StatsPanel = () => {
  const navigate = useNavigate();
  const { data: user } = useUser();
  const userId = user?.id ?? "";
  const { data: stats, isLoading } = useUserQuizStats(userId);
  // Waited for with the stats, so the scores don't push the figures down when they arrive.
  const recent = useUserSessions({ userId, query: RECENT_QUERY });
  const empty = stats?.quizzesPlayed === 0;

  if (isLoading || recent.isLoading)
    return (
      <div className="flex justify-center py-12">
        <BlobLoader size="sm" />
      </div>
    );

  return (
    <div className="space-y-8">
      {!stats ? (
        // The query sets `throwOnError: false` precisely so a missing or failing endpoint
        // degrades to a message here instead of taking the overlay down.
        <p className="py-8 text-center text-sm text-muted-foreground">Your stats couldn't be loaded right now.</p>
      ) : empty ? (
        <div className="pt-8 text-center">
          <p className="text-lg font-semibold">No quizzes played yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Your stats will appear here once you've finished a quiz.</p>
        </div>
      ) : (
        <StatsContent stats={stats} recent={recent.data?.items ?? []} />
      )}

      {/* The history button stays in the error and empty states: a board or an unfinished quiz is
          in the history but not in these numbers. */}
      <div className={cn("flex flex-wrap gap-3", (!stats || empty) && "justify-center")}>
        {empty && (
          <LiftedButton size="sm" className="flex items-center gap-2" onClick={() => navigate("/choose-quiz")}>
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Find a quiz
          </LiftedButton>
        )}
        <LiftedButton
          size="sm"
          liftColor="muted"
          className="flex items-center gap-2 bg-muted text-foreground"
          onClick={() => navigate("/my-dashboard/history")}
        >
          <History className="h-3.5 w-3.5" aria-hidden="true" />
          View quiz history
        </LiftedButton>
      </div>
    </div>
  );
};
