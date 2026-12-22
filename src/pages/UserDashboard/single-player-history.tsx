import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { ChevronRight, LayoutGrid, Play, Sparkles } from "lucide-react";
import { cn } from "@/utils/cn";
import type { QuizSessionSummary } from "@/types/quiz-session-types";
import { categoryIcon } from "@/pages/Quiz/components/category-icon";
import { parseQuizPalette } from "@/pages/Quiz/components/quiz-palette";
import { quizPlayPath, sessionResultsPath } from "@/pages/Quiz/quiz-play-path";
import { formatSessionDuration, sessionScore } from "@/pages/UserRelated/Profile/components/quiz-history-columns";
import { groupByDay } from "./history-days";
import { HISTORY_ROW, HistoryDays } from "./history-parts";
import { PlayReviewPanel } from "./play-review-panel";
import { SCORE_TILE, scoreTone } from "./score-tone";
import { usePlayReview, type PlayReview } from "./use-play-review";

/**
 * The Single player tab's rows (docs/quiz/user-stats-history.md, "The dashboard's rows"): the score
 * first, on a tile coloured by how it went, then its category's icon and which quiz, then the numbers in columns.
 */
export const SinglePlayerSessions = ({
  sessions,
  byDay,
}: {
  sessions: QuizSessionSummary[];
  /** Day headings — only when the list is in date order; otherwise each row carries its date. */
  byDay: boolean;
}) => {
  const review = usePlayReview();
  return (
    <>
      <HistoryDays
        key={sessions.map((s) => s.id).join()}
        days={byDay ? groupByDay(sessions, (s) => s.startTime) : [{ key: "all", label: "", items: sessions }]}
        itemKey={(s) => s.id}
      >
        {(session) => <SessionRow session={session} showDate={!byDay} onOpen={review.openFromClick} />}
      </HistoryDays>
      <PlayReviewPanel review={review} ids={sessions.filter(isReviewable).map((s) => s.id)} />
    </>
  );
};

const isUnfinished = (session: QuizSessionSummary) => !session.isCompleted && session.abandonmentReason == null;

/** Opens in the panel. A board needs its page's width, and a play still going has nothing to review yet. */
const isReviewable = (session: QuizSessionSummary) => session.format !== "Associations" && !isUnfinished(session);

/** An unfinished quiz goes back to where it was left — its play page offers to resume. */
const sessionPath = (session: QuizSessionSummary) =>
  isUnfinished(session) && session.format !== "Associations"
    ? quizPlayPath({ id: session.quizId, format: session.format })
    : sessionResultsPath(session);

const QUIET_TONE = "bg-muted text-muted-foreground";

const ScoreTile = ({ session }: { session: QuizSessionSummary }) => {
  const abandoned = session.abandonmentReason != null;
  const score = sessionScore(session);

  // 2 of 8 so far is not "25" — an unfinished play has no score yet. An abandoned one is final.
  if (isUnfinished(session))
    return (
      <span className={cn(SCORE_TILE, QUIET_TONE)}>
        <Play className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  // A board has no questions to be right about; its points say how it went.
  if (score === null)
    return (
      <span className={cn(SCORE_TILE, abandoned ? QUIET_TONE : "bg-primary/10 text-primary")}>
        <LayoutGrid className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  return (
    <span className={cn(SCORE_TILE, abandoned ? QUIET_TONE : scoreTone(score))}>
      {score}
      <span className="sr-only">/100</span>
    </span>
  );
};

/** The category's own colour, a runtime value: an inline custom property (CLAUDE.md). */
const categoryColour = (palette?: string | null) =>
  ({ "--category": parseQuizPalette(palette ?? undefined)[0] }) as CSSProperties;

/**
 * The row's picture: the category's icon — the catalogue's own, so a category looks the same in both
 * places — softly in its colour. The name is written beside it, so the icon is decoration.
 */
const CategoryTile = ({ category, palette }: { category: string; palette?: string | null }) => {
  const Icon = categoryIcon(category);
  return (
    <span
      aria-hidden="true"
      style={categoryColour(palette)}
      className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--category)_14%,transparent)] text-[color-mix(in_srgb,var(--category)_80%,hsl(var(--foreground)))] sm:flex"
    >
      <Icon className="h-6 w-6" />
    </span>
  );
};

const SessionRow = ({
  session,
  showDate,
  onOpen,
}: {
  session: QuizSessionSummary;
  showDate: boolean;
  onOpen: PlayReview["openFromClick"];
}) => {
  const abandoned = session.abandonmentReason != null;
  const finished = session.isCompleted && !abandoned;
  const started = new Date(session.startTime);
  const duration = formatSessionDuration(session.duration);
  const isBoard = session.format === "Associations";

  return (
    <div
      className={cn(
        HISTORY_ROW,
        "group relative flex items-center gap-3 px-4 py-3 sm:gap-4",
      )}
    >
      <ScoreTile session={session} />
      {session.category && <CategoryTile category={session.category} palette={session.colorPaletteJson} />}

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 xl:flex-row xl:items-center xl:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            {/* The link covers the row (`after:`), so the whole row is the target and is still one link. */}
            <Link
              to={sessionPath(session)}
              data-play={session.id}
              onClick={(e) => isReviewable(session) && onOpen(e, session.id)}
              className="truncate font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary"
            >
              {session.quizTitle}
            </Link>
            {finished && sessionScore(session) === 100 && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Perfect
              </span>
            )}
          </div>
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {session.category && (
              <>
                {/* The phone's stand-in for the tile, which has no room there. */}
                <span
                  aria-hidden="true"
                  style={categoryColour(session.colorPaletteJson)}
                  className="h-2 w-2 shrink-0 rounded-full bg-[var(--category)] sm:hidden"
                />
                <span className="truncate">{session.category}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="shrink-0">{format(started, showDate ? "MMM d, yyyy" : "HH:mm")}</span>
            {!finished && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 font-medium">{abandoned ? "Abandoned" : "In progress"}</span>
              </>
            )}
          </p>
        </div>

        {/* Fixed widths from xl, so plays still line up to be compared; a wrapping line below it. */}
        <dl className="flex flex-wrap gap-x-4 text-xs tabular-nums text-muted-foreground xl:gap-x-0 xl:text-right xl:text-sm">
          <Figure label="Correct" className="xl:w-24">
            {isBoard || session.totalQuestions === 0 ? null : `${session.correctAnswers}/${session.totalQuestions} correct`}
          </Figure>
          <Figure label="Points" className="xl:w-28">{`${session.totalScore.toLocaleString()} pts`}</Figure>
          <Figure label="Duration" className="xl:w-20">
            {duration}
          </Figure>
        </dl>
      </div>

      <ChevronRight
        className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary"
        aria-hidden="true"
      />
    </div>
  );
};

/** One number. With no value it still holds its column from xl, and takes no room below it. */
const Figure = ({ label, className, children }: { label: string; className: string; children: string | null }) => (
  <div className={cn("whitespace-nowrap", children === null && "hidden xl:block", className)}>
    <dt className="sr-only">{label}</dt>
    <dd>{children ?? "—"}</dd>
  </div>
);
