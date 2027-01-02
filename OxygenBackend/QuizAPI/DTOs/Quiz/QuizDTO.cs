using QuizAPI.DTOs.Question;
using QuizAPI.DTOs.User;
using QuizAPI.ManyToManyTables;
using System.ComponentModel.DataAnnotations;

namespace QuizAPI.DTOs.Quiz
{
        public class QuizCM
        {
            [Required]
            [MaxLength(255)]
            public string Title { get; set; } = string.Empty;

            [MaxLength(1000)]
            public string? Description { get; set; }

            [Required]
            public int CategoryId { get; set; }

            [Required]
            public int LanguageId { get; set; }

            /// <summary>
            /// Ignored on create: <c>QuizService</c> derives a Classic quiz's time as the sum of its
            /// questions' limits, and the catalogue shows that as the quiz's duration. (A comment
            /// here used to call this "the overall time limit for the quiz"; nothing enforces one.)
            /// </summary>
            [Range(0, 2000)]
            public int? TimeLimitInSeconds { get; set; } = 0;

            public bool ShowFeedbackImmediately { get; set; } = false;

            /// <summary>Draft / Unlisted / Public (see <see cref="Models.Quiz.QuizStatus"/>).</summary>
            public string Status { get; set; } = nameof(Models.Quiz.QuizStatus.Draft);


            [Required]
            public int DifficultyId { get; set; }

            public bool ShuffleQuestions { get; set; } = false;
            /// <summary>The cover image: an image asset from <c>POST /api/media</c>, or null for none. The
            /// server copies its URL into <c>ImageUrl</c>; a URL can't be sent. docs/media/media-pipeline.md.</summary>
            public Guid? CoverAssetId { get; set; }


        [Required]
            public ICollection<QuizQuestionCM> Questions { get; set; } = new List<QuizQuestionCM>();
        }

    public class QuizSummaryDTO
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string? Description{ get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty; 
        public string Difficulty { get; set; } = string.Empty; 
        public string Language { get; set; } = string.Empty;
        public string? ImageUrl { get; set; }
        public int TimeLimitInSeconds { get; set; }

        public string Status { get; set; } = string.Empty;
        /// <summary>In the main catalogue (docs/media/moderation.md).</summary>
        public bool IsPicked { get; set; }
        /// <summary>Made by staff — a picked house quiz shows no badge.</summary>
        public bool IsHouse { get; set; }
        /// <summary>Under a moderation hold — out of the catalogue; the owner sees "Under review".</summary>
        public bool ModerationHeld { get; set; }

        /// <summary>"Classic" or "Associations" (see <see cref="Models.Quiz.QuizFormat"/>).</summary>
        public string Format { get; set; } = nameof(Models.Quiz.QuizFormat.Classic);
        public DateTime CreatedAt { get; set; }
        public int QuestionCount { get; set; }

        /// <summary>Has a Video question — played solo only, for now (ADR 0048).</summary>
        public bool HasWhatHappensNext { get; set; }
        public string User { get; set; } = string.Empty;
        public string? UserProfileImageUrl { get; set; }

        public string? ColorPaletteJson { get; set; }

        public bool Gradient {  get; set; } = false;

        /// <summary>The icon picked for the category, by key; null when the app picks it from the name.</summary>
        public string? CategoryIcon { get; set; }

        // Soft-delete timestamp. Null = live. Only ever non-null in admin (includeDeleted) reads;
        // the frontend uses it to badge a row as deleted.
        public DateTime? DeletedAt { get; set; }

        /// <summary>The caller has finished this quiz. Only the public catalogue's search fills it
        /// (docs/quiz/quiz-card.md, "Played and New"); false for a guest.</summary>
        public bool Played { get; set; }
    }
    public class QuizDTO
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string? Description { get; set; }
       public UserBasicDTO User { get; set; }

       public QuestionCategoryDTO Category { get; set; } = new();

        public QuestionLanguageDTO Language { get; set; } = new();

        public QuestionDifficultyDTO Difficulty { get; set; } = new();

        public int TimeLimitInSeconds { get; set; }
        public bool ShowFeedbackImmediately { get; set; }

        public string Status { get; set; } = string.Empty;

        /// <summary>"Classic" or "Associations" (see <see cref="Models.Quiz.QuizFormat"/>).</summary>
        public string Format { get; set; } = nameof(Models.Quiz.QuizFormat.Classic);

        /// <summary>
        /// The Unlisted share-link token. Only ever populated on the owner's own detail read so the
        /// owner can copy the link; null for everyone else and for Public/Draft quizzes.
        /// </summary>
        public string? ShareToken { get; set; }

