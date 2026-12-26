import { QuestionType, QuestionMediaType } from "@/types/question-types";
import type { QuizFormat } from "@/types/quiz-types";

// Enums from the backend
export enum AnswerStatus {
  NotAnswered = 'NotAnswered',
  Correct = 'Correct',
  Incorrect = 'Incorrect',
  TimedOut = 'TimedOut',
  Pending = 'Pending', // For questions that are yet to be graded/for non-instant feedback quizzes
}

export enum LiveQuizStatus {
  InProgress = 'InProgress',
  BetweenQuestions = 'BetweenQuestions',
  Completed = 'Completed',
}

export enum AbandonmentReason{
  UserInitialized = "UserInitialized",
  TimedOut = "TimedOut",
  SystemCleanup = "SystemCleanup",
}

export interface SessionGradingStatus {
  totalAnswers: number;
  gradedAnswers: number;
  isGradingComplete: boolean;
  percentageComplete:number;
}

// DTOs from the backend
export interface AnswerOption {
  id: number;
  text: string;
}

export interface CurrentQuestion {
  quizQuestionId: number;
  questionText: string;
  /** The question itself — what a report and "Show anyway" name (not the quiz-question row). */
  questionId?: number;
  // Optional image or clip (docs/media/media-pipeline.md). Null when the media is hidden by
  // moderation — the server never sends a hidden file's URL to a player.
  mediaUrl?: string | null;
  mediaType?: QuestionMediaType;
  mediaHidden?: boolean;
  /** Credit for an outside image, revealed by the ⓘ on it. */
  mediaCredit?: string | null;
  mediaCreditUrl?: string | null;
  options: AnswerOption[];
  timeLimitInSeconds: number;
  timeRemainingInSeconds: number;
  questionType: QuestionType;
  allowMultipleSelections?: boolean; // MC questions that accept more than one correct option
  explanation?: string; // Optional explanation for the correct answer
  instantFeedback?: boolean; // Whether to show instant feedback for this question
  /** Video question: the still behind the options. The lead-up is `mediaUrl`; the reveal is
   *  never here — it comes with the answer (`InstantFeedbackAnswerResult.revealUrl`). */
  stopFrameUrl?: string | null;
  /** Video question: how long the lead-up plays. The server starts the clock after it. */
  leadUpDurationMs?: number | null;
}


export interface InstantFeedbackAnswerResult {
  status: AnswerStatus;
  scoreAwarded: number;
  isQuizComplete: boolean;
  correctOptionId?: number;
  correctOptionIds?: number[]; // All correct options for multi-select MC questions
  correctAnswer?: string;
  acceptableAnswers?: string[];
  /** The author's "why". Sent with every instant-feedback result — right or wrong — when there is one. */
  explanation?: string | null;
  /**
   * Sent whenever `explanation` is: the longest the feedback screen may wait before
   * auto-advancing. It is the reading slack the session's deadline allows, so never exceed it.
   */
  readingAllowanceSeconds?: number | null;
  /** Video question: the video after its stop point. Sent with every answer to one — with or
   *  without instant feedback, since it is the question's content, not its verdict. */
  revealUrl?: string | null;
  timeSpentInSeconds: number;
}

export interface QuizState {
  status: LiveQuizStatus;
  activeQuestion: CurrentQuestion | null;
}

export interface UserAnswer {
  id: number;
  status: AnswerStatus;
  score: number;

  selectedOptionId: number | null; // For MC/T-F questions
  submittedAnswer: string | null;
  questionText: string;
  questionId?: number;
  mediaUrl?: string | null;
  mediaType?: QuestionMediaType;
  mediaHidden?: boolean;
  /** Credit for an outside image, revealed by the ⓘ on it. */
  mediaCredit?: string | null;
  mediaCreditUrl?: string | null;
  questionType: QuestionType; // matches backend enum
  timeLimitInSeconds: number;
  timeSpentInSeconds: number | null; // Calculated field
  // For MultipleChoice questions
  answerOptions?: AnswerOption[];

  // For TrueFalse questions
  correctAnswerBoolean?: boolean;

  // For TypeTheAnswer questions
  correctAnswerText?: string;
  acceptableAnswers?: string[];

  /** The author's "why". Null until results are revealed (see `resultsRevealed`), and when none was written. */
  explanation?: string | null;

