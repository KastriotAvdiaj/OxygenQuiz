using System.ComponentModel.DataAnnotations;

namespace QuizAPI.Models.Moderation
{
    public enum CopyrightNoticeStatus
    {
        Open = 0,
        Resolved = 1,
    }

    /// <summary>How a moderator closed a notice.</summary>
    public enum CopyrightNoticeOutcome
    {
        /// <summary>The material was taken down (and its file blocked from coming back).</summary>
        Removed = 1,
        /// <summary>Nothing was taken down: incomplete, not ours, or not an infringement. The note says why.</summary>
        Rejected = 2,
    }

    /// <summary>
    /// A rights holder's notice that something on OxygenQuiz uses their work without permission —
    /// the takedown channel the hosting protection depends on (ADR 0053,
    /// docs/media/copyright.md). Unlike a <see cref="ContentReport"/> it comes from someone
    /// who usually has no account, so it carries their contact details instead of a user id, and
    /// it points at a page (<see cref="ContentUrl"/>) rather than an id they were never shown.
    ///
    /// <para><b>Who it's against</b> is decided by the moderator, not the form: the link names a quiz
    /// at best, and the moderator picks which of its questions (or its cover) holds the work
    /// (<see cref="QuestionId"/>). <see cref="AuthorId"/> is that content's author at the time —
    /// kept so repeated upheld notices against one account can be counted after the media is gone.</para>
    /// </summary>
    public class CopyrightNotice
    {
        public Guid Id { get; set; }

        public DateTime ReceivedAt { get; set; }

        // ── Who sent it ──────────────────────────────────────────────────────────────────
        [Required, MaxLength(MaxNameLength)]
        public string ClaimantName { get; set; } = string.Empty;

        [Required, MaxLength(MaxEmailLength)]
        public string ClaimantEmail { get; set; } = string.Empty;

        /// <summary>The rights holder, when the claimant acts for someone else (a studio, an agency).</summary>
        [MaxLength(MaxNameLength)]
        public string? OnBehalfOf { get; set; }

        // ── What it's about ──────────────────────────────────────────────────────────────
        /// <summary>The original work: title, and where it can be seen.</summary>
        [Required, MaxLength(MaxTextLength)]
        public string Work { get; set; } = string.Empty;

        /// <summary>The page on OxygenQuiz where it appears, as the claimant gave it.</summary>
        [Required, MaxLength(MaxUrlLength)]
        public string ContentUrl { get; set; } = string.Empty;

        /// <summary>Which question, or what the clip shows — they can't see our ids.</summary>
        [MaxLength(MaxTextLength)]
        public string? Details { get; set; }

        /// <summary>The quiz the link points at, when we could read one from it.</summary>
        public int? QuizId { get; set; }

        /// <summary>The typed full name that signs the two statements the form requires.</summary>
        [Required, MaxLength(MaxNameLength)]
        public string Signature { get; set; } = string.Empty;

        // ── The decision ─────────────────────────────────────────────────────────────────
        public CopyrightNoticeStatus Status { get; set; } = CopyrightNoticeStatus.Open;
        public CopyrightNoticeOutcome? Outcome { get; set; }

        /// <summary>Removed only: the question whose media was taken down. Null for a quiz cover.</summary>
        public int? QuestionId { get; set; }

        /// <summary>Removed only: whose content it was.</summary>
        public Guid? AuthorId { get; set; }

        /// <summary>Removed only: the file taken down (now a tombstone).</summary>
        public Guid? RemovedAssetId { get; set; }

        /// <summary>Sent to the claimant, and to the author when something was removed.</summary>
        [MaxLength(MaxNoteLength)]
        public string? ResolutionNote { get; set; }

        public Guid? ResolvedById { get; set; }
        public DateTime? ResolvedAt { get; set; }

        public const int MaxNameLength = 200;
        public const int MaxEmailLength = 254;
        public const int MaxTextLength = 2000;
        public const int MaxUrlLength = 500;
        public const int MaxNoteLength = 1000;
    }
}
