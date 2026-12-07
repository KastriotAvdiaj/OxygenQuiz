import { useState } from "react";
import { useParams, useNavigate } from "react-router";
import { Link, useLocation } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { BlobLoader } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useNotifications } from "@/common/Notifications";
import { ContentLayout } from "@/layouts/individual-content-layout";
import type { QuizStatus } from "@/types/quiz-types";

import { useQuizData } from "./api/get-quiz";
import { useNeedsFixing } from "@/features/reports/api/reports";
import { NeedsFixingNotice } from "@/features/reports/components/needs-fixing-notice";
import { useQuizQuestionsData } from "./api/get-quiz-questions";
import { useQuizAnalytics, type AnalyticsMode } from "./api/get-quiz-analytics";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCopyQuizLink } from "./api/use-copy-quiz-link";
import { useSetQuizStatus } from "./api/set-quiz-status";
import { DeleteQuiz } from "./components/delete-quiz";
import { AttemptsChart } from "./components/quiz-view/attempts-chart";
import { QuestionPerformanceTable } from "./components/quiz-view/question-performance-table";
import { QuizActionsMenu } from "./components/quiz-view/quiz-actions-menu";
import { QuizStatStrip } from "./components/quiz-view/quiz-stat-strip";
import { QuizStatusBadge } from "./components/quiz-view/quiz-status-badge";
import { formatDuration } from "./components/quiz-view/format-duration";
import { AssociationBoardPreview } from "./components/quiz-view/association-board-preview";
import { dashboardBaseOf, quizEditPath } from "./quiz-paths";
import { quizPlayPath } from "@/pages/Quiz/quiz-play-path";
import { useUser } from "@/lib/Auth";
import { useModerationAction } from "@/features/reports/api/reports";
import { ShieldAlert } from "lucide-react";
import {
  SIGNED_IN_ONLY_NOTE,
  showsTrend,
} from "./components/quiz-view/thresholds";

/**
 * One quiz, as one page.
 *
 * <b>The three tabs are gone</b> (Overview / Questions / Analytics). They split one question —
 * "is this quiz any good, and which part of it isn't?" — across three screens, and listed the
 * same ten questions twice: content under Questions, performance under Analytics. Answering
 * anything meant holding a number from one tab in your head while reading text in another. The
 * page now runs top to bottom: what the quiz is, how it has done, then every question with its
 * own numbers attached.
 *
 * <b>The `QuizProperties` grid is gone with them.</b> It was a key-value block of ID, category,
 * time limit, created-at, language, difficulty, feedback and status — every one of which now
 * appears in the hero meta line or the footer, next to something that gives it meaning. Keeping
 * it would have been the same facts twice.
 *
 * Analytics are owner-scoped on the backend, and admins now get a bypass — but the query can
 * still fail, so every consumer of it here treats absence as "not available" and renders the
 * page without it rather than blocking on it. A quiz with no plays is the normal case.
 *
 * See docs/proposals/quiz-view-redesign.md for what was deliberately not built: per-option
 * answer counts, the insights column, the range toggle and the time-of-day view all need
 * analytics data that does not exist yet, and a plausible-looking number invented here would be
 * worse than an absent one.
 */
