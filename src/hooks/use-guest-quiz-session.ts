/**
 * Drives a guest (no-account) singleplayer quiz attempt — see docs/auth/guest-play.md.
 *
 * Deliberately much simpler than `useQuizSession`: a guest only ever has one session, so there
 * is no resume-or-abandon choice to offer and no restart. The one session is either created here
 * or, when the route found it already started (`resumeSessionId` — a refresh, a dropped
 * connection), carried on with: the free try was spent when it started, so losing the page must
 * not lose the quiz. It exists as its own hook rather than a
 * branch inside `useQuizSession` so the authenticated flow's resume/abandon state machine never
 * has to reason about guests.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";

import {
  resumeGuestQuizSession,
  useCreateGuestQuizSession,
  useGetGuestNextQuestion,
} from "@/pages/Quiz/Sessions/api/guest-quiz-session";
import { QuizSession, CurrentQuestion, InstantFeedbackAnswerResult } from "@/types/quiz-session-types";
import { extractErrorMessage } from "./use-quiz-session";

interface UseGuestQuizSessionParams {
  quizId: number;
  /** The guest's already-started session, if the route found one. Read once, on mount. */
  resumeSessionId?: string | null;
}

export const useGuestQuizSession = ({ quizId, resumeSessionId }: UseGuestQuizSessionParams) => {
  const navigate = useNavigate();

  const [quizSession, setQuizSession] = useState<QuizSession | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<CurrentQuestion | null>(null);
  const [lastAnswerResult, setLastAnswerResult] = useState<InstantFeedbackAnswerResult | null>(null);
  // 0, not 1: the number is bumped when a question ARRIVES (fetchNextQuestion), so it counts
  // questions on screen rather than questions asked for.
  const [currentQuestionNumber, setCurrentQuestionNumber] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [completedAnswers, setCompletedAnswers] = useState<InstantFeedbackAnswerResult[]>([]);

  /** A new session, not a resumed one: it opens with a countdown, which calls `beginQuiz`. */
  const [countsDown, setCountsDown] = useState(false);

  const createSessionMutation = useCreateGuestQuizSession();
  const getNextQuestionMutation = useGetGuestNextQuestion();

  const hasInitialized = useRef(false);

  /** Nothing is cleared up front, and the number moves on arrival — see the long note on the
   *  same function in use-quiz-session.ts. */
  const fetchNextQuestion = useCallback(
    async (sessionId: string) => {
      setError(null);

      try {
        const questionData = await getNextQuestionMutation.mutateAsync({ sessionId });
        setLastAnswerResult(null);
        setCurrentQuestion(questionData);
        setCurrentQuestionNumber((prev) => prev + 1);
      } catch (err: any) {
        const message = extractErrorMessage(err);
        if (message.includes("completed") || message.includes("No more questions")) {
          navigate(`/quiz/results-guest/${sessionId}`, { replace: true });
          return;
        }
        setError(`Failed to load next question: ${message}`);
      }
    },
    [getNextQuestionMutation, navigate]
  );

  useEffect(() => {
    if (hasInitialized.current) return;

    // Guard an invalid quiz id (e.g. a non-numeric URL param → NaN) with a clear
    // error rather than silently leaving the page on "Preparing your quiz..." forever.
    if (!quizId) {
      hasInitialized.current = true;
      setError("This quiz could not be found.");
      return;
    }

    hasInitialized.current = true;

    // `mutateAsync`, not `mutate` + callbacks, and this is load-bearing rather than style
    // (same reason `useQuizSession` awaits its mutation). React Query only fires the
    // callbacks passed to `mutate` if the observer still has listeners when the request
    // settles — and StrictMode's mount → unmount → remount detaches it mid-flight. The
    // session then gets created on the server while nothing in React ever hears about it,
    // stranding the page on "Preparing your quiz..." with no error to show. A promise
    // doesn't care who is subscribed. See docs/auth/guest-play.md
    // § "Why this hook awaits its mutations".
    (async () => {
      if (resumeSessionId) {
        try {
          const result = await resumeGuestQuizSession({ sessionId: resumeSessionId });
          if (result.isQuizComplete) {
            navigate(`/quiz/results-guest/${result.session.id}`, { replace: true });
            return;
          }
          setQuizSession(result.session);
          if (result.activeQuestion) {
            setCurrentQuestion(result.activeQuestion);
            setCurrentQuestionNumber(result.questionNumber);
          } else {
            // One below: fetchNextQuestion bumps the number when the question arrives.
            setCurrentQuestionNumber(result.questionNumber - 1);
            await fetchNextQuestion(result.session.id);
          }
        } catch (err: any) {
          setError(extractErrorMessage(err, "Failed to continue your quiz"));
        }
        return;
      }

      try {
        const sessionData = await createSessionMutation.mutateAsync({ quizId });
        setQuizSession(sessionData);
        // The first question waits for the 3-2-1 (`beginQuiz`) — see activateSession in use-quiz-session.ts.
        if (sessionData.allWhatHappensNext) await fetchNextQuestion(sessionData.id);
        else setCountsDown(true);
      } catch (err: any) {
        setError(extractErrorMessage(err, "Failed to start guest quiz session"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizId]);

  const beginQuiz = useCallback(() => {
    if (quizSession) void fetchNextQuestion(quizSession.id);
  }, [quizSession, fetchNextQuestion]);

  const handleAnswerSubmissionSuccess = useCallback(
    (answerResult: InstantFeedbackAnswerResult) => {
      const hasInstantFeedback = quizSession?.hasInstantFeedback ?? false;
      setCompletedAnswers((prev) => [...prev, answerResult]);

      // A what-happens-next answer brings its reveal, which plays on before the quiz moves on —
      // with or without feedback. The interface advances when it has played (quiz-interface).
      if (hasInstantFeedback || answerResult.revealUrl) {
        setLastAnswerResult(answerResult);
      } else if (answerResult.isQuizComplete) {
        navigate(`/quiz/results-guest/${quizSession!.id}`, { replace: true });
      } else {
        fetchNextQuestion(quizSession!.id);
      }
    },
    [navigate, quizSession, fetchNextQuestion]
  );

  return {
    countsDown,
    beginQuiz,
    quizSession,
    currentQuestion,
    lastAnswerResult,
    currentQuestionNumber,
    error,
    completedAnswers,
    // @deprecated for gating the loading screen — see the note in use-quiz-session.ts.
    // GuestQuizPage gates on `!quizSession && !error` so the between-questions gap reaches
    // QuizInterface's own loader.
    isInitialLoading: !quizSession || (!currentQuestion && !error),
    isFetchingNextQuestion: getNextQuestionMutation.isPending,
    setCurrentQuestionNumber,
    fetchNextQuestion,
    handleAnswerSubmissionSuccess,
  };
};