        public bool ShuffleQuestions { get; set; }
        public DateTime CreatedAt { get; set; }
        public int Version { get; set; }

        public string? ImageUrl { get; set; }
        /// <summary>The cover's credit when it came from Pexels or Wikimedia Commons.</summary>
        public string? CoverCredit { get; set; }
        public string? CoverCreditUrl { get; set; }

        /// <summary>The cover's asset, for the edit form to send back unchanged.</summary>
        public Guid? CoverAssetId { get; set; }

        /// <summary>In the main catalogue (docs/media/moderation.md).</summary>
        public bool IsPicked { get; set; }
        /// <summary>Made by staff — a picked house quiz shows no badge.</summary>
        public bool IsHouse { get; set; }
        /// <summary>Under a moderation hold. Only the owner and admins can read a held quiz at all.</summary>
        public bool ModerationHeld { get; set; }

        public int QuestionCount { get; set; }

        /// <summary>Has a Video question — played solo only, for now (ADR 0048).</summary>
        public bool HasWhatHappensNext { get; set; }
        /*public List<QuizQuestionDTO> Questions { get; set; } = new List<QuizQuestionDTO>();*/
    }

    /// <summary>
    /// What a shared link's preview card shows (GET /api/quiz/shared/{token}/preview): the fields a
    /// chat app's link preview needs and nothing else — no questions, no owner id, no token. Read
    /// anonymously by the frontend Worker, which writes them into the page's Open Graph tags.
    /// </summary>
    public class SharedQuizPreviewDTO
    {
        public string Title { get; set; } = string.Empty;
        public string? Description { get; set; }
        public string? ImageUrl { get; set; }
        public string Category { get; set; } = string.Empty;
        public string Format { get; set; } = string.Empty;
        public int QuestionCount { get; set; }
    }

    public class QuizListingDTO
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string? Description { get; set; }
        public string Category { get; set; } = string.Empty;
        public string? ColorPaletteJson { get; set; }
        public bool Gradient { get; set; }
        /// <summary>The icon picked for the category, by key; null when the app picks it from the name.</summary>
        public string? CategoryIcon { get; set; }
        public string Difficulty { get; set; } = string.Empty;
        public string Language { get; set; } = string.Empty;
        public int QuestionCount { get; set; }

        /// <summary>Has a Video question — played solo only, for now (ADR 0048).</summary>
        public bool HasWhatHappensNext { get; set; }
        public int TimeLimitInSeconds { get; set; }
        public string Author { get; set; } = string.Empty;
        public string? ImageUrl { get; set; }
        /// <summary>The cover's credit when it came from Pexels or Wikimedia Commons.</summary>
        public string? CoverCredit { get; set; }
        public string? CoverCreditUrl { get; set; }
        public string Format { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
        /// <summary>The Worker serves a community quiz's listing <c>noindex</c>.</summary>
        public bool IsPicked { get; set; }
        public bool IsHouse { get; set; }
    }

    public class QuizListingEntryDTO
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public DateTime UpdatedAt { get; set; }
    }

    public class QuizUM
    {
        [Required] 
        public int Id { get; set; }

        [Required]
        [MaxLength(255)]
        public string Title { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string? Description { get; set; }

        [Required]
        public int CategoryId { get; set; }

        [Required]
        public int LanguageId { get; set; }

        [Required]
        public int DifficultyId { get; set; }

        /// <summary>Draft / Unlisted / Public (see <see cref="Models.Quiz.QuizStatus"/>).</summary>
        public string Status { get; set; } = nameof(Models.Quiz.QuizStatus.Draft);
        /// <summary>The cover image: an image asset from <c>POST /api/media</c>, or null for none. The
        /// server copies its URL into <c>ImageUrl</c>; a URL can't be sent. docs/media/media-pipeline.md.</summary>
        public Guid? CoverAssetId { get; set; }


        public int? TimeLimitInSeconds { get; set; }
        public bool ShowFeedbackImmediately { get; set; }
        public bool ShuffleQuestions { get; set; }

        public ICollection<QuizQuestionUM> Questions { get; set; } = new List<QuizQuestionUM>();

        [Required]
        public int Version { get; set; }

    }

    /// <summary>Body for PATCH /api/quiz/{id}/status. Status is Draft / Unlisted / Public.</summary>
    public class SetQuizStatusRequest
    {
        [Required]
        public string Status { get; set; } = string.Empty;
    }

    /// <summary>Response for POST /api/quiz/{id}/share-link.</summary>
    public class ShareLinkResponse
    {
        public string ShareToken { get; set; } = string.Empty;
    }

}