  /** Video question: the stop frame, and the reveal — which, like the key, is null until
   *  results are revealed. */
  stopFrameUrl?: string | null;
  revealUrl?: string | null;
}

/** One unanswered question, reduced to what the resume catch-up walk reads. */
export interface PendingQuestion {
  quizQuestionId: number;
  timeLimitInSeconds: number;
}

/**
 * The still-running clock of an unfinished session — mirrors the backend's
 * SessionResumeStateDto. Present only while the session is unfinished.
 *
 * Everything needed to predict what `resolve-and-resume` would do right now, so the
 * "Session In Progress" screen can replay that catch-up locally instead of showing a
 * snapshot that was stale on arrival. See docs/quiz/session-resume-screen.md.
 */
export interface SessionResumeState {
  /** The server's clock when the response was built, for correcting device clock drift. */
  serverTimeUtc: string;
  /** The question in flight, if one was served. */
  currentQuizQuestionId: number | null;
  /** When it was served. Null means no clock is running. */
  currentQuestionStartTime: string | null;
  /** Every unanswered question of the session's pinned quiz version, in play order. */
  pendingQuestions: PendingQuestion[];
  /**
   * When the session stops being resumable at all — the server's own abandonment deadline.
   *
   * The catch-up walk is only the second half of what resume does; the abandonment check runs
   * before it, and a screen that models the walk alone will promise a resume the server has
   * already decided to refuse. Optional because only `GET /quizsessions/{id}` pays to compute
   * it: absent means "no abandonment knowledge", and the projection then behaves exactly as it
   * did before this field existed.
   */
  abandonmentDeadline?: string | null;
}

export interface QuizSession {
  id: string;
  quizId: number;
  quizTitle: string;
  /** A board play has no answers here; its results live at /associations/results/:id. */
  format: QuizFormat;
  userId: string;
  startTime: string; // ISO date string
  endTime: string | null; // ISO date string
  totalScore: number;
  isCompleted: boolean;
  /**
   * False while an unfinished session belongs to a quiz without instant feedback. Until then the
   * server withholds the verdict: `totalScore` and every answer's score are 0, Correct/Incorrect
   * read as Pending, and the answer key fields are null — so the network tab can't show results
   * the UI holds back until the end. See docs/quiz/quiz-grading.md.
   */
  resultsRevealed: boolean;
  userAnswers: UserAnswer[];

  abandonmentReason?: AbandonmentReason;
  abandonedAt?: string | null; // ISO date string

  hasInstantFeedback: boolean;
  /**
   * Every question is a Video question: the quiz plays full-screen. A mixed quiz keeps
   * the usual card layout (docs/quiz/what-happens-next-questions.md, "Full-screen").
   */
  allWhatHappensNext?: boolean;
  totalQuestions: number;
  quizDescription?: string;
  category: string;

  /** Null once the session is completed — there is nothing left to count down. */
  resumeState?: SessionResumeState | null;
}

export interface QuizSessionSummary {
  id: string;
  quizId: number;
  quizTitle: string;
  format: QuizFormat;
  /** Empty for a quiz with no category; absent from an API older than 2026-12-21. */
  category?: string;
  colorPaletteJson?: string | null;
  /** The icon picked for the category (`categoryIcon`); null when it comes from the name. */
  categoryIcon?: string | null;
  startTime: string;
  endTime: string | null;
  totalScore: number;
  totalQuestions: number;
  correctAnswers: number;
  isCompleted: boolean;
  duration: string | null;
  abandonmentReason?: AbandonmentReason;
  abandonedAt?: string | null;
}

/**
 * Aggregate play statistics for a user's profile — mirrors the backend's UserQuizStatsDto.
 * Guest sessions are excluded server-side; abandoned sessions count only toward
 * `quizzesAbandoned`. See docs/quiz/user-stats-history.md.
 */
export interface UserQuizStats {
  quizzesPlayed: number;
  distinctQuizzesPlayed: number;
  quizzesAbandoned: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  /** Correct / graded, in percent. */
  accuracyPercent: number;
  averageScore: number;
  bestScore: number;
  averageAnswerTimeSeconds: number;
  lastPlayedAt: string | null;
}

/**
 * Returned by the resolve-and-resume endpoint after the backend
 * catches up on any timed-out questions.
 */
export interface ResumeResult {
  session: QuizSession;
  activeQuestion: CurrentQuestion | null;
  questionNumber: number;
  isQuizComplete: boolean;
  skippedCount: number;
}