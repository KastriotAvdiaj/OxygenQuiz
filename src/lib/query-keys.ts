import type { FilterQuery } from "@/lib/filtering";
import type { QuestionType } from "@/types/question-types";

// Central query-key factory (TkDodo pattern: https://tkdodo.eu/blog/effective-react-query-keys).
//
// Every question-related query key is built from these factories, so keys can never
// drift apart from the invalidations again. Mutations invalidate the broad roots
// (`questionKeys.all`, `myQuestionKeys.all`, `quizQuestionKeys.all`); TanStack Query's
// prefix matching then covers every list/detail variant nested under them.

/** Admin/search-scoped question queries — everything under ["questions", …]. */
export const questionKeys = {
  all: ["questions"] as const,
  search: (query: FilterQuery) => [...questionKeys.all, "search", query] as const,
  typedSearch: (scope: "all" | "mine" | "public", type: QuestionType, query: FilterQuery) =>
    [...questionKeys.all, "typed-search", scope, type, query] as const,
  detail: (questionId: number) =>
    [...questionKeys.all, "detail", questionId] as const,
  /** Under `all`, so any question edit re-asks whether the builder may edit in place. */
  editability: (quizId: number | null, ids: readonly number[]) =>
    [...questionKeys.all, "editability", quizId, ids] as const,
};

/** Current user's questions (user dashboard + profile total) — ["myQuestions", …]. */
export const myQuestionKeys = {
  all: ["myQuestions"] as const,
  total: () => [...myQuestionKeys.all, "total"] as const,
  list: (
    type: "multipleChoice" | "trueFalse" | "typeTheAnswer",
    params: object = {}
  ) => [...myQuestionKeys.all, type, params] as const,
};

/** Questions as they appear inside a quiz — ["quizQuestions", quizId]. */
export const quizQuestionKeys = {
  all: ["quizQuestions"] as const,
  byQuiz: (quizId: number) => [...quizQuestionKeys.all, quizId] as const,
};

/** Teacher access, Classes and hosted games (docs/quiz/classroom-plan.md) — ["classroom", …]. */
export const classroomKeys = {
  all: ["classroom"] as const,
  myTeacherAccess: () => [...classroomKeys.all, "teacher-access", "mine"] as const,
  teacherRequests: () => [...classroomKeys.all, "teacher-requests"] as const,
  classes: () => [...classroomKeys.all, "classes"] as const,
  hostedGames: () => [...classroomKeys.all, "hosted-games"] as const,
  hostedGame: (id: string) => [...classroomKeys.all, "hosted-games", id] as const,
};

/**
 * Played multiplayer matches (docs/quiz/multiplayer.md §7.6) — ["matches", …]. `lobby` is the
 * review inside an open lobby, refetched when the server says a match was recorded; `mine` is the
 * history page's Multiplayer tab.
 */
export const matchKeys = {
  all: ["matches"] as const,
  lobby: (roomCode: string) => [...matchKeys.all, "lobby", roomCode] as const,
  mine: (page: number, pageSize: number) => [...matchKeys.all, "mine", page, pageSize] as const,
  myStats: () => [...matchKeys.all, "my-stats"] as const,
};

/**
 * AI generations as jobs on the server (docs/quiz/ai-quiz-generation-flow.md §3c) — ["ai-job", …].
 * `active` is the one left behind, asked once per visit to the wizard; `recent` is the wizard's
 * "Recent generations" list. A finished generation invalidates `recent` alone: refetching `active`
 * would offer the page the job it has just collected.
 */
export const aiJobKeys = {
  all: ["ai-job"] as const,
  active: () => [...aiJobKeys.all, "active"] as const,
  recent: () => [...aiJobKeys.all, "recent"] as const,
};

/** Friends, requests and blocks (docs/auth/friends.md) — ["friends", …]. */
export const friendKeys = {
  all: ["friends"] as const,
  overview: () => [...friendKeys.all, "overview"] as const,
  profile: (userId: string) => [...friendKeys.all, "profile", userId] as const,
  // Not under `all`: asking someone refreshes that, and a search is limited to 60 an hour.
  search: (name: string) => ["friendSearch", name] as const,
};

/** Messages between friends (docs/auth/messages.md) — ["messages", …]. */
export const messageKeys = {
  all: ["messages"] as const,
  overview: () => [...messageKeys.all, "overview"] as const,
  with: (userId: string) => [...messageKeys.all, "with", userId] as const,
};

/** Free video libraries for Video questions (docs/media/free-video-sources.md) — ["freeVideos", …]. */
export const freeVideoKeys = {
  all: ["freeVideos"] as const,
  providers: () => [...freeVideoKeys.all, "providers"] as const,
  search: (provider: string, q: string) => [...freeVideoKeys.all, "search", provider, q] as const,
};

/** Video question video cuts, polled while they process (docs/media/video-cuts.md) — ["videoCuts", …]. */
export const videoCutKeys = {
  all: ["videoCuts"] as const,
  detail: (id: string) => [...videoCutKeys.all, id] as const,
};
