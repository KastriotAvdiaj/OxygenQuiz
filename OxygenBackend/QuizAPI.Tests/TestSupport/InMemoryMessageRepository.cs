using MongoDB.Bson;
using QuizAPI.Exceptions;
using QuizAPI.Models.Friends;
using QuizAPI.MongoDB.Models;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Tests.TestSupport;

/// <summary>The message store without MongoDB. The real one is exercised by e2e/messages.spec.ts.</summary>
public sealed class InMemoryMessageRepository : IMessageRepository
{
    public readonly List<ChatMessage> Messages = [];
    public readonly Dictionary<string, PrivateConversation> Conversations = [];
    public bool Down;

    public Task<PrivateConversation?> AddAsync(Guid from, Guid to, ChatMessage message, CancellationToken ct = default)
    {
        Check();
        message.ConversationId = PrivateConversation.Key(from, to);
        Messages.Add(message);
        var before = Conversations.GetValueOrDefault(message.ConversationId);
        var (a, b) = Friendship.Key(from, to);
        Conversations[message.ConversationId] = new()
        {
            Id = message.ConversationId, UserAId = a, UserBId = b,
            LastSenderId = from, LastMessageId = message.Id, LastMessageAt = message.SentAt,
            ReadUpToA = from == a ? message.Id : before?.ReadUpToA,
            ReadUpToB = from == b ? message.Id : before?.ReadUpToB,
        };
        return Task.FromResult(before);
    }

    public Task<PrivateConversation?> FindConversationAsync(Guid one, Guid other, CancellationToken ct = default)
    {
        Check();
        return Task.FromResult(Conversations.GetValueOrDefault(PrivateConversation.Key(one, other)));
    }

    public Task<List<PrivateConversation>> ListConversationsAsync(Guid userId, CancellationToken ct = default)
    {
        Check();
        return Task.FromResult(Conversations.Values.Where(c => c.Includes(userId)).ToList());
    }

    public Task<List<ChatMessage>> FindMessagesAsync(IEnumerable<string> messageIds, CancellationToken ct = default) =>
        Task.FromResult(Messages.Where(m => messageIds.Contains(m.Id)).ToList());

    public Task<ChatMessage?> FindMessageAsync(string messageId, CancellationToken ct = default) =>
        Task.FromResult(Messages.FirstOrDefault(m => m.Id == messageId));

    public Task<List<ChatMessage>> ListMessagesAsync(string conversationId, string? before, int take, CancellationToken ct = default) =>
        Task.FromResult(Messages
            .Where(m => m.ConversationId == conversationId && (before is null || string.CompareOrdinal(m.Id, before) < 0))
            .OrderByDescending(m => m.Id, StringComparer.Ordinal).Take(take).ToList());

    public Task<int> CountUnreadAsync(string conversationId, string? readUpTo, CancellationToken ct = default) =>
        Task.FromResult(Messages.Count(m => m.ConversationId == conversationId && string.CompareOrdinal(m.Id, readUpTo) > 0));

    public Task MarkReadAsync(Guid reader, Guid other, string upTo, CancellationToken ct = default)
    {
        if (!ObjectId.TryParse(upTo, out _)) throw new AppValidationException("That isn't a message.");
        if (Conversations.GetValueOrDefault(PrivateConversation.Key(reader, other)) is not { } c) return Task.CompletedTask;
        if (reader == c.UserAId) c.ReadUpToA = upTo; else c.ReadUpToB = upTo;
        return Task.CompletedTask;
    }

    public Task DeleteAllOfAsync(Guid userId, CancellationToken ct = default)
    {
        Check();
        foreach (var c in Conversations.Values.Where(c => c.Includes(userId)).ToList())
        {
            Messages.RemoveAll(m => m.ConversationId == c.Id);
            Conversations.Remove(c.Id);
        }
        return Task.CompletedTask;
    }

    private void Check()
    {
        if (Down) throw new ServiceUnavailableException("Messages aren't available right now.");
    }
}
