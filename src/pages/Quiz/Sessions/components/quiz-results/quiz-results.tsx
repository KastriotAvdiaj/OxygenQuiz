// src/components/quiz/QuizResults.tsx

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { PlayAgainButton } from "@/pages/Quiz/components/play-again-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RotateCcw, ArrowRight, BarChart3, FileText, History } from "lucide-react";
import {
  QuizSession,
  AnswerStatus,
} from "../../../../../types/quiz-session-types";
import { audio } from "@/lib/audio";
import { QuizOverview } from "./quiz-overview";
import { MatchOverview } from "./match-overview";
import { QuestionReview } from "./question-review";
import { MatchPlayerTabs } from "./match-player-tabs";
import { LiftedButton } from "@/common/LiftedButton";
import { motion } from "framer-motion";
import { cn } from "@/utils/cn";
import { useMediaQuery } from "@/hooks/use-media-query";
import { actionsEntrance, entranceMode } from "./results-motion";
import { BlobLoader } from "@/components/ui";
import {
  useMatchPlayers,
  useGetSessionResults,
} from "../../api/get-quiz-session";
/** The page's way out, at the size of the quiz's own Submit and Next. */
const ACTION =
  "flex items-center justify-center gap-2 py-2.5 text-lg font-semibold sm:min-w-[11rem] sm:px-6 sm:py-[clamp(0.5rem,1.6dvh,0.875rem)] sm:text-xl";

interface QuizResultsProps {
  session: QuizSession;
  onRetryQuiz?: () => void;
  onSelectNewQuiz?: () => void;
}

