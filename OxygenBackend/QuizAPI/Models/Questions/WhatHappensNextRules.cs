using QuizAPI.Exceptions;

namespace QuizAPI.Models
{
    /// <summary>
    /// What makes a what-happens-next question well formed, and when its clock starts.
    /// docs/quiz/what-happens-next-questions.md.
    /// </summary>
    public static class WhatHappensNextRules
    {
        /// <summary>The screen splits into four panels — one per option.</summary>
        public const int OptionCount = 4;

        /// <summary>
        /// The 3-2-1 before the clip plays. Mirrored by <c>COUNTDOWN_MS</c> in
        /// <c>src/features/what-happens-next/timing.ts</c>.
        /// </summary>
        public const int CountdownMs = 3000;

        /// <summary>
        /// From the stop point to the clock: the freeze (a ⏸), the question popping up in the middle
        /// under it and floating to the top, then the four options popping up one by one. Mirrored by
        /// <c>SPLIT_MS</c> in <c>src/features/what-happens-next/timing.ts</c>, which plays it; the
        /// server uses it so the timer starts when the last option has landed, not before.
        /// (1200 until 2026-12-02, when the question's entrance was added; 2600 for the rest of that
        /// day, until the entrance was slowed down.)
        /// </summary>
        public const int SplitAnimationMs = 4200;

        /// <summary>Why a quiz with an unready video can't be published or played.</summary>
        public const string NotReadyMessage =
            "A video in this quiz is still being prepared, or couldn't be. Wait for it, or upload it again, then try once more.";

        /// <summary>Why a lobby can't play a quiz containing one (docs/deployment/known-issues.md).</summary>
        public const string SoloOnlyMessage = "What happens next? questions are solo-only for now.";

        /// <summary>Four options, each with text, exactly one correct. Mirrored by the editor's zod
        /// schema (<c>whatHappensNextSchema</c>); this is the gate.</summary>
        public static void ValidateOptions(IEnumerable<(string? Text, bool IsCorrect)> options)
        {
            var list = options.ToList();
            if (list.Count != OptionCount)
                throw new AppValidationException($"A What happens next? question has exactly {OptionCount} options.");
            if (list.Any(o => string.IsNullOrWhiteSpace(o.Text)))
                throw new AppValidationException("Every option needs some text.");
            if (list.Count(o => o.IsCorrect) != 1)
                throw new AppValidationException("Exactly one option is what really happens.");
        }

        /// <summary>
        /// How long after the question is served its clock starts: the countdown, the lead-up and the
        /// options' entrance come first, and none of them is the player's time. Zero for every other type. The session
        /// stores the question's start this far in the future (<c>CurrentQuestionStartTime</c>), so
        /// every elapsed-time calculation downstream is unchanged.
        /// </summary>
        public static TimeSpan PromptLeadIn(QuestionBase question) =>
            PromptLeadIn((question as WhatHappensNextQuestion)?.LeadUpDurationMs);

        /// <summary>The same, from the stored lead-up length alone (null: not a video question).</summary>
        public static TimeSpan PromptLeadIn(int? leadUpDurationMs) =>
            leadUpDurationMs is int ms ? TimeSpan.FromMilliseconds(CountdownMs + ms + SplitAnimationMs) : TimeSpan.Zero;
    }
}
