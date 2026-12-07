
using QuizAPI.ManyToManyTables;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.Models.Statistics.Questions;
using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;


namespace QuizAPI.Models
{
   

    /// <summary>
    /// Who can read a question on its own (docs/quiz/question-bank.md). Stored as an int, so the
    /// 2026-11-10 rename of <c>Global</c> to <see cref="Public"/> needed no migration; the API
    /// still accepts "Global" on input.
    /// </summary>
    public enum QuestionVisibility
    {
        Public = 0,
        Private = 1,
    }

    public enum QuestionType
    {
        MultipleChoice,
        TrueFalse,
        TypeTheAnswer,

        /// <summary>A short video stops; the player picks what happens next
        /// (<see cref="WhatHappensNextQuestion"/>, ADR 0048).</summary>
        WhatHappensNext,
    }

    public enum QuestionMediaType
    {
        None,
        Image,
        Audio,
        Video,
    }

    public abstract class QuestionBase
    {
        public int Id { get; set; }
        public string Text { get; set; } = string.Empty;

        /// <summary>
        /// The question's optional image or audio clip — for a <see cref="WhatHappensNextQuestion"/>,
        /// its video's lead-up (docs/media/media-pipeline.md). The only
        /// writer is <c>MediaAttachmentService</c>, which also sets <see cref="MediaUrl"/> and
        /// <see cref="MediaType"/> from it — a client sends an asset id, never a URL.
        /// </summary>
        public Guid? MediaAssetId { get; set; }

        [JsonIgnore]
        public QuizAPI.Models.Media.MediaAsset? MediaAsset { get; set; }

        /// <summary>
        /// Copy of the asset's URL, kept on the row so every read path — SQL projections, the
        /// in-memory play DTO, multiplayer rounds — gets it without a join. Written only together
        /// with <see cref="MediaAssetId"/>.
        /// </summary>
        public string? MediaUrl { get; set; }

        /// <summary>Which kind of media <see cref="MediaUrl"/> points to. None when there is no attachment.</summary>
        public QuestionMediaType MediaType { get; set; } = QuestionMediaType.None;

        /// <summary>The credit line of an image from Pexels or Wikimedia Commons, copied from the
        /// asset with <see cref="MediaUrl"/> (<c>MediaCredits.Line</c>). Null for the author's own.</summary>
        [System.ComponentModel.DataAnnotations.MaxLength(300)]
        public string? MediaCredit { get; set; }

        /// <summary>The image's page at its source, which the credit links to.</summary>
        [System.ComponentModel.DataAnnotations.MaxLength(500)]
        public string? MediaCreditUrl { get; set; }

        /// <summary>
        /// When this attachment was counted against its saver's daily media quota. Null when the
        /// asset was already in use elsewhere in the saver's content (a copy, a reused image),
        /// which costs nothing. docs/media/media-pipeline.md, "Quota counts what you save".
        /// </summary>
        public DateTime? MediaCountedAt { get; set; }

        /// <summary>
        /// Set when the media is hidden behind a cover pending review — automatically at 10
        /// distinct "inappropriate image or audio" reports, or by a moderator. Play DTOs then carry
        /// no URL; a signed-in player can still choose Show anyway. Cleared when a moderator rejects
        /// the reports. docs/media/moderation.md, "Hiding".
        /// </summary>
        public DateTime? MediaHiddenAt { get; set; }

        /// <summary>
        /// Optional "why" shown to a player after they answer. Null for every question written
        /// before it existed, and for any the author leaves blank. It reveals the answer, so it
        /// follows the answer key's serving rules — see <see cref="QuestionExplanation"/>.
        /// </summary>
        [MaxLength(QuestionExplanation.MaxLength)]
        public string? Explanation { get; set; }

        [Required]
        public QuestionVisibility Visibility { get; set; } = QuestionVisibility.Private;

        public int DifficultyId { get; set; }
        [JsonIgnore]
        public QuestionDifficulty Difficulty { get; set; }

        public int CategoryId { get; set; }
        [JsonIgnore]
        public QuestionCategory Category { get; set; }

