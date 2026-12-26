import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSubmitAnswer } from "../../api/submit-answer";
import { QuizInterface } from "./quiz-interface";
import { QuizLoadingView } from "../quiz-loading-view";
import { ActiveSessionView } from "./active-session-view";
import { forgetPlayingSession, useQuizSession } from "@/hooks/use-quiz-session";
import { useNotifications } from "@/common/Notifications";

interface QuizPageProps {
  quizId: number;
  userId: string;
  /**
   * Present only when the player arrived through a share link (`/play/shared/:token`).
   * It has to reach session creation as `QuizSessionCM.ShareToken` or the quiz loads and then
   * refuses to start — see shared-quiz-route-wrapper.tsx.
   */
  shareToken?: string;
}

export function QuizPage({ quizId, userId, shareToken }: QuizPageProps) {
  const navigate = useNavigate();

  const {
    quizSession,
    currentQuestion,
    lastAnswerResult,
    currentQuestionNumber,
    error,
    isInitializing,
    isFetchingNextQuestion,
    handleRetry,
    handleAnswerSubmissionSuccess,
    fetchNextQuestion,
    countsDown,
    beginQuiz,
    isValidationError,
    completedAnswers,
    existingActiveSession,
    handleResumeSession,
    handleAbandonAndRestart,
  } = useQuizSession({ quizId, userId, shareToken });

  const submitAnswerMutation = useSubmitAnswer();

  const isSubmitting = submitAnswerMutation.isPending;
  const showInstantFeedback = quizSession?.hasInstantFeedback ?? false;
  const canRetry = !isValidationError;

  // Think-time measurement for latency-compensated scoring: stamp a monotonic clock the moment
  // the question reaches the screen, report the delta with the answer. The server validates the
  // value against its own window before trusting it (docs/quiz/quiz-grading.md).
  const questionShownAtRef = useRef<number | null>(null);
  useEffect(() => {
    questionShownAtRef.current = currentQuestion ? performance.now() : null;
  }, [currentQuestion]);


  // --- Event Handlers ---
  const handleSubmitAnswer = (
    selectedOptionId: number | null,
    submittedAnswer?: string,
    isTimedOut?: boolean
  ) => {
    if (!quizSession?.id || !currentQuestion || isSubmitting) return;

    const shownAt = questionShownAtRef.current;
    const clientElapsedMs =
      shownAt !== null ? Math.max(1, Math.round(performance.now() - shownAt)) : undefined;

    submitAnswerMutation.mutate(
      {
        data: {
          sessionId: quizSession.id,
          quizQuestionId: currentQuestion.quizQuestionId,
          selectedOptionId,
          submittedAnswer,
          isTimedOut: isTimedOut ?? false,
          clientElapsedMs,
        },
      },
      {
        onSuccess: (answerResult) => {
          handleAnswerSubmissionSuccess(answerResult);
        },
        onError: (error) => {
          console.error("Failed to submit answer:", error);
          const notifications = useNotifications.getState().notifications;
          const latest = notifications[notifications.length - 1];
          if (latest) {
            useNotifications.getState().dismissNotification(latest.id);
          }
        },
      }
    );
  };

  const handleGoBack = () => navigate("/choose-quiz");

  // Leaving mid-quiz on purpose: coming back to this quiz should offer the resume screen, so this
  // tab stops counting as the one playing it (use-quiz-session.ts, rememberPlayingSession).
  const handleLeave = () => {
    forgetPlayingSession();
    navigate("/choose-quiz");
  };

  const handleNextQuestion = () => {
    if (quizSession?.id) {
      // If the last answer marked the quiz as complete, go straight to results.
      // replace: the play entry is spent — going Back from results used to land on /play, where
      // a fresh session is created on mount, so a player checking the quiz list found themselves
      // one question into a new attempt.
      if (lastAnswerResult?.isQuizComplete) {
        navigate(`/quiz/results/${quizSession.id}`, { replace: true });
        return;
      }
      // The number moves when the question ARRIVES, inside fetchNextQuestion — bumping it
      // here would read "3 of 10" over question 2 for the length of the request.
      fetchNextQuestion(quizSession.id);
    }
  };

  // --- Render: something failed ---
  //
  // BEFORE the active-session branch, and that ordering is the whole fix. `handleResumeSession`
  // sets `error` on failure but only clears `existingActiveSession` on success, so with the
  // branches the other way round a failed resume re-rendered the *same* "Session In Progress"
  // screen: the spinner stopped, nothing else changed, and the player was left pressing a button
  // that had already 500'd. An error nobody can see is worse than no error handling at all,
  // because every layer looks like it is working.
  //
  // Kept above the loading branch too — an error with no session must not blank the page.
  if (error) {
    return (
      <ErrorScreen
        error={error}
        onRetry={handleRetry}
        onGoBack={handleGoBack}
        isRetrying={isInitializing}
        canRetry={canRetry}
      />
    );
  }

  // --- Render: Active Session Detected ---
  if (existingActiveSession) {
    return (
      <ActiveSessionView
        session={existingActiveSession}
        onResume={handleResumeSession}
        onRestart={handleAbandonAndRestart}
        onGoBack={handleGoBack}
        isLoading={isInitializing}
      />
    );
  }

  // ONLY the initial load blanks the page. The hook's `isInitialLoading` also goes true on a
  // null currentQuestion, which made this branch swallow the gap between two questions too:
  // QuizInterface was never reached without a question, so its own loading state was dead
  // code and the player lost the leave button and the layout on every Next. Gating on the
  // session alone lets that gap fall through to QuizInterface, which renders the same
  // QuizLoadingView inside the quiz chrome.
  if (!quizSession) {
    return <QuizLoadingView label="Loading your quiz" />;
  }

  // (A second `if (!quizSession)` used to follow this one, rendering "the session could not be
  // found". It was unreachable before this file was touched — the branch above already answers
  // that condition — and reordering the error branch only made it obvious. A failure with no
  // session now reaches the ErrorScreen at the top, which is where it was always meant to go.)

  return (
    <QuizInterface
      sessionId={quizSession.id}
      currentQuestion={currentQuestion}
      lastAnswerResult={lastAnswerResult}
      isSubmitting={isSubmitting}
      onNextQuestion={handleNextQuestion}
      onSubmitAnswer={handleSubmitAnswer}
      currentQuestionNumber={currentQuestionNumber}
      totalQuestions={quizSession.totalQuestions}
      showInstantFeedback={showInstantFeedback}
      quizTitle={quizSession.quizTitle}
      category={quizSession.category}
      completedAnswers={completedAnswers}
      onLeave={handleLeave}
      isFetchingNextQuestion={isFetchingNextQuestion}
      fullScreen={quizSession.allWhatHappensNext ?? false}
      onBegin={countsDown ? beginQuiz : undefined}
    />
  );
}

