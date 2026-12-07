using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using QuizAPI.ManyToManyTables;

namespace QuizAPI.Models.Quiz
{

    /// <summary>
    /// A quiz's single source of truth for who can reach it. Replaces the former
    /// Visibility / IsPublished / IsActive trio (see docs/quiz/quiz-visibility.md).
    /// </summary>
    public enum QuizStatus
    {
        /// <summary>Work in progress — only the owner (and admins) can see or play it.</summary>
        Draft,

        /// <summary>
        /// Published but not discoverable. Playable only by someone holding the quiz's
        /// <see cref="Quiz.ShareToken"/> link or invited into a lobby hosting it.
        /// </summary>
        Unlisted,

        /// <summary>Published and discoverable in the public catalogue; anyone can play.</summary>
        Public
    }

    public class Quiz
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int Id { get; set; }

        [Required]
        [MaxLength(255)]
        public string Title { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string? Description { get; set; }


        [Required]
        public Guid UserId { get; set; } 

        
        [ForeignKey(nameof(UserId))]
        [JsonIgnore]
        public User User { get; set; }

        public int CategoryId { get; set; }

        [JsonIgnore]
        [ForeignKey(nameof(CategoryId))]
        public QuestionCategory Category { get; set; }

        public int LanguageId { get; set; }

        /// <summary>
        /// The cover image's URL, copied from <see cref="CoverAsset"/> by
        /// <c>MediaAttachmentService</c> — the only writer. Kept on the row (and named ImageUrl on
        /// the wire) so the catalogue, listings and link previews read it without a join.
        /// </summary>
        public string? ImageUrl { get; set; }

        /// <summary>The cover's credit line when it came from Pexels or Wikimedia Commons, copied with
        /// <see cref="ImageUrl"/>. Null for the author's own image.</summary>
        [System.ComponentModel.DataAnnotations.MaxLength(300)]
        public string? CoverCredit { get; set; }

        /// <summary>The cover's page at its source, which the credit links to.</summary>
        [System.ComponentModel.DataAnnotations.MaxLength(500)]
        public string? CoverCreditUrl { get; set; }

        /// <summary>The cover image (docs/media/media-pipeline.md). Images only.</summary>
        public Guid? CoverAssetId { get; set; }

        [JsonIgnore]
        public QuizAPI.Models.Media.MediaAsset? CoverAsset { get; set; }

        /// <summary>When the cover was counted against the saver's daily media quota; null when it
        /// cost nothing (the asset was already in use in their content).</summary>
        public DateTime? CoverCountedAt { get; set; }

        /// <summary>
        /// A moderation hold: the quiz leaves the catalogue and can't be played by anyone but its
        /// owner, who sees an "Under review" banner. Separate from <see cref="Status"/> on purpose —
        /// a hold the owner could lift by republishing would be no hold. Enforced at each entry point
        /// like visibility (ADR 0019; docs/media/moderation.md, "Hiding").
        /// </summary>
        public DateTime? ModerationHeldAt { get; set; }

        /// <summary>
        /// The hold a <i>Mark as fixed</i> just lifted (its <see cref="ModerationHeldAt"/>), kept so an
        /// undo can put it back exactly — the release rule compares hold times. Cleared by any
        /// moderator hold or release. docs/media/moderation.md §4, "Needs fixing".
        /// </summary>
        public DateTime? FixReleasedHoldAt { get; set; }

        /// <summary>
        /// In the main catalogue. Quizzes by staff or a <c>quiz:autopick</c> holder are picked when
        /// created; any other is picked by an admin (<c>quiz:pick</c>), and leaves again when someone
        /// without autopick edits it (<see cref="QuizAPI.Common.QuizHouse"/>). Only picked quizzes are
        /// in the sitemap; a community quiz's listing page is <c>noindex</c>.
        /// docs/media/moderation.md, "Picked and community quizzes".
        /// </summary>
        public bool IsPicked { get; set; }

        public DateTime? PickedAt { get; set; }

        /// <summary>
        /// Made by staff (an Admin or SuperAdmin at creation). A picked house quiz carries no badge;
        /// a picked community quiz shows "Oxygen Pick". Stamped once — a later role change doesn't
        /// turn someone's old quizzes into house quizzes.
        /// </summary>
        public bool IsHouse { get; set; }


        [JsonIgnore]
        [ForeignKey(nameof(LanguageId))]
        public QuestionLanguage Language { get; set; }

        [MinLength(0), MaxLength(2000)]
        public int? TimeLimitInSeconds { get; set; } = 0; 

        public bool ShowFeedbackImmediately { get; set; } = false;

        public int DifficultyId { get; set; }

        [JsonIgnore]
        [ForeignKey(nameof(DifficultyId))]
        public QuestionDifficulty Difficulty { get; set; }

        [Required]
        public bool ShuffleQuestions { get; set; } = false;

        [Required]
        public QuizStatus Status { get; set; } = QuizStatus.Draft;

        /// <summary>
        /// Which kind of game this quiz is. Set at creation and never changed — see
        /// <see cref="QuizFormat"/> and docs/adr/0018-quiz-formats-are-separate-verticals.md.
        /// </summary>
        [Required]
        public QuizFormat Format { get; set; } = QuizFormat.Classic;

        /// <summary>
        /// Unguessable token that grants play access to an <see cref="QuizStatus.Unlisted"/> quiz.
        /// Null until the owner generates a share link; cleared has no effect on Public/Draft quizzes.
        /// Unique when present (filtered index in <see cref="Data.ApplicationDbContext"/>).
        /// </summary>
        [MaxLength(64)]
        public string? ShareToken { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        /// <summary>
        /// When anything a quiz shows or plays last changed — the sitemap's <c>&lt;lastmod&gt;</c>.
        /// Bumped by a quiz update, a status change, an Associations board save, and an edit to any
        /// question live in the quiz (<c>IQuestionRepository.TouchQuizzesContainingAsync</c>).
        /// Rows from before the column existed were backfilled from <see cref="CreatedAt"/>.
        /// docs/quiz/quiz-listing.md, "Quiz.UpdatedAt".
        /// </summary>
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;


        public int Version { get; set; } = 1;

        /// <summary>
        /// Soft-delete marker. Null = live. When set, the quiz is hidden from every query by the
        /// global query filter (see ApplicationDbContext) while its played sessions / user answers
        /// stay intact. Admins can still surface these rows via IgnoreQueryFilters.
        /// </summary>
        public DateTime? DeletedAt { get; set; }


        public ICollection<QuizQuestion> QuizQuestions { get; set; } = new List<QuizQuestion>();
    }
}
