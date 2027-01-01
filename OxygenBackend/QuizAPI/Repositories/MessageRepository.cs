using MongoDB.Bson;
using MongoDB.Bson.Serialization;
using MongoDB.Bson.Serialization.Serializers;
using MongoDB.Driver;
using QuizAPI.Exceptions;
using QuizAPI.Models.Friends;
using QuizAPI.MongoDB.Models;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Repositories
{
    /// <summary>
    /// A singleton: the driver's client is one pool for the whole app. It connects on first use and
    /// not at startup, so the app starts, and everything but messages works, without MongoDB.
    /// </summary>
    public sealed class MessageRepository(IConfiguration configuration, ILogger<MessageRepository> logger) : IMessageRepository
    {
        /// <summary>How long a message is kept. The database deletes it itself (a TTL index).</summary>
        public static readonly TimeSpan KeptFor = TimeSpan.FromDays(90);

        private readonly string? _connection = configuration.GetConnectionString("MongoDBConnection");
        private Collections? _open;

        private sealed record Collections(
            IMongoCollection<PrivateConversation> Conversations, IMongoCollection<ChatMessage> Messages);

        static MessageRepository() =>
            // The driver refuses to guess how a Guid is stored.
            BsonSerializer.TryRegisterSerializer(new GuidSerializer(GuidRepresentation.Standard));

        public Task<PrivateConversation?> AddAsync(Guid from, Guid to, ChatMessage message, CancellationToken ct = default) =>
            RunAsync<PrivateConversation?>(async c =>
            {
                var (a, b) = Friendship.Key(from, to);
                message.ConversationId = PrivateConversation.Key(from, to);
                await c.Messages.InsertOneAsync(message, cancellationToken: ct);

                // Writing is reading: whoever answers has seen what they answer.
                var update = Builders<PrivateConversation>.Update
                    .SetOnInsert(x => x.UserAId, a)
                    .SetOnInsert(x => x.UserBId, b)
                    .Set(x => x.LastSenderId, from)
                    .Set(x => x.LastMessageId, message.Id)
                    .Set(x => x.LastMessageAt, message.SentAt)
                    .Set(from == a ? x => x.ReadUpToA : x => x.ReadUpToB, message.Id);
                return await c.Conversations.FindOneAndUpdateAsync<PrivateConversation>(
                    x => x.Id == message.ConversationId, update,
                    new() { IsUpsert = true, ReturnDocument = ReturnDocument.Before }, ct);
            }, ct);

        public Task<PrivateConversation?> FindConversationAsync(Guid one, Guid other, CancellationToken ct = default)
        {
            var id = PrivateConversation.Key(one, other);
            return RunAsync<PrivateConversation?>(async c =>
                await c.Conversations.Find(x => x.Id == id).FirstOrDefaultAsync(ct), ct);
        }

        public Task<List<PrivateConversation>> ListConversationsAsync(Guid userId, CancellationToken ct = default) =>
            RunAsync(c => c.Conversations.Find(x => x.UserAId == userId || x.UserBId == userId).ToListAsync(ct), ct);

        public Task<List<ChatMessage>> FindMessagesAsync(IEnumerable<string> messageIds, CancellationToken ct = default) =>
            RunAsync(c => c.Messages.Find(Builders<ChatMessage>.Filter.In(m => m.Id, messageIds)).ToListAsync(ct), ct);

        public async Task<ChatMessage?> FindMessageAsync(string messageId, CancellationToken ct = default) =>
            ObjectId.TryParse(messageId, out _)
                ? await RunAsync<ChatMessage?>(async c => await c.Messages.Find(m => m.Id == messageId).FirstOrDefaultAsync(ct), ct)
                : null;

        public Task<List<ChatMessage>> ListMessagesAsync(string conversationId, string? before, int take, CancellationToken ct = default)
        {
            var filter = Builders<ChatMessage>.Filter.Eq(m => m.ConversationId, conversationId);
            if (before is not null)
            {
                if (!ObjectId.TryParse(before, out _)) throw new AppValidationException("That isn't a message.");
                filter &= Builders<ChatMessage>.Filter.Lt(m => m.Id, before);
            }
            return RunAsync(c => c.Messages.Find(filter).SortByDescending(m => m.Id).Limit(take).ToListAsync(ct), ct);
        }

        public Task<int> CountUnreadAsync(string conversationId, string? readUpTo, CancellationToken ct = default)
        {
            var filter = Builders<ChatMessage>.Filter.Eq(m => m.ConversationId, conversationId);
            if (readUpTo is not null) filter &= Builders<ChatMessage>.Filter.Gt(m => m.Id, readUpTo);
            return RunAsync(async c => (int)await c.Messages.CountDocumentsAsync(
                filter, new() { Limit = IMessageRepository.MaxUnreadCounted }, ct), ct);
        }

        public Task MarkReadAsync(Guid reader, Guid other, string upTo, CancellationToken ct = default)
        {
            if (!ObjectId.TryParse(upTo, out _)) throw new AppValidationException("That isn't a message.");
            var id = PrivateConversation.Key(reader, other);
            var isA = Friendship.Key(reader, other).A == reader;
            return RunAsync(c => c.Conversations.UpdateOneAsync(x => x.Id == id,
                Builders<PrivateConversation>.Update.Max(isA ? x => x.ReadUpToA : x => x.ReadUpToB, upTo),
                cancellationToken: ct), ct);
        }

        public Task DeleteAllOfAsync(Guid userId, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(_connection)) return Task.CompletedTask;
            return RunAsync(async c =>
            {
                var ids = await c.Conversations.Find(x => x.UserAId == userId || x.UserBId == userId)
                    .Project(x => x.Id).ToListAsync(ct);
                // Messages first: stopped halfway, the conversation is still there to be found again.
                await c.Messages.DeleteManyAsync(Builders<ChatMessage>.Filter.In(m => m.ConversationId, ids), ct);
                return await c.Conversations.DeleteManyAsync(Builders<PrivateConversation>.Filter.In(x => x.Id, ids), ct);
            }, ct);
        }

        private async Task<T> RunAsync<T>(Func<Collections, Task<T>> work, CancellationToken ct)
        {
            try
            {
                return await work(_open ?? await OpenAsync(ct));
            }
            // The driver reports "no server found in time" as a plain TimeoutException.
            catch (Exception ex) when (ex is MongoException or TimeoutException)
            {
                logger.LogError(ex, "The message store didn't answer.");
                throw Unavailable();
            }
        }

        private async Task<Collections> OpenAsync(CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(_connection)) throw Unavailable();
            var settings = MongoClientSettings.FromConnectionString(_connection);
            // Someone is waiting for the answer; the driver's own 30 seconds is for batch jobs.
            settings.ServerSelectionTimeout = settings.ConnectTimeout = TimeSpan.FromSeconds(3);
            var db = new MongoClient(settings).GetDatabase(configuration["MongoDB:DatabaseName"] ?? "OxygenQuiz");
            var open = new Collections(
                db.GetCollection<PrivateConversation>("conversations"), db.GetCollection<ChatMessage>("messages"));

            // Already there: does nothing, so two first callers at once are fine too. A changed KeptFor
            // needs the old TTL indexes dropped first.
            var messages = Builders<ChatMessage>.IndexKeys;
            await open.Messages.Indexes.CreateManyAsync(
            [
                new(messages.Ascending(m => m.ConversationId).Descending(m => m.Id)),
                new(messages.Ascending(m => m.SentAt), new() { ExpireAfter = KeptFor }),
            ], ct);
            var conversations = Builders<PrivateConversation>.IndexKeys;
            await open.Conversations.Indexes.CreateManyAsync(
            [
                new(conversations.Ascending(x => x.UserAId)),
                new(conversations.Ascending(x => x.UserBId)),
                new(conversations.Ascending(x => x.LastMessageAt), new() { ExpireAfter = KeptFor }),
            ], ct);
            return _open = open;
        }

        private static ServiceUnavailableException Unavailable() =>
            new("Messages aren't available right now. Try again in a few minutes.");
    }
}