// --- UI Components ---

// The remaining full-screen state below uses `flex-1` instead of h-screen: it renders
// inside the layout's viewport-height column, where h-screen over-measures on
// mobile and ignores the fixed-header padding (docs/RESPONSIVE.md).
// The other two — "Preparing your quiz..." and "Session In Progress" — now live in
// quiz-preparing-view.tsx and active-session-view.tsx so Storybook can render them
// without a live session.

const ErrorScreen = ({
  error,
  onRetry,
  onGoBack,
  isRetrying,
  canRetry,
  icon = "error",
}: {
  error: string;
  onRetry: () => void;
  onGoBack: () => void;
  isRetrying: boolean;
  canRetry: boolean;
  icon?: "error" | "warning";
}) => (
  <div className="flex flex-1 w-full items-center justify-center px-4 bg-background">
    <div className="text-center space-y-6 max-w-md p-4">
      <AlertCircle
        className={`h-16 w-16 mx-auto ${
          icon === "error" ? "text-red-400" : "text-yellow-400"
        }`}
      />
      <h2
        className={`text-2xl font-bold ${
          icon === "error" ? "text-red-400" : "text-yellow-400"
        }`}>
        Quiz Session Error
      </h2>
      <p className="text-gray-300">{error}</p>
      <div className="flex gap-4 justify-center">
        {canRetry && (
          <Button
            onClick={onRetry}
            disabled={isRetrying}
            className="flex items-center gap-2">
            {isRetrying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Try Again
          </Button>
        )}
        <Button onClick={onGoBack} variant="outline">
          Back to Quiz Selection
        </Button>
      </div>
    </div>
  </div>
);
