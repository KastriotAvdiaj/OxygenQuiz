using QuizAPI.DTOs.User;
using QuizAPI.Models;
using System.Text.Json.Serialization;

namespace QuizAPI.DTOs.Question
{
    // CM = Create Model, for creating the question

    // This worked for getting specific types of questions in the quiz questions service method.
    [JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
    [JsonDerivedType(typeof(MultipleChoiceQuestionDTO), typeDiscriminator: "MultipleChoice")]
    [JsonDerivedType(typeof(TrueFalseQuestionDTO), typeDiscriminator: "TrueFalse")]
    [JsonDerivedType(typeof(TypeTheAnswerQuestionDTO), typeDiscriminator: "TypeTheAnswer")]
    [JsonDerivedType(typeof(WhatHappensNextQuestionDTO), typeDiscriminator: "WhatHappensNext")]
    public class QuestionBaseDTO
    {
        public int Id { get; set; }
        public string Text { get; set; } = string.Empty;
        public QuestionDifficultyDTO Difficulty { get; set; }
        public QuestionCategoryDTO Category { get; set; }
        public QuestionLanguageDTO Language { get; set; }
        public UserBasicDTO User { get; set; }
        public DateTime CreatedAt { get; set; }
        /// <summary>The attached image or audio clip, for an editor to send back on update.</summary>
        public Guid? MediaAssetId { get; set; }
        public string? MediaUrl { get; set; }
        public string MediaType { get; set; } = "None";
        /// <summary>Credit for an image from Pexels or Wikimedia Commons; null for the author's own.</summary>
        public string? MediaCredit { get; set; }
        public string? MediaCreditUrl { get; set; }
        /// <summary>Hidden behind a moderation cover pending review (docs/media/moderation.md).</summary>
        public bool MediaHidden { get; set; }
        public string? Explanation { get; set; }
        public string Visibility { get; set; }
        public string Type { get; set; }
    }

    public class MultipleChoiceQuestionDTO : QuestionBaseDTO
    {
        public List<AnswerOptionDTO> AnswerOptions { get; set; } = new List<AnswerOptionDTO>();
        public bool AllowMultipleSelections { get; set; }
    }

    /// <summary>
    /// A what-happens-next question as its editor and the bank see it. <c>MediaUrl</c> is the
    /// lead-up; the reveal is here too, as the answer options' <c>IsCorrect</c> are — this is the
    /// authoring view, not the play payload (which withholds both). ADR 0048.
    /// </summary>
    public class WhatHappensNextQuestionDTO : MultipleChoiceQuestionDTO
    {
        public Guid? VideoCutId { get; set; }

        /// <summary><c>Processing</c>, <c>Ready</c> or <c>Failed</c> — the question plays only when Ready.</summary>
        public string VideoStatus { get; set; } = "Processing";
        public string? VideoError { get; set; }

        public int StartMs { get; set; }
        public int StopMs { get; set; }
        public int EndMs { get; set; }

        public string? RevealUrl { get; set; }
        public string? StopFrameUrl { get; set; }
        public int? LeadUpDurationMs { get; set; }
    }

    public class TrueFalseQuestionDTO : QuestionBaseDTO
    {
        public bool CorrectAnswer { get; set; }
    }

    public class TypeTheAnswerQuestionDTO : QuestionBaseDTO
    {
        public string CorrectAnswer { get; set; } = string.Empty;
        public bool IsCaseSensitive { get; set; }
        public bool AllowPartialMatch { get; set; }
        public List<string> AcceptableAnswers { get; set; } = new List<string>();
    }

    // Creation Models (CMs)
    public class QuestionBaseCM
    {
        public string Text { get; set; } = string.Empty;

        /// <summary>
        /// An asset from <c>POST /api/media</c>, or null for none. The server copies its URL and kind
        /// onto the question; there is no way to send a URL. docs/media/media-pipeline.md.
        /// </summary>
        public Guid? MediaAssetId { get; set; }
        /// <summary>Optional. Trimmed, blank → null, capped by <see cref="Models.QuestionExplanation"/>.</summary>
        public string? Explanation { get; set; }
        public int DifficultyId { get; set; }
        public int CategoryId { get; set; }
        public int LanguageId { get; set; }
        /// <summary>"Public" (staff only; "Global" also accepted) or "Private"; anything else is Private. docs/quiz/question-bank.md.</summary>
        public string? Visibility { get; set; }
    }

    public class MultipleChoiceQuestionCM : QuestionBaseCM
    {
        public List<AnswerOptionCM> AnswerOptions { get; set; } = new List<AnswerOptionCM>();
        public bool AllowMultipleSelections { get; set; }
    }

    /// <summary>
    /// Four options, one correct, and a video cut from <c>POST /api/media/video-cuts</c>. Its
    /// inherited <c>MediaAssetId</c> is ignored: a cut's parts are attached by the cut, never as a
    /// loose file. The cut may still be processing — the question is then saved and waits.
    /// </summary>
    public class WhatHappensNextQuestionCM : QuestionBaseCM
    {
        public List<AnswerOptionCM> AnswerOptions { get; set; } = new List<AnswerOptionCM>();
        public Guid VideoCutId { get; set; }
    }

    public class TrueFalseQuestionCM : QuestionBaseCM
    {
        public bool CorrectAnswer { get; set; }
    }

    public class TypeTheAnswerQuestionCM : QuestionBaseCM
    {
        public string CorrectAnswer { get; set; } = string.Empty;
        public bool IsCaseSensitive { get; set; }
        public bool AllowPartialMatch { get; set; }
        public List<string> AcceptableAnswers { get; set; } = new List<string>();
    }

    // Update Models (UMs)
    public class QuestionBaseUM
    {
        public int Id { get; set; }
        public string Text { get; set; } = string.Empty;
        /// <summary>
        /// An asset from <c>POST /api/media</c>, or null for none. The server copies its URL and kind
        /// onto the question; there is no way to send a URL. docs/media/media-pipeline.md.
        /// </summary>
        public Guid? MediaAssetId { get; set; }
        /// <summary>Optional. Trimmed, blank → null, capped by <see cref="Models.QuestionExplanation"/>.</summary>
        public string? Explanation { get; set; }
        public int DifficultyId { get; set; }
        public int CategoryId { get; set; }
        public int LanguageId { get; set; }
        public string Visibility { get; set; }
    }

    public class MultipleChoiceQuestionUM : QuestionBaseUM
    {
        public List<AnswerOptionUM> AnswerOptions { get; set; } = new List<AnswerOptionUM>();
        public bool AllowMultipleSelections { get; set; }
    }

    public class WhatHappensNextQuestionUM : QuestionBaseUM
    {
        public List<AnswerOptionUM> AnswerOptions { get; set; } = new List<AnswerOptionUM>();
        public Guid VideoCutId { get; set; }
    }

    public class TrueFalseQuestionUM : QuestionBaseUM
    {
        public bool CorrectAnswer { get; set; }
    }

    public class TypeTheAnswerQuestionUM : QuestionBaseUM
    {
        public string CorrectAnswer { get; set; } = string.Empty;
        public bool IsCaseSensitive { get; set; }
        public bool AllowPartialMatch { get; set; }
        public List<string> AcceptableAnswers { get; set; } = new List<string>();
    }
   

    public class IndividualQuestionDTO {
    
            public int ID { get; set; }

            public string Text { get; set; } = string.Empty;

            public int DifficultyId { get; set; }
            public string Difficulty { get; set; }

            public int CategoryId { get; set; }

            public string Category { get; set; }

            public int LanguageId { get; set; }

            public string Language { get; set; }

            public string Visibility  { get; set; }

            public Guid UserId { get; set; }

            public DateTime CreatedAt { get; set; }

            public UserBasicDTO User { get; set; }
            public List<AnswerOptionDTO> AnswerOptions { get; set; }

        }


    public class AnswerOptionCM
    {
        public string Text { get; set; } = string.Empty;
        public bool IsCorrect { get; set; }
    }

    public class AnswerOptionUM
    {
        public int? Id { get; set; }
        public string Text { get; set; } = string.Empty;
        public bool IsCorrect { get; set; }
    }

    public class AnswerOptionDTO
    {
        public int ID { get; set; }
        public string Text { get; set; } = string.Empty;
        public bool IsCorrect { get; set; }
    }

    public class AnswerOptionForQuizPlaying
    {
        public int ID { get; set; }

        public string Text { get; set; } = string.Empty;
    }

    /// <summary>
    /// Where a question is used (GET /api/questions/{id}/usage) — what decides whether it can be
    /// deleted, and the answer to "it says it's in a quiz — which one?". docs/quiz/question-bank.md,
    /// "Deleting".
    /// </summary>
    public sealed class QuestionUsageDTO
    {
        /// <summary>Quizzes it is in now (current version, not deleted) that the caller may see.</summary>
        public List<QuestionUsageQuizDTO> Quizzes { get; set; } = new();
        /// <summary>Quizzes it is in now that belong to someone else and aren't public — counted, not named.</summary>
        public int OtherQuizzes { get; set; }
        /// <summary>Deleted quizzes, and quizzes that dropped it in a later version: history, which
        /// keeps the question alive but doesn't stop it being deleted from the bank.</summary>
        public int DeletedQuizzes { get; set; }
        public int OlderVersions { get; set; }
        /// <summary>Not in any quiz now: it can be deleted.</summary>
        public bool CanDelete { get; set; }
        /// <summary>Deleting it keeps it for history (results still show it) rather than removing it.</summary>
        public bool KeptForHistory { get; set; }
    }

    public sealed class QuestionUsageQuizDTO
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public bool IsYours { get; set; }
        /// <summary>The author, when it isn't the caller.</summary>
        public string? Author { get; set; }
    }
}
