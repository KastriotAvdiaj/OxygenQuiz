using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;
using QuizAPI.Models.Friends;

namespace QuizAPI.MongoDB.Models
{
    /// <summary>
    /// What two accounts have written to each other (docs/auth/messages.md). One document per PAIR,
    /// under the same ordered pair as <see cref="Friendship"/>, so it can't exist twice. Accounts
    /// appear by id only: names and avatars live in Postgres and are read there.
    /// </summary>
    public class PrivateConversation
    {
        [BsonId]
        public string Id { get; set; } = string.Empty;

        public Guid UserAId { get; set; }
        public Guid UserBId { get; set; }

        public Guid LastSenderId { get; set; }

        [BsonRepresentation(BsonType.ObjectId)]
        public string LastMessageId { get; set; } = string.Empty;

        /// <summary>The database deletes the conversation when this is too old, as it does each message.</summary>
        public DateTime LastMessageAt { get; set; }

        /// <summary>The newest message each has seen; null for none yet.</summary>
        [BsonRepresentation(BsonType.ObjectId)]
        public string? ReadUpToA { get; set; }
        [BsonRepresentation(BsonType.ObjectId)]
        public string? ReadUpToB { get; set; }

        public static string Key(Guid one, Guid other)
        {
            var (a, b) = Friendship.Key(one, other);
            return $"{a:N}:{b:N}";
        }

        public bool Includes(Guid userId) => userId == UserAId || userId == UserBId;
        public Guid OtherThan(Guid userId) => userId == UserAId ? UserBId : UserAId;

        /// <summary>The newest message this account has seen; null for none yet.</summary>
        public string? ReadUpToBy(Guid userId) => userId == UserAId ? ReadUpToA : ReadUpToB;

        /// <summary>Whether the last word is the other's and this account hasn't seen it.</summary>
        public bool IsUnreadBy(Guid userId) =>
            LastSenderId != userId
            // ObjectIds are fixed-width hex that starts with the time, so text order is time order.
            && string.CompareOrdinal(ReadUpToBy(userId), LastMessageId) < 0;
    }

    public class ChatMessage
    {
        // ponytail: ordered by id. Ids made in one process only grow, and there is one API instance;
        // with several, two messages in the same second could swap — sort by SentAt then.
        [BsonId]
        [BsonRepresentation(BsonType.ObjectId)]
        public string Id { get; set; } = ObjectId.GenerateNewId().ToString();

        public string ConversationId { get; set; } = string.Empty;
        public Guid SenderId { get; set; }
        public string Text { get; set; } = string.Empty;
        public DateTime SentAt { get; set; }

        public const int MaxTextLength = 1000;
    }
}
