namespace QuizAPI.Services.QuizSessionServices
{
    /// <summary>
    /// A single lobby chat line. Ephemeral and in-memory only (Phase 1): messages live in the
    /// session's capped recent buffer and are gone when the session ends. Not the MongoDB
    /// <c>ChatMessage</c>: that one is a message between friends (docs/auth/messages.md).
    /// </summary>
    public sealed class LobbyChatMessage
    {
        public string Username { get; init; } = string.Empty;
        public string Text { get; init; } = string.Empty;
        public DateTime SentUtc { get; init; } = DateTime.UtcNow;
        /// <summary>True for server notices like "Alice joined" rather than a user message.</summary>
        public bool IsSystem { get; init; }
        /// <summary>
        /// The quiz this line suggests, or null for ordinary chat. The host picks it from the line.
        /// Server-filled, like the host's own pick (<c>QuizHub.SuggestQuiz</c>).
        /// </summary>
        public SelectedQuizView? SuggestedQuiz { get; init; }
    }
}
