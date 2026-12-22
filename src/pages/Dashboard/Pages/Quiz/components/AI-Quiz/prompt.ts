/**
 * Client-side limits for the AI quiz flow.
 *
 * **The prompt text is no longer built here.** It lives in `AiPromptBuilder.cs` and is
 * fetched via `POST /api/quiz/ai-prompt` (see `api/generate-ai-quiz.ts`), so in-app
 * generation and the copy-paste fallback are guaranteed to send the same instructions.
 * `buildPrompt` used to live in this file and was deleted when that endpoint landed —
 * two hand-maintained copies of a tuned prompt drift silently, and the drift is invisible
 * because both copies keep working. See docs/quiz/ai-quiz-generation-plan.md §5.1.
 *
 * What remains is the numbers the UI needs in order to clamp inputs before sending them.
 * They are mirrored by `AiOptions` on the server, which is the actual gate — these exist
 * for fast feedback, not enforcement.
 */
export const AI_QUESTION_LIMITS = {
  minQuestions: 1,
  maxQuestions: 30,
  minTimeLimit: 5,
  maxTimeLimit: 300,
  /** The topic's limit. Mirrors `AiGenerateCM.Topic` and `Ai:MaxTopicChars`, which refuse and cut. */
  maxTopicChars: 200,
  /**
   * Source mode's material limit, pasted or uploaded. Mirrors `Ai:MaxSourceChars`, which is
   * the gate: the server cuts anything longer. The material box stops typing here and counts
   * towards it, so the cut is never a surprise.
   */
  maxSourceChars: 40_000,
  /**
   * Ceiling for in-app generation, mirroring `Ai:MaxQuestionsPerGeneration`. Lower than
   * `maxQuestions` on purpose: one call asking for 30 degrades in quality and risks the
   * proxy timeout, while the copy-paste path has neither problem because the user's own
   * model handles it. See docs/quiz/ai-quiz-generation-plan.md §6.4.
   */
  maxGeneratedQuestions: 15,
} as const;

/**
 * What the details form's question-count stepper starts at.
 *
 * Five, not ten. The wizard's promise is that you review every question before it saves, and
 * ten is where that review starts feeling like work — a first run should end in a quiz, not in
 * abandoning a half-checked draft. Adding more is two taps on the stepper.
 */
export const DEFAULT_QUESTION_COUNT = 5;
