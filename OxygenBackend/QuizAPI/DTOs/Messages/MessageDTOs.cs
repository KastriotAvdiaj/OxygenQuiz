namespace QuizAPI.DTOs.Messages
{
    public class MessageDTO
    {
        public string Id { get; set; } = string.Empty;
        public bool Mine { get; set; }
        public string Text { get; set; } = string.Empty;
        public DateTime SentAt { get; set; }
    }

    /// <summary>One conversation, as one of its two people sees it.</summary>
    public class ConversationDTO
    {
        public Guid UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string? ProfileImageUrl { get; set; }

        /// <summary>The caller's own <c>MessagingAge</c>. Anything but Allowed comes without messages.</summary>
        public string Age { get; set; } = string.Empty;

        /// <summary>Why nothing can be written here now; null when it can.</summary>
        public string? ClosedBecause { get; set; }

        /// <summary>Oldest first.</summary>
        public IReadOnlyList<MessageDTO> Messages { get; set; } = [];
        public bool HasOlder { get; set; }
    }

    public class MessagesOverviewDTO
    {
        public string Age { get; set; } = string.Empty;
        /// <summary>Newest first. Includes people who are no longer friends: a message must stay reportable.</summary>
        public IReadOnlyList<ConversationSummaryDTO> Conversations { get; set; } = [];
    }

    /// <summary>One conversation in a list: who it is with, and its last message.</summary>
    public class ConversationSummaryDTO
    {
        public Guid UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string? ProfileImageUrl { get; set; }
        /// <summary>How many of their messages the caller hasn't seen, up to <c>IMessageRepository.MaxUnreadCounted</c>.</summary>
        public int Unread { get; set; }
        public DateTime LastAt { get; set; }
        /// <summary>Null until the caller has given a birth year.</summary>
        public MessageDTO? Last { get; set; }
    }

    public class SendMessageDTO { public string? Text { get; set; } }
    public class MarkReadDTO { public string? UpTo { get; set; } }
    public class BirthYearDTO { public int BirthYear { get; set; } }

    public class ReportMessageDTO
    {
        public string? MessageId { get; set; }
        /// <summary>Offensive, Spam or Other.</summary>
        public string? Reason { get; set; }
        public string? Details { get; set; }
    }

    /// <summary>A reported message for the moderators, with what was said just before it.</summary>
    public class MessageReportDTO
    {
        public Guid Id { get; set; }
        public DateTime CreatedAt { get; set; }
        public string Reporter { get; set; } = string.Empty;
        public string Sender { get; set; } = string.Empty;
        /// <summary>Earlier reports upheld against the sender.</summary>
        public int SenderUpheld { get; set; }
        public string Reason { get; set; } = string.Empty;
        public string? Details { get; set; }
        /// <summary>Oldest first; the reported one is last. Empty once decided: the copy is deleted then.</summary>
        public IReadOnlyList<ReportedMessageDTO> Messages { get; set; } = [];
        public string Status { get; set; } = string.Empty;
        public string? Outcome { get; set; }
        public string? ResolutionNote { get; set; }
        public DateTime? ResolvedAt { get; set; }
    }

    public class ReportedMessageDTO
    {
        public string From { get; set; } = string.Empty;
        public string Text { get; set; } = string.Empty;
        public DateTime SentAt { get; set; }
    }

    public class ResolveMessageReportDTO
    {
        /// <summary>Upheld or Rejected.</summary>
        public string? Outcome { get; set; }
        public string? Note { get; set; }
    }
}