export const QuizRoute = () => {
  const params = useParams();
  const quizId = Number(params.quizId as string);
  const navigate = useNavigate();
  const { data: currentUser } = useUser();
  // One page, two dashboards: `/dashboard/quiz/:id` (admins) and `/my-dashboard/quiz/:id` (the
  // owner). Every link out of it — the breadcrumb, Edit, where Delete lands — stays in the one
  // it was opened from.
  const base = dashboardBaseOf(useLocation().pathname);
  const { addNotification } = useNotifications();
  const pickAction = useModerationAction();

  const quizQuery = useQuizData({ quizId });
  // Upheld reports nobody has fixed — on the quiz and its questions (docs/media/moderation.md §4).
  const needsFixing = useNeedsFixing({ quizId });
  const quizFixes = (needsFixing.data ?? []).filter((f) => f.questionId == null);
  const questionFixCount = (needsFixing.data ?? []).filter((f) => f.questionId != null).length;
  // An Associations quiz has a board instead of questions, and no analytics yet
  // (docs/quiz/associations.md). Neither query is asked for it.
  const isBoard = quizQuery.data?.format === "Associations";
  const questionsQuery = useQuizQuestionsData({
    quizId,
    queryConfig: { enabled: quizQuery.isSuccess && !isBoard },
  });
  // Solo by default, matching the API: a match's scores answer a different question than the one
  // an author is asking when they open this page (docs/quiz/multiplayer.md §7).
  const [analyticsMode, setAnalyticsMode] = useState<AnalyticsMode>("SinglePlayer");
  const analyticsQuery = useQuizAnalytics({
    quizId,
    mode: analyticsMode,
    queryConfig: { enabled: quizQuery.isSuccess && !isBoard },
  });
  const shareLink = useCopyQuizLink();
  const setStatus = useSetQuizStatus();

  // Owned here rather than by the menu item, so the confirm dialog outlives the menu closing.
  const [deleteOpen, setDeleteOpen] = useState(false);

  /**
   * Publish / unpublish. The caller picks the target, because `quiz` (and so the current
   * status) is only in scope after the loading and error branches below — deciding it here
   * would mean closing over a binding declared further down the function.
   *
   * No confirmation step: it is one click to undo, and the status is stated right above the
   * title, so the result is visible the moment it happens.
   *
   * <b>Failure is not handled here.</b> Going Public legitimately 400s when the quiz still
   * carries an "Unspecified" category, language or difficulty, and the API answers with a
   * message naming exactly which — the shared axios interceptor already surfaces that. Adding
   * a second toast here would say the same thing twice, and a generic one would say less than
   * the API already does (see the same reasoning in ai-quiz-wizard.tsx).
   */
  const handleSetStatus = (next: QuizStatus) => () => {
    setStatus.mutate(
      { quizId, status: next },
      {
        onSuccess: () =>
          addNotification({
            type: "success",
            title: next === "Public" ? "Quiz published" : "Quiz moved back to draft",
          }),
      }
    );
  };

  if (quizQuery.isLoading) {
    // `BlobLoader` is the app's loader; `Spinner` is what this page was written against
    // before that. The "Loading quiz..." line underneath stays gone: the loader announces
    // itself to screen readers, and sighted users already know what page they opened.
    return (
      <div className="w-full h-full flex items-center justify-center py-16">
        <BlobLoader size="lg" />
      </div>
    );
  }

  if (quizQuery.isError) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-destructive font-medium">Failed to load quiz</p>
          <Button variant="outline" onClick={() => quizQuery.refetch()}>
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  const quiz = quizQuery.data;
  if (!quiz) return null;

  // The player dashboard is for your own quizzes. Someone else's Public quiz reads fine by id,
  // but its questions, stats and board are owner-only (QuizController.GetQuizQuestions, the
  // analytics and board endpoints), so the page would be all error states — say so instead.
  if (base === "/my-dashboard" && quiz.user.id !== currentUser?.id) {
    return (
      <div className="w-full h-full flex items-center justify-center py-16">
        <div className="text-center space-y-4">
          <p className="font-medium">This isn&apos;t one of your quizzes</p>
          <Button variant="outline" asChild>
            <Link to="/my-dashboard/quizzes">Back to my quizzes</Link>
          </Button>
        </div>
      </div>
    );
  }

  const analytics = analyticsQuery.data;
  const isDraft = quiz.status === "Draft";
  // Mirrors the API's play rule, `QuizPlayAccess.IsPlayAuthorized`: Public, or the caller owns
  // it. An admin viewing someone else's Unlisted or Draft quiz gets no Play — the session would
  // be refused. No share token is passed: the owner is authorised without one.
  // A held quiz plays for its owner alone (docs/media/moderation.md, "Hiding").
  const canPlay = (quiz.status === "Public" && !quiz.moderationHeld) || quiz.user.id === currentUser?.id;
  // Mirrors ModerationPermissions.PickQuiz on POST /api/moderation/quizzes/{id}/pick.
  const canPick =
    !!currentUser &&
    (currentUser.roles?.includes("SuperAdmin") || currentUser.permissions?.includes("quiz:pick")) &&
    quiz.status === "Public" &&
    !quiz.moderationHeld;
  const togglePick = () =>
    pickAction.mutate(
      { kind: quiz.isPicked ? "unpick" : "pick", quizId: quiz.id },
      {
        onSuccess: () =>
          addNotification({ type: "success", title: quiz.isPicked ? "Removed from picked" : "Picked for the catalogue" }),
      },
    );

  return (
    // <b>The card is the width of what is in it.</b> Constraining the inner content box was
    // half a fix: the card still spanned the viewport, so the content sat centred inside a
    // frame with a wide empty band down each side. The measure now applies to the wrapper that
    // holds the breadcrumb and the card, so the border tracks the content instead of the window
    // and the breadcrumb lines up with the card's left edge.
    //
    // Two measures, because the page has two shapes. Stacked (below `xl`) the widest element is
    // the six-column question row and `max-w-5xl` is right. Split into columns (from `xl`) the
    // page needs room for both at once, so it opens out to `max-w-7xl` — which is still a
    // measure, not full-bleed: past ~1280px more width only stretches the question rows.
    //
    // <b>No card title.</b> It read "Quiz #37": a database id, above an <h1> that already
    // carries the quiz's name. Nobody looking at a quiz needs its primary key, and two
    // headings for one page is one too many. `ContentLayout` drops the header bar entirely
    // when no title is passed.
    <div className="mx-auto w-full max-w-5xl xl:max-w-7xl">
      {/* <b>A way back up, not just back.</b> The header's Back is browser history — it goes
          wherever you came from, which is not always the list (a share, a bookmark, a play).
          Two levels is all this needs: the section, then where you are.

          <b>Above the card, not in it.</b> It is page navigation, not part of what the card
          shows, and inside the card it sat in muted grey on white above a large title and was
          easy to miss. On the dashboard's muted background it is set darker than
          `text-muted-foreground`, which is too close to that background to read. */}
      <nav aria-label="Breadcrumb" className="mt-4">
        <ol className="flex min-w-0 items-center gap-1.5 text-sm text-foreground/70">
          <li>
            <Link
              to={`${base}/quizzes`}
              className="rounded transition-colors duration-150 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              {base === "/my-dashboard" ? "My Quizzes" : "Quizzes"}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="h-3.5 w-3.5" />
          </li>
          <li aria-current="page" className="min-w-0 truncate font-medium text-foreground">
            {quiz.title}
          </li>
        </ol>
      </nav>
    <ContentLayout className="mt-3">
      {/* Controlled, and rendered outside the menu on purpose (see `DeleteQuiz`). */}
      <DeleteQuiz
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        // Defer navigation one tick so the dialog can close and Radix can restore
        // <body> pointer-events before this page unmounts.
        finished={() => setTimeout(() => navigate(`${base}/quizzes`), 0)}
        id={quiz.id}
      />


      {/* <b>Two columns from `xl` up: what the quiz IS on the left, what its questions DID on
          the right.</b> Stacked, a 15-question quiz pushes the whole left-hand story — title,
          description, the five numbers, the attempts chart — off the top of the screen the
          moment you start reading the questions, so the two halves of the job can never be
          held together. Side by side you keep the context while you scan.

          A fixed 22rem for the left column rather than a fraction: it holds a stat-tile pair
          and a chart, both of which have a natural size, and letting it grow with the viewport
          would only stretch them. Everything left over goes to the question rows, which are
          the part that actually wants width. Below `xl` this collapses to one column and the
          order is the reading order. */}
      <div className="grid gap-6 xl:grid-cols-[22rem_minmax(0,1fr)] xl:gap-10">
        {/* ── Left: what this quiz is, and how it has done overall. */}
        <div className="min-w-0 space-y-6">
          {/* ── Hero. The description was buried under a tab; it is the one
              piece of prose the author wrote about their own quiz and it belongs at the top. */}
          <header className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <QuizStatusBadge status={quiz.status} />
              <span className="text-sm text-muted-foreground">
                {quiz.category.name} · {quiz.difficulty.level} · {quiz.language.language}
              </span>
            </div>

            {/* <b>Every action is in the ⋯ menu, and the menu sits on the title row.</b>
              This was a toolbar of three buttons in the top-right plus a fourth for the
              overflow — four controls occupying a full-width strip above a page whose own
              heading came second. The data-table rows already answer this with one 32px ⋯
              button and a labelled menu, so the same pattern here means one thing to learn
              instead of two.

              On the title row rather than back in the corner: the affordance now sits on the
              thing it acts on, and a single small button alone in the top-right of a wide
              card reads as something left behind. From `xl` the title is in the 22rem column
              and the menu rides along with it. */}
            <div className="flex items-start justify-between gap-3">
              <h1 className="min-w-0 text-3xl font-bold">{quiz.title}</h1>
              <QuizActionsMenu
                quiz={quiz}
                isDraft={isDraft}
                onPlay={canPlay ? () => navigate(quizPlayPath(quiz)) : undefined}
                onShare={() => shareLink.copy(quiz)}
                isSharePending={shareLink.isPending}
                onSetStatus={handleSetStatus(isDraft ? "Public" : "Draft")}
                isStatusPending={setStatus.isPending}
                onEdit={() => navigate(quizEditPath(quiz, base))}
                onDelete={() => setDeleteOpen(true)}
                onTogglePick={canPick ? togglePick : undefined}
                isPickPending={pickAction.isPending}
              />
            </div>

            {quiz.moderationHeld && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                {questionFixCount > 0 || quizFixes.length > 0 ? (
                  // Decided: the reports were upheld, and the hold lasts until they're fixed.
                  <span>
                    <strong>Held until fixed.</strong> A moderator upheld reports on{" "}
                    {[
                      questionFixCount > 0 &&
                        `${questionFixCount} ${questionFixCount === 1 ? "question" : "questions"} (marked below)`,
                      quizFixes.length > 0 && "the quiz itself",
                    ]
                      .filter(Boolean)
                      .join(" and ")}
                    . Fix each and mark it fixed — the quiz comes back by itself once nothing in it
                    needs fixing.
                  </span>
                ) : (
                  <span>
                    <strong>Under review.</strong> This quiz was reported and is hidden from everyone
                    else while a moderator looks at it. You'll get a notification when it's decided.
                  </span>
                )}
              </div>
            )}

            {/* The quiz's own upheld reports — its title, cover or description. Fixed in the builder. */}
            {quizFixes.map((fix) => (
              <NeedsFixingNotice
                key="quiz"
                item={fix}
                editHref={fix.canMarkFixed ? quizEditPath(quiz, base) : undefined}
                editLabel="Edit quiz"
              />
            ))}

            {quiz.description && (
              <p className="max-w-3xl leading-relaxed text-muted-foreground">
                {quiz.description}
              </p>
            )}

            {/* The facts the old properties grid carried, on one line, where each sits next to
                something that gives it context.

                Three fixes here, all of the same kind — the line was printing storage values
                rather than reading as a sentence:
                • `490s limit` is a field value, not a duration anyone parses. `formatDuration`
                  turns it into `8m 10s`. It is the quiz-wide limit, so it belongs in minutes;
                  the per-question limits in the expanded rows use the same function.
                • `Instant feedback on` reads as a setting name with a state appended — the kind
                  of label that belongs in a settings form, not in a description of the quiz.
                  "Answers checked as you go" says what the player experiences, which is what a
                  reader of this line is trying to picture.
                • "Created" was here *and* in the footer, in the same format, on the same screen.
                  It is kept here, beside the rest of what the quiz is, and dropped from the
                  footer, which now carries only the identifiers. */}
            <p className="text-sm text-muted-foreground">
              {isBoard ? "Associations board" : `${quiz.questionCount} questions`}
              {quiz.timeLimitInSeconds > 0 && (
                <>
                  {" · "}
                  {formatDuration(quiz.timeLimitInSeconds)}
                  {isBoard ? " board time" : " limit"}
                </>
              )}
              {quiz.showFeedbackImmediately && <> · Answers checked as you go</>}
              {quiz.shuffleQuestions && <> · Shuffled</>}
              {" · Created "}
              {new Date(quiz.createdAt).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
          </header>

          <Separator />

          {/* ── How it has done. Absent rather than zeroed when analytics can't be read: a quiz
              that has never been played and a quiz whose stats we failed to fetch are different
              things, and showing "0 attempts" for the second one is a lie. */}
          <section className="space-y-4">
            {/* Multiplayer plays are excluded by default and this is the only sign they exist, so
                the control renders even while the numbers are loading — it is how an author finds
                out there are matches to look at. */}
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium">Performance</h2>
              {!isBoard && (
                <SegmentedControl
                  aria-label="Which plays to count"
                  value={analyticsMode}
                  onValueChange={setAnalyticsMode}
                  options={[
                    { value: "SinglePlayer", label: "Solo" },
                    { value: "Multiplayer", label: "Multiplayer" },
                    { value: "All", label: "Both" },
                  ]}
                />
              )}
            </div>

            {isBoard ? (
              // Not zeros: a board's plays aren't counted yet, which is a different thing from
              // nobody having played it (docs/quiz/quiz-analytics-page.md).
              <p className="text-sm text-muted-foreground">
                Analytics for Associations quizzes aren&apos;t available yet.
              </p>
            ) : analyticsQuery.isLoading ? (
              <div className="flex justify-center py-8">
                <BlobLoader size="md" />
              </div>
            ) : !analytics ? (
              <p className="text-sm text-muted-foreground">
                Analytics aren&apos;t available for this quiz.
              </p>
            ) : analytics.attempts === 0 ? (
              <p className="text-sm text-muted-foreground">
                {analyticsMode === "Multiplayer" ? (
                  // Not the same sentence: "no plays yet" under a Multiplayer filter would read as
                  // "nobody has ever played this", which may be flatly untrue of a popular quiz.
                  <>This quiz hasn&apos;t been played in a multiplayer match yet.</>
                ) : (
                  <>
                    No plays yet — the numbers appear once someone takes this quiz.{" "}
                    {SIGNED_IN_ONLY_NOTE}
                  </>
                )}
              </p>
            ) : (
              /* <b>Two columns from `lg` up, one below.</b> Stacked, these two blocks left a
                 full-width strip of tiles above a full-width panel holding three lines of text —
                 a lot of vertical travel for very little, and the reason the card felt oversized
                 even once its width was fixed. Side by side they read as one answer to one
                 question: how much play, and when.

                 The stat tiles switch to a 2-wide grid (see `QuizStatStrip`'s `columns` prop)
                 because five tiles in a row do not fit half a card.

                 `xl:grid-cols-1` un-does the split again: from `xl` this whole block is already
                 inside the 22rem left-hand column, and two columns inside one narrow column is
                 how you get a chart 150px wide. */
              <div className="grid gap-4 lg:grid-cols-2 lg:items-start xl:grid-cols-1">
                <QuizStatStrip analytics={analytics} columns="two" />
                <div className="rounded-lg border border-border p-4">
                  {/* The heading follows the representation. Below the trend threshold the panel
                      is a list of the days that had plays, and calling that "over time" promises
                      a shape it deliberately isn't drawing. */}
                  <h2 className="mb-2 text-sm font-medium">
                    {showsTrend(analytics.attemptsOverTime.length)
                      ? "Attempts over time"
                      : "Recent attempts"}
                  </h2>
                  <AttemptsChart points={analytics.attemptsOverTime} />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* ── Right: every question, with its numbers on the same row.
            The separator only earns its place in the stacked layout — from `xl` the column gap
            already does the dividing, and a horizontal rule across one column of two reads as
            a mistake. */}
        <div className="min-w-0">
          <Separator className="mb-6 xl:hidden" />
          <section className="pb-6">
            {isBoard ? (
              <AssociationBoardPreview quizId={quiz.id} />
            ) : questionsQuery.isLoading ? (
              <div className="flex justify-center py-8">
                <BlobLoader size="md" />
              </div>
            ) : (
              <QuestionPerformanceTable
                questions={questionsQuery.data ?? []}
                analytics={analytics?.questions ?? []}
                needsFixing={needsFixing.data}
                // The Questions page on the question's own tab, filtered to what needs fixing.
                fixHref={(q) => `${base}/questions?type=${q.type}&needsFixing=1`}
              />
            )}
          </section>
        </div>
      </div>

      <Separator />

      {/* ── Footer.
          <b>Delete has moved out of here.</b> It used to float loose at the bottom of the page
          as a red lifted button with nothing around it — the largest, loudest control on the
          screen, in the one place where nothing else competed for attention, reachable by
          scrolling to the end and clicking once. It now sits in the overflow menu beside the
          other actions: destructive, marked as such, and two deliberate clicks away.

          <b>The quiz id has gone too.</b> It is a primary key; it means something to a query
          and nothing to the person reading the page. Version stays — it is a fact about the
          quiz's own history (every edit retires rows and bumps it, see
          docs/quiz/quiz-editing.md) and it explains why an old session can be playing
          different questions from the ones listed above. */}
      <footer className="py-6">
        <p className="text-xs text-muted-foreground">Version {quiz.version}</p>
      </footer>
    </ContentLayout>
    </div>
  );
};

export default QuizRoute;
