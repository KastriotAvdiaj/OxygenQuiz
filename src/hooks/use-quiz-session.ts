/**
 * A comprehensive hook to manage the state and flow of a single quiz-taking session.
 *
 * @description This hook is the central engine for a user's quiz experience. It handles:
 * 1. Creating a new quiz session on the backend.
 * 2. Detecting and resuming existing active sessions.
 * 3. Fetching questions sequentially — the first after a countdown (`beginQuiz`).
 * 4. Tracking the current question number and user progress.
 * 5. Managing loading, error, and validation states.
 * 6. Handling the result of an answer submission and navigating to the next question or the results page.
 * 7. Providing a retry mechanism for initialization failures.
 * 8. Tracking completed answer results for progress display.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { useCreateQuizSession } from "@/pages/Quiz/Sessions/api/create-quiz-session";
import { useGetNextQuestion } from "@/pages/Quiz/Sessions/api/get-next-question";
import { getQuizSession } from "@/pages/Quiz/Sessions/api/get-quiz-session";
import {
  resolveAndResume,
  abandonAndRestartSession,
  findActiveSessionForQuiz,
} from "@/pages/Quiz/Sessions/api/resume-quiz-session";
import {
  QuizSession,
  CurrentQuestion,
  InstantFeedbackAnswerResult,
  AnswerStatus,
} from "@/types/quiz-session-types";
import { useNotifications } from "@/common/Notifications";
import { audio } from "@/lib/audio";

interface UseQuizSessionParams {
  quizId: number;
  userId: string;
  /**
   * The share-link grant, when the player arrived via `/play/shared/:token`. Undefined for
   * every normal play. The backend ignores it for Public quizzes and for quizzes you own, and
   * *requires* it to start a session on an Unlisted quiz you don't own — so omitting it is what
   * made a copied share link resolve the quiz and then fail to start
   * (docs/quiz/quiz-visibility.md).
   */
  shareToken?: string;
}

interface UseQuizSessionReturn {
  // State
  quizSession: QuizSession | null;
  currentQuestion: CurrentQuestion | null;
  lastAnswerResult: InstantFeedbackAnswerResult | null;
  currentQuestionNumber: number;
  error: string | null;
  retryCount: number;
  isValidationError: boolean;
  completedAnswers: InstantFeedbackAnswerResult[];

  // Active session state (for resume/abandon UI)
  existingActiveSession: QuizSession | null;

  // Loading states
  isInitialLoading: boolean;
  isInitializing: boolean;
  /** A next-question request is in flight. The current question is still on screen. */
  isFetchingNextQuestion: boolean;

  /** The session is new and its first question hasn't been asked for: count down, then `beginQuiz`. */
  countsDown: boolean;

  // Actions
  beginQuiz: () => void;
  handleRetry: () => void;
  fetchNextQuestion: (sessionId: string) => void;
  handleAnswerSubmissionSuccess: (
    answerResult: InstantFeedbackAnswerResult
  ) => void;
  setLastAnswerResult: (result: InstantFeedbackAnswerResult | null) => void;
  setCurrentQuestionNumber: (
    value: number | ((prev: number) => number)
  ) => void;

  // Resume/Abandon actions
  handleResumeSession: () => void;
  handleAbandonAndRestart: () => void;
}

// --- Helper Functions ---

export const extractErrorMessage = (
  error: any,
  defaultMessage = "An error occurred"
): string => {
  // A hung request that hit the client-side timeout (axios ECONNABORTED) has no
  // server message — turn it into something the user can act on rather than
  // surfacing a raw "timeout of 20000ms exceeded".
  if (
    error?.code === "ECONNABORTED" ||
    /timeout/i.test(error?.message ?? "")
  ) {
    return "This is taking longer than expected. Please check your connection and try again.";
  }

  return (
    error?.response?.data?.message || error?.message || defaultMessage
  );
};

const handleQuestionFetchError = (
  error: any,
  sessionId: string,
  navigate: ReturnType<typeof useNavigate>
): string => {
  const errorMessage = extractErrorMessage(error);

  if (
    errorMessage.includes("completed") ||
    errorMessage.includes("No more questions")
  ) {
    // replace: see the note on the other results navigations in this file. The play entry is
    // spent once the session behind it is complete.
    navigate(`/quiz/results/${sessionId}`, { replace: true });
    return "";
  }

  return `Failed to load next question: ${errorMessage}`;
};

/**
 * Detects if a backend error indicates an existing active session.
 */
const isActiveSessionError = (error: any): boolean => {
  const message = extractErrorMessage(error, "");
  return message.includes("active session");
};

// --- The Main Hook ---

