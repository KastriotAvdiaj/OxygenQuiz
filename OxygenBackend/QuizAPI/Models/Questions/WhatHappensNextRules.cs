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
        /// How long the player's screen takes to split into its four panels once the lead-up has
        /// stopped. Mirrored by <c>SPLIT_MS</c> in <c>src/features/what-happens-next/timing.ts</c>,
        /// which plays the animation; the server uses it so the timer starts when the fourth panel
        /// has landed, not before.
        /// </summary>
        public const int SplitAnimationMs = 1200;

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
        /// How long after the question is served its clock starts: the lead-up plays and the screen
        /// splits first, and neither is the player's time. Zero for every other type. The session
        /// stores the question's start this far in the future (<c>CurrentQuestionStartTime</c>), so
        /// every elapsed-time calculation downstream is unchanged.
        /// </summary>
        public static TimeSpan PromptLeadIn(QuestionBase question) =>
            PromptLeadIn((question as WhatHappensNextQuestion)?.LeadUpDurationMs);

        /// <summary>The same, from the stored lead-up length alone (null: not a video question).</summary>
        public static TimeSpan PromptLeadIn(int? leadUpDurationMs) =>
            leadUpDurationMs is int ms ? TimeSpan.FromMilliseconds(ms + SplitAnimationMs) : TimeSpan.Zero;
    }
}
