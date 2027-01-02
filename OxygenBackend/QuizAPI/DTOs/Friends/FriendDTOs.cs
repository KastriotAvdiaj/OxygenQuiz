namespace QuizAPI.DTOs.Friends
{
    /// <summary>Another account as friends see it: never the email or anything else on UserDTO.</summary>
    public class FriendUserDTO
    {
        public Guid UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string? ProfileImageUrl { get; set; }
        /// <summary>Friends since, asked at, or blocked at — by the list it is in.</summary>
        public DateTime Since { get; set; }
        /// <summary>Has the app open now. Filled in for friends only; always false in the other lists.</summary>
        public bool Online { get; set; }
    }

    /// <summary>Everyone the caller has something with; the page and every Add friend button read it.</summary>
    public class FriendsOverviewDTO
    {
        public IReadOnlyList<FriendUserDTO> Friends { get; set; } = [];
        public IReadOnlyList<FriendUserDTO> Received { get; set; } = [];
        public IReadOnlyList<FriendUserDTO> Sent { get; set; } = [];
        public IReadOnlyList<FriendUserDTO> Blocked { get; set; } = [];
    }

    /// <summary>
    /// What a friend may see of someone: simple facts and play counts. Deliberately no "last played":
    /// friends have no "last seen" (docs/auth/friends.md).
    /// </summary>
    public class FriendProfileDTO
    {
        public Guid UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string? ProfileImageUrl { get; set; }
        public DateTime FriendsSince { get; set; }
        public DateTime JoinedAt { get; set; }
        /// <summary>Finished Classic quizzes, alone or in a match.</summary>
        public int QuizzesPlayed { get; set; }
        public int QuestionsAnswered { get; set; }
        public int CorrectAnswers { get; set; }
        public int MatchesPlayed { get; set; }
        public int MatchesWon { get; set; }
        public int MatchesTied { get; set; }
    }

    public class SendFriendRequestDTO
    {
        public Guid UserId { get; set; }
    }

    /// <summary>Someone a name search found.</summary>
    public class FoundUserDTO
    {
        public Guid UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string? ProfileImageUrl { get; set; }
        /// <summary>It is the name that was typed, not one close to it.</summary>
        public bool Exact { get; set; }
    }

    public class LobbyInviteDTO
    {
        public string RoomCode { get; set; } = string.Empty;
    }

    public class FriendRequestResultDTO
    {
        public string Username { get; set; } = string.Empty;
        /// <summary>True when they had already asked the caller: they are friends now.</summary>
        public bool Accepted { get; set; }
    }
}