/**
 * The session this browser tab is playing (sessionStorage, so per tab and gone with it). Set when a
 * session starts or resumes; cleared when the player leaves through the quiz's Leave button.
 *
 * It is what tells a reload apart from coming back (2026-11-26): a reload mid-question finds its
 * own session still marked and carries on straight into it, where it used to land on the resume
 * screen as if the player had walked away. Coming back after Leave, in a new tab, or after the tab
 * was closed still shows the resume screen — those are the cases it is for
 * (docs/quiz/session-resume-screen.md).
 */
const PLAYING_KEY = "oxygen.playingSession";

export function rememberPlayingSession(sessionId: number | string) {
  try {
    window.sessionStorage.setItem(PLAYING_KEY, String(sessionId));
  } catch {
    /* storage blocked: a reload shows the resume screen, as before */
  }
}

export function forgetPlayingSession() {
  try {
    window.sessionStorage.removeItem(PLAYING_KEY);
  } catch {
    /* nothing to do */
  }
}

function isPlayingSession(sessionId: number | string) {
  try {
    return window.sessionStorage.getItem(PLAYING_KEY) === String(sessionId);
  } catch {
    return false;
  }
}

export const useQuizSession = ({
  quizId,
  userId,
  shareToken,
}: UseQuizSessionParams): UseQuizSessionReturn => {
  const navigate = useNavigate();

  // --- Core State ---
  const [quizSession, setQuizSession] = useState<QuizSession | null>(null);
  const [currentQuestion, setCurrentQuestion] =
    useState<CurrentQuestion | null>(null);
  const [lastAnswerResult, setLastAnswerResult] =
    useState<InstantFeedbackAnswerResult | null>(null);
  // 0, not 1: the number is bumped when a question ARRIVES (fetchNextQuestion), so it counts
  // questions on screen rather than questions asked for.
  const [currentQuestionNumber, setCurrentQuestionNumber] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [isValidationError, setIsValidationError] = useState(false);
  const [completedAnswers, setCompletedAnswers] = useState<
    InstantFeedbackAnswerResult[]
  >([]);

  /** A new session, not a resumed one: it opens with a countdown, which calls `beginQuiz`. */
  const [countsDown, setCountsDown] = useState(false);

  // --- Active Session State ---
  const [existingActiveSession, setExistingActiveSession] =
    useState<QuizSession | null>(null);

  // --- API Mutations ---
  const createSessionMutation = useCreateQuizSession();
  const getNextQuestionMutation = useGetNextQuestion();

  // --- Initialization Logic ---
  const initializationRef = useRef<{
    hasInitialized: boolean;
    isInitializing: boolean;
  }>({
    hasInitialized: false,
    isInitializing: false,
  });

  const dependencyKey = `${quizId}-${userId}-${retryCount}`;
  const lastDependencyKey = useRef(dependencyKey);

  if (lastDependencyKey.current !== dependencyKey) {
    initializationRef.current = {
      hasInitialized: false,
      isInitializing: false,
    };
    lastDependencyKey.current = dependencyKey;
    setCompletedAnswers([]);
    setExistingActiveSession(null);
  }

  // --- Derived State ---
  /**
   * @deprecated for gating the loading screen. It ORs in `!currentQuestion`, which is also
   * true for the whole gap between two questions — a page that returns early on it never
   * reaches QuizInterface without a question, so QuizInterface's own loading state can never
   * render. QuizPage now gates on `!quizSession && !error` instead and lets that gap fall
   * through (docs/quiz/quiz-playing-architecture.md §3b). Still returned for the tests and
   * for anything that genuinely means "no question on screen".
   */
  const isInitialLoading =
    (!quizSession || !currentQuestion) && !error && !existingActiveSession;
  const isInitializing = initializationRef.current.isInitializing;

  // --- Action Handlers ---

  /**
   * NOTHING IS CLEARED UP FRONT. This used to null `currentQuestion` and `lastAnswerResult`
   * before firing the request, which opened a hole in the UI for the length of a round trip —
   * every loading screen and transition the quiz has ever had existed to cover that hole. The
   * question the player is looking at now stays until there is a replacement to put in its
   * place, so there is no empty state to fill and a slow network simply holds the current
   * screen a beat longer (docs/quiz/quiz-playing-architecture.md §3d).
   *
   * The question NUMBER moves on arrival too, for the same reason: bumping it here would read
   * "3 of 10" over question 2.
   */
  const fetchNextQuestion = useCallback(
    (sessionId: string) => {
      setError(null);

      getNextQuestionMutation.mutate(
        { sessionId },
        {
          onSuccess: (questionData) => {
            setLastAnswerResult(null);
            setCurrentQuestion(questionData);
            setCurrentQuestionNumber((prev) => prev + 1);
          },
          onError: (error: any) => {
            console.error("Failed to get next question:", error);
            const errorMessage = handleQuestionFetchError(
              error,
              sessionId,
              navigate
            );
            if (errorMessage) {
              setError(errorMessage);
            }
          },
        }
      );
    },
    [getNextQuestionMutation, navigate]
  );

  /**
   * Sets session state and fetches the first question — shared between create & resume flows.
   */
  const activateSession = useCallback(
    (sessionData: QuizSession, answeredCount: number = 0) => {
      // The session as the server sent it — whole. It used to be copied field by field, and a
      // field added later (allWhatHappensNext, the full-screen flag) was silently left out: a
      // quiz of clips played full-screen when resumed but in a card after Try Again.
      const session: QuizSession = { ...sessionData };

      setQuizSession(session);
      rememberPlayingSession(session.id);
      setError(null);
      setExistingActiveSession(null);
      // fetchNextQuestion bumps the number when the question lands, so start one BELOW the
      // question about to arrive rather than on it.
      setCurrentQuestionNumber(answeredCount);
      initializationRef.current.hasInitialized = true;

      // The first question waits for the 3-2-1 (`beginQuiz`): handing it over is what starts its
      // clock. A quiz of videos goes straight in — each clip has a countdown of its own.
      if (session.allWhatHappensNext) fetchNextQuestion(session.id);
      else setCountsDown(true);
    },
    [fetchNextQuestion]
  );

  const beginQuiz = useCallback(() => {
    if (quizSession) fetchNextQuestion(quizSession.id);
  }, [quizSession, fetchNextQuestion]);

  /**
   * Resumes an existing active session using the backend's mathematical catch-up.
   * The backend auto-times-out expired questions and returns the correct resume point.
   */
  const resumeSession = useCallback(async (sessionId: QuizSession["id"]) => {
    try {
      setError(null);
      initializationRef.current.isInitializing = true;

      // Single call — backend resolves all timed-out questions and returns the correct state
      const result = await resolveAndResume({
        sessionId,
        userId,
      });

      setQuizSession(result.session);
      setCountsDown(false);
      rememberPlayingSession(result.session.id);
      setExistingActiveSession(null);
      initializationRef.current.hasInitialized = true;

      if (result.isQuizComplete) {
        // All remaining questions timed out while the user was away
        // replace: finishing is a one-way door. Pushing results on top of /play left the play
        // route one Back press away, where useQuizSession starts a NEW session on mount — so
        // "go back to look at the quiz list" silently began another attempt.
        navigate(`/quiz/results/${result.session.id}`, { replace: true });
        return;
      }

      if (result.activeQuestion) {
        // Resume on the resolved question with adjusted time
        setCurrentQuestion(result.activeQuestion);
        setCurrentQuestionNumber(result.questionNumber);
      } else {
        // Fallback: fetch next question (shouldn't normally happen). One below, for the same
        // reason as activateSession.
        setCurrentQuestionNumber(result.questionNumber - 1);
        fetchNextQuestion(result.session.id);
      }
    } catch (err: any) {
      // Drop the session along with raising the error. Whatever went wrong, the screen offering
      // to resume it is no longer trustworthy: the commonest failures here are "this session is
      // already completed" (the server closed it, possibly as part of this very call) and a 500,
      // and re-offering Resume for either just invites the same press again. QuizPage renders
      // `error` ahead of `existingActiveSession`, so this is belt-and-braces — but the belt is
      // what stops a stale screen coming back if that ordering is ever disturbed.
      setExistingActiveSession(null);
      setError(
        extractErrorMessage(err, "Failed to resume session. Please try again.")
      );
    } finally {
      initializationRef.current.isInitializing = false;
    }
  }, [userId, navigate, fetchNextQuestion]);

  const handleResumeSession = useCallback(() => {
    if (existingActiveSession) void resumeSession(existingActiveSession.id);
  }, [existingActiveSession, resumeSession]);

  /**
   * Abandons the existing session and creates a fresh one.
   */
  const handleAbandonAndRestart = useCallback(async () => {
    if (!existingActiveSession) return;

    try {
      setError(null);
      initializationRef.current.isInitializing = true;

      const sessionData = await abandonAndRestartSession({
        sessionId: existingActiveSession.id,
        data: { quizId, userId, shareToken },
      });

      activateSession(sessionData, 0);
    } catch (err: any) {
      setError(
        extractErrorMessage(
          err,
          "Failed to restart session. Please try again."
        )
      );
    } finally {
      initializationRef.current.isInitializing = false;
    }
  }, [existingActiveSession, quizId, userId, shareToken, activateSession]);

  const initializeQuizSession = useCallback(async () => {
    // Already started or finished — nothing to do (silent).
    if (
      initializationRef.current.hasInitialized ||
      initializationRef.current.isInitializing
    ) {
      return;
    }

    // Can't start a session without a valid quiz and a signed-in user. Surface a
    // clear, non-retryable error instead of silently returning, which would leave
    // the page stuck on "Preparing your quiz..." forever.
    if (!quizId || !userId) {
      initializationRef.current.hasInitialized = true;
      setIsValidationError(true); // a retry can't conjure a user/quiz
      setError(
        !userId
          ? "You need to be signed in to play this quiz."
          : "This quiz could not be found."
      );
      return;
    }

    try {
      initializationRef.current.isInitializing = true;
      setError(null);
      setIsValidationError(false);
      setExistingActiveSession(null);

      const sessionData = await createSessionMutation.mutateAsync({
        data: { quizId, userId, shareToken },
      });

      activateSession(sessionData, 0);
    } catch (err: any) {
      // Check if the error is for an existing active session
      if (isActiveSessionError(err)) {
        // Dismiss the Axios interceptor's error notification — we handle this gracefully
        const notifications = useNotifications.getState().notifications;
        const latest = notifications[notifications.length - 1];
        if (latest) {
          useNotifications.getState().dismissNotification(latest.id);
        }

        // Find the in-progress session for this quiz so the resume/abandon screen can offer it
        try {
          const activeSummary = await findActiveSessionForQuiz({ userId, quizId });

          if (activeSummary && isPlayingSession(activeSummary.id)) {
            // This tab was playing it a moment ago: a reload, not a return. Carry straight on
            // into it (rememberPlayingSession) — the resume screen is for coming back.
            initializationRef.current.isInitializing = false;
            await resumeSession(activeSummary.id);
            return;
          }

          if (activeSummary) {
            // Fetch the full session DTO (with userAnswers, instant feedback flag, etc.)
            const fullSession = await getQuizSession({ sessionId: activeSummary.id });
            setExistingActiveSession(fullSession);
            // Don't set an error — the UI will show the resume/abandon screen
            return;
          }
        } catch {
          // If fetching sessions also fails, fall through to generic error
        }
      }

      setError(extractErrorMessage(err, "Failed to start quiz session"));

      if (err?.response?.status >= 400 && err?.response?.status < 500) {
        setIsValidationError(true);
      }
    } finally {
      initializationRef.current.isInitializing = false;
    }
  }, [quizId, userId, shareToken, retryCount, createSessionMutation, activateSession, resumeSession]);

  // --- Effect to Trigger Initialization ---
  useEffect(() => {
    if (
      !initializationRef.current.hasInitialized &&
      !initializationRef.current.isInitializing &&
      !error &&
      !existingActiveSession
    ) {
      initializeQuizSession();
    }
  }, [initializeQuizSession, error, existingActiveSession]);

  const handleAnswerSubmissionSuccess = useCallback(
    (answerResult: InstantFeedbackAnswerResult) => {
      const hasInstantFeedback = quizSession?.hasInstantFeedback ?? false;

      // Audio feedback: ding for a correct answer, buzz for anything else.
      audio.play(answerResult.status === AnswerStatus.Correct ? "correct" : "wrong");

      setCompletedAnswers((prev) => [...prev, answerResult]);

      // A what-happens-next answer brings its reveal, which plays on before the quiz moves on —
      // with or without feedback. The interface advances when it has played (quiz-interface).
      if (hasInstantFeedback || answerResult.revealUrl) {
        // Always show feedback first — for the last question, the "View Results"
        // button (or auto-advance) will navigate to results after the user sees it.
        setLastAnswerResult(answerResult);
      } else if (answerResult.isQuizComplete) {
        // replace: finishing is a one-way door. Pushing results on top of /play left the play
        // route one Back press away, where useQuizSession starts a NEW session on mount — so
        // "go back to look at the quiz list" silently began another attempt.
        navigate(`/quiz/results/${quizSession!.id}`, { replace: true });
      } else {
        fetchNextQuestion(quizSession!.id);
      }
    },
    [navigate, quizSession, fetchNextQuestion]
  );

  const handleRetry = useCallback(() => {
    setError(null);
    setIsValidationError(false);
    setExistingActiveSession(null);
    // Retrying after the first question failed: a countdown over the session being replaced would ask
    // for its question. The new session decides for itself.
    setCountsDown(false);
    setRetryCount((prev) => prev + 1);
  }, []);

  // --- Returned Values ---
  return {
    quizSession,
    currentQuestion,
    lastAnswerResult,
    currentQuestionNumber,
    error,
    retryCount,
    isValidationError,
    isInitialLoading,
    isInitializing,
    isFetchingNextQuestion: getNextQuestionMutation.isPending,
    completedAnswers,
    existingActiveSession,
    countsDown,
    beginQuiz,
    handleRetry,
    fetchNextQuestion,
    handleAnswerSubmissionSuccess,
    setLastAnswerResult,
    setCurrentQuestionNumber,
    handleResumeSession,
    handleAbandonAndRestart,
  };
};