export function QuizResults({
  session,
  onRetryQuiz,
  onSelectNewQuiz,
}: QuizResultsProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("overview");
  // The entrance plays once per visit: leaving Overview for the review ends it, so coming back
  // shows the numbers at rest instead of counting them up again (results-motion.ts).
  const [overviewSeen, setOverviewSeen] = useState(false);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const changeTab = (tab: string) => {
    if (tab !== "overview") setOverviewSeen(true);
    setActiveTab(tab);
  };

  // ── Whose answers the Review tab is showing ──
  // Empty for single player, which is how the page knows: a match gets the standings for an
  // Overview and its own way out below (docs/quiz/multiplayer.md §7.5).
  const { data: matchPlayers = [] } = useMatchPlayers({ sessionId: session.id });
  const isMatch = matchPlayers.length > 0;
  const [reviewedSessionId, setReviewedSessionId] = useState(session.id);

  // Your own session is already in hand; anyone else's is fetched when you ask for it, and cached
  // after that, so flicking between players is instant on the way back.
  const isOwnSession = reviewedSessionId === session.id;
  const otherPlayerQuery = useGetSessionResults({
    sessionId: reviewedSessionId,
    enabled: !isOwnSession,
  });
  const reviewedSession = isOwnSession ? session : otherPlayerQuery.data;

  // Play a fanfare once when results appear: celebratory if the user got at least half
  // right, a gentler sound otherwise.
  useEffect(() => {
    // Not for a match: it had its ending in the lobby, and this page is only opened to look back.
    if (isMatch) return;
    const correct = session.userAnswers.filter(
      (a) => a.status === AnswerStatus.Correct
    ).length;
    const total = session.totalQuestions || session.userAnswers.length || 1;
    audio.play(correct / total >= 0.5 ? "win" : "lose");
    // Only on first mount for this session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  // The fallback for a caller that passes no onRetryQuiz. Same missing /play suffix as the
  // route wrapper had — see the note there.
  const handleRetryQuiz = () => {
    if (onRetryQuiz) {
      onRetryQuiz();
    } else {
      navigate(`/quiz/${session.quizId}/play`);
    }
  };

  const handleSelectNewQuiz = () => {
    if (onSelectNewQuiz) {
      onSelectNewQuiz();
    } else {
      navigate("/choose-quiz");
    }
  };

  return (
    // flex + flex-1: fill the layout's viewport column so short result pages don't leave a
    // dead strip below (docs/RESPONSIVE.md).
    <div className="flex flex-1 w-full bg-background">
      {/* Anchored to the top, a fixed way down — never centred. It was `m-auto`, which centred
          it vertically: the Overview sat mid-screen, Question Review (taller) started higher,
          and switching tabs moved the tabs themselves out from under the pointer. Now the title
          and the tabs stay put and each tab's content runs on below them, at one width: the quiz's
          own (quiz-interface.tsx), so the result is the size of what was just played. The gaps
          follow the screen's height, like the Overview (quiz-overview.tsx). */}
      <div className="container mx-auto w-full px-3 pb-4 pt-4 sm:px-4 sm:pb-[clamp(0.75rem,3dvh,2rem)] sm:pt-[clamp(0.75rem,8dvh-2.5rem,5rem)] max-w-5xl">
        {/* Header */}
        <div className="mb-4 sm:mb-[clamp(0.75rem,2.5dvh,1.5rem)] text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground sm:text-[clamp(0.75rem,1.7dvh,1rem)] sm:leading-snug">
            {isMatch ? "Match results" : "Quiz results"}
          </p>
          <h1 className="inline-block text-2xl sm:text-[clamp(1.5rem,4.2dvh,2.75rem)] sm:leading-tight font-black tracking-tight text-foreground">
            {session.quizTitle}
          </h1>
        </div>

        {/* Main Content */}
        <Tabs value={activeTab} onValueChange={changeTab} className="w-full">
          <TabsList className="grid w-full grid-cols-2 mb-4 sm:mb-[clamp(0.75rem,2.5dvh,1.5rem)] h-auto">
            <TabsTrigger value="overview" className="px-2 sm:px-4">
              <span className="flex items-center gap-1.5 sm:gap-2 text-sm sm:text-[clamp(1rem,2dvh,1.25rem)] sm:leading-normal">
                <BarChart3 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                Overview
              </span>
            </TabsTrigger>
            <TabsTrigger value="review" className="px-2 sm:px-4">
              <span className="flex items-center gap-1.5 sm:gap-2 text-sm sm:text-[clamp(1rem,2dvh,1.25rem)] sm:leading-normal">
                <FileText className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                Question Review
              </span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            {isMatch ? (
              <MatchOverview
                players={matchPlayers}
                ownSessionId={session.id}
                totalQuestions={session.totalQuestions}
                entrance={!overviewSeen}
              />
            ) : (
              <QuizOverview session={session} entrance={!overviewSeen} />
            )}
          </TabsContent>

          <TabsContent value="review">
            <MatchPlayerTabs
              players={matchPlayers}
              value={reviewedSessionId}
              onValueChange={setReviewedSessionId}
              ownSessionId={session.id}
            />

            {reviewedSession ? (
              <QuestionReview session={reviewedSession} isOwn={isOwnSession} large />
            ) : otherPlayerQuery.isError ? (
              <p className="text-sm text-muted-foreground">
                Couldn&apos;t load that player&apos;s answers.
              </p>
            ) : (
              <div className="flex justify-center py-8">
                <BlobLoader size="md" />
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* Persistent Action Buttons — last in the entrance, but pressable from the first frame. */}
        <motion.div
          {...actionsEntrance(entranceMode(true, reduceMotion))}
          className="flex flex-col sm:flex-row gap-3 justify-center mt-5 pt-5 sm:mt-0 sm:pt-[clamp(1rem,4dvh,2.5rem)]"
        >
          {isMatch ? (
            <>
              <PlayAgainButton session={session} playerCount={matchPlayers.length} className={ACTION} />
              <LiftedButton
                onClick={() => navigate("/my-dashboard/history?tab=multiplayer")}
                className={cn(ACTION, "bg-muted text-foreground")}
                liftColor="muted"
              >
                <History className="h-5 w-5" aria-hidden="true" />
                Match history
              </LiftedButton>
            </>
          ) : (
            <>
              {/* New Quiz is the primary: after a finished quiz most players move on, and a retry of
                  the same questions is the lesser path. Try Again is the muted secondary beside it —
                  two blue buttons side by side means neither is the obvious one (CLAUDE.md, Styling). */}
              <LiftedButton
                onClick={handleSelectNewQuiz}
                className={ACTION}
              >
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
                New Quiz
              </LiftedButton>

              <LiftedButton
                onClick={handleRetryQuiz}
                className={cn(ACTION, "bg-muted text-foreground")}
                liftColor="muted"
              >
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
                Try Again
              </LiftedButton>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
