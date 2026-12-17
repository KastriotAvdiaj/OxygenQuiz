namespace QuizAPI.DTOs.Moderation
{
    /// <summary>
    /// A rights holder's notice, from the public form at <c>/copyright</c>. No account needed: the
    /// people who send these mostly don't have one. Every check is in
    /// <c>CopyrightNoticeService.SubmitAsync</c>; the client mirrors them (<c>copyrightNoticeSchema</c>).
    /// </summary>
    public sealed class SubmitCopyrightNoticeCM
    {
        public string? ClaimantName { get; set; }
        public string? ClaimantEmail { get; set; }
        public string? OnBehalfOf { get; set; }
        public string? Work { get; set; }
        public string? ContentUrl { get; set; }
        public string? Details { get; set; }

        /// <summary>"I believe in good faith that this use isn't authorised by the owner, its agent or the law."</summary>
        public bool GoodFaith { get; set; }

        /// <summary>"The information in this notice is accurate, and I am the owner or authorised to act for them."</summary>
        public bool Accurate { get; set; }

        /// <summary>The claimant's full name, typed, as their signature.</summary>
        public string? Signature { get; set; }

        /// <summary>A field people can't see. A bot fills it; a notice that has it is dropped quietly.</summary>
        public string? Website { get; set; }
    }

    /// <summary>What the form shows after sending: a reference to quote if they write again.</summary>
    public sealed class CopyrightNoticeReceiptDTO
    {
        public string Reference { get; set; } = string.Empty;
    }

    /// <summary>One piece of media a notice could be about — what the moderator picks from.</summary>
    public sealed class NoticeMediaDTO
    {
        /// <summary>Null for the quiz's cover.</summary>
        public int? QuestionId { get; set; }
        public bool IsCover { get; set; }
        public string Title { get; set; } = string.Empty;
        public Guid AssetId { get; set; }
        public string? MediaUrl { get; set; }
        /// <summary>A what-happens-next question's still — a preview that doesn't give away the clip's sound.</summary>
        public string? StopFrameUrl { get; set; }
        /// <summary><c>Image</c>, <c>Audio</c> or <c>Video</c>.</summary>
        public string MediaType { get; set; } = string.Empty;
        public Guid AuthorId { get; set; }
        public string Author { get; set; } = string.Empty;
        /// <summary>Earlier notices upheld against this author — the repeat-infringer count.</summary>
        public int AuthorRemovals { get; set; }
    }

    /// <summary>A notice as a moderator sees it.</summary>
    public sealed class CopyrightNoticeDTO
    {
        public Guid Id { get; set; }
        public string Reference { get; set; } = string.Empty;
        public DateTime ReceivedAt { get; set; }
        public string ClaimantName { get; set; } = string.Empty;
        public string ClaimantEmail { get; set; } = string.Empty;
        public string? OnBehalfOf { get; set; }
        public string Work { get; set; } = string.Empty;
        public string ContentUrl { get; set; } = string.Empty;
        public string? Details { get; set; }
        public string Signature { get; set; } = string.Empty;

        /// <summary>The quiz read from the link, when there was one.</summary>
        public int? QuizId { get; set; }
        public string? QuizTitle { get; set; }

        public string Status { get; set; } = string.Empty;
        public string? Outcome { get; set; }
        public int? QuestionId { get; set; }
        public string? Author { get; set; }
        public string? ResolutionNote { get; set; }
        public DateTime? ResolvedAt { get; set; }

        /// <summary>Open notices only: the media in the linked quiz, to choose what to take down.</summary>
        public List<NoticeMediaDTO> Media { get; set; } = new();
    }

    /// <summary>
    /// The moderator's decision. <c>Removed</c> takes down one piece of media — a question's
    /// (<see cref="QuestionId"/>) or the linked quiz's cover (<see cref="Cover"/>) — everywhere it's used.
    /// <c>Rejected</c> takes nothing down and needs a <see cref="Note"/> saying why, for the claimant.
    /// </summary>
    public sealed class ResolveCopyrightNoticeCM
    {
        public string Outcome { get; set; } = string.Empty;
        public int? QuestionId { get; set; }
        public bool Cover { get; set; }
        /// <summary>Removed only: also hold every quiz the question is in (or the linked quiz).</summary>
        public bool HoldQuiz { get; set; }
        public string? Note { get; set; }
    }
}