        public int LanguageId { get; set; }
        [JsonIgnore]
        public QuestionLanguage Language { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        /// <summary>
        /// Deleted from the question bank, but kept: a deleted quiz or an older version of a quiz
        /// still points at it, and so do the answers played on it — removing the row would take
        /// people's results with it. Gone from the bank, its searches and its pickers
        /// (<c>QuestionRepository.WithRelations</c>); still there in history.
        /// A question nothing points at is deleted outright. docs/quiz/question-bank.md, "Deleting".
        /// </summary>
        public DateTime? DeletedAt { get; set; }

        public Guid UserId { get; set; }
        [JsonIgnore]
        public User User { get; set; }

        public QuestionStatistics? Statistics { get; set; }

        [Required]
        public QuestionType Type { get; set; }

        public ICollection<QuizQuestion> QuizQuestions { get; set; } = new List<QuizQuestion>();

        /// <summary>Reports on this question (docs/media/moderation.md) — for the question bank's
        /// <c>needsFixing</c> filter. Never serialised.</summary>
        [System.Text.Json.Serialization.JsonIgnore]
        public ICollection<QuizAPI.Models.Moderation.ContentReport> Reports { get; set; } = new List<QuizAPI.Models.Moderation.ContentReport>();

    }

    public class MultipleChoiceQuestion : QuestionBase
    {
        public MultipleChoiceQuestion()
        {
            Type = QuestionType.MultipleChoice;
        }

        public ICollection<AnswerOption> AnswerOptions { get; set; } = new List<AnswerOption>();

        public bool AllowMultipleSelections { get; set; } = false;
    }

    /// <summary>
    /// A video plays up to its stop point and freezes; the player picks which of four options
    /// happens next; then the rest of the video — the reveal — shows them. ADR 0048 and
    /// docs/quiz/what-happens-next-questions.md.
    ///
    /// <para><b>A multiple-choice question whose prompt is a video</b>, so it inherits the answer
    /// options and everything that serves, shuffles, grades and reviews them. That is the point:
    /// it keeps the Classic contract (served once, answered once, graded to a bool). It is never
    /// multi-select. Reads that mean "plain multiple choice" — the bank's typed search, the data
    /// export — filter on <see cref="QuestionBase.Type"/>, because TPH returns subclasses too.</para>
    ///
    /// <para><b>Its media fields are the lead-up</b> (<see cref="QuestionBase.MediaAssetId"/>,
    /// <see cref="QuestionMediaType.Video"/>); the reveal and the stop frame are copied beside them
    /// from the <see cref="VideoCut"/>. All of them are written only by <c>MediaAttachmentService</c>.
    /// While the cut is still processing they are all empty and the question isn't ready: a quiz
    /// containing it can't be published or played.</para>
    /// </summary>
    public class WhatHappensNextQuestion : MultipleChoiceQuestion
    {
        public WhatHappensNextQuestion()
        {
            Type = QuestionType.WhatHappensNext;
            AllowMultipleSelections = false;
        }

        /// <summary>The cut this question's video comes from. Required: a question without a video
        /// isn't one of these.</summary>
        public Guid? VideoCutId { get; set; }

        [JsonIgnore]
        public QuizAPI.Models.Media.VideoCut? VideoCut { get; set; }

        /// <summary>The part after the stop point. It shows the answer, so it is served like the
        /// answer key: only in the response to a submitted answer, and in the finished review.</summary>
        [MaxLength(500)]
        public string? RevealUrl { get; set; }

        /// <summary>The still at the stop point, shown behind the options.</summary>
        [MaxLength(500)]
        public string? StopFrameUrl { get; set; }

        /// <summary>How long the lead-up plays. The question's clock starts after it (and the split
        /// animation), so it is never on the player's time — see <c>WhatHappensNextTiming</c>.</summary>
        public int? LeadUpDurationMs { get; set; }

        /// <summary>The video is cut and attached. Until then the question can't be played.</summary>
        public bool IsVideoReady => MediaAssetId != null && RevealUrl != null && StopFrameUrl != null;
    }

    public class TrueFalseQuestion : QuestionBase
    {
        public TrueFalseQuestion()
        {
            Type = QuestionType.TrueFalse;
        }
        public bool CorrectAnswer { get; set; }
    }

    public class TypeTheAnswerQuestion : QuestionBase
    {
        public TypeTheAnswerQuestion()
        {
            Type = QuestionType.TypeTheAnswer;
        }

        public string CorrectAnswer { get; set; } = string.Empty;

        public bool IsCaseSensitive { get; set; } = false;

        public bool AllowPartialMatch { get; set; } = false;

        public List<string> AcceptableAnswers { get; set; } = new List<string>();
    }

}
