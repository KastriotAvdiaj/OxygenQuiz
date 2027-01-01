using QuizAPI.MongoDB.Models;

namespace QuizAPI.Repositories.Interfaces
{
    /// <summary>
    /// Messages between friends, the one thing kept in MongoDB (docs/auth/messages.md). Every method
    /// throws <c>ServiceUnavailableException</c> when the database is down or not configured, so that
    /// messages stop and nothing else does.
    /// </summary>
    public interface IMessageRepository
    {
        /// <summary>Stores the message. Returns the conversation as it was BEFORE it, or null for the first.</summary>
        Task<PrivateConversation?> AddAsync(Guid from, Guid to, ChatMessage message, CancellationToken ct = default);

        Task<PrivateConversation?> FindConversationAsync(Guid one, Guid other, CancellationToken ct = default);
        Task<List<PrivateConversation>> ListConversationsAsync(Guid userId, CancellationToken ct = default);

        /// <summary>Null too when <paramref name="messageId"/> isn't an id at all.</summary>
        Task<List<ChatMessage>> FindMessagesAsync(IEnumerable<string> messageIds, CancellationToken ct = default);
        Task<ChatMessage?> FindMessageAsync(string messageId, CancellationToken ct = default);

        /// <summary>Newest first, those older than <paramref name="before"/> when given.</summary>
        Task<List<ChatMessage>> ListMessagesAsync(string conversationId, string? before, int take, CancellationToken ct = default);

        /// <summary>More than this is shown as "99+", so counting stops there.</summary>
        const int MaxUnreadCounted = 100;

        /// <summary>
        /// How many messages came after <paramref name="readUpTo"/>, or all of them when it is null.
        /// They are all the other person's: writing one moves the writer's own mark to it.
        /// </summary>
        Task<int> CountUnreadAsync(string conversationId, string? readUpTo, CancellationToken ct = default);

        /// <summary>Only ever forward: an older id changes nothing.</summary>
        Task MarkReadAsync(Guid reader, Guid other, string upTo, CancellationToken ct = default);

        /// <summary>
        /// Every conversation this account is in, whole. Does nothing where no message store is
        /// configured, so an account can still close there.
        /// </summary>
        Task DeleteAllOfAsync(Guid userId, CancellationToken ct = default);
    }
}
