namespace QuizAPI.Models.Friends
{
    /// <summary>
    /// Two accounts that are friends, or one asking the other (docs/auth/friends.md). One row per
    /// PAIR: the two ids are the key, always in the same order, so a pair can't be stored twice and
    /// two people asking each other meet on one row.
    /// </summary>
    public class Friendship
    {
        /// <summary>The lower of the two ids.</summary>
        public Guid UserAId { get; private set; }
        public Guid UserBId { get; private set; }

        /// <summary>Which of the two asked.</summary>
        public Guid RequestedById { get; private set; }
        public DateTime CreatedAt { get; private set; }

        /// <summary>When the other said yes; null while it is still a request.</summary>
        public DateTime? AcceptedAt { get; set; }

        private Friendship() { } // EF

        public Friendship(Guid from, Guid to, DateTime now)
        {
            (UserAId, UserBId) = Key(from, to);
            RequestedById = from;
            CreatedAt = now;
        }

        public static (Guid A, Guid B) Key(Guid one, Guid other) =>
            one.CompareTo(other) < 0 ? (one, other) : (other, one);
    }

    /// <summary>One account keeping another away. Directed: each side can block the other.</summary>
    public class UserBlock
    {
        public Guid BlockerId { get; set; }
        public Guid BlockedId { get; set; }
        public DateTime CreatedAt { get; set; }
    }
}
