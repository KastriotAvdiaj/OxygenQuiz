using System.ComponentModel.DataAnnotations;

namespace QuizAPI.Models.Moderation
{
    /// <summary>
    /// A private message one of its two people reported (docs/auth/messages.md). In Postgres with the
    /// other reports, so the queue works without the message store. It holds a COPY of the message and
    /// the few before it — the original is deleted on its own schedule — until a moderator decides.
    /// Points at nothing by foreign key, like <see cref="CopyrightNotice"/>.
    /// </summary>
    public class MessageReport
    {
        public Guid Id { get; set; }

        [MaxLength(24)]
        public string MessageId { get; set; } = string.Empty;

        public Guid ReporterId { get; set; }
        public Guid SenderId { get; set; }

        /// <summary>One of <see cref="Reasons"/>.</summary>
        public ReportReason Reason { get; set; }

        [MaxLength(ContentReport.MaxDetailsLength)]
        public string? Details { get; set; }

        /// <summary>The copy, a list of <see cref="Line"/>, the reported one last. Null once decided.</summary>
        public string? TranscriptJson { get; set; }

        public DateTime CreatedAt { get; set; }

        public ReportStatus Status { get; set; } = ReportStatus.Open;
        /// <summary>Upheld or Rejected.</summary>
        public ReportOutcome? Outcome { get; set; }

        [MaxLength(ContentReport.MaxNoteLength)]
        public string? ResolutionNote { get; set; }
        public Guid? ResolvedById { get; set; }
        public DateTime? ResolvedAt { get; set; }

        /// <summary>The reasons that can apply to words.</summary>
        public static readonly ReportReason[] Reasons = [ReportReason.Offensive, ReportReason.Spam, ReportReason.Other];

        public sealed record Line(Guid SenderId, string Text, DateTime SentAt);
    }
}
