using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Threading;
using QuizAPI.Models.Quiz;

namespace QuizAPI.Services.QuizSessionServices
{
    public class MultiplayerSession
    {
        public string SessionId { get; set; } = string.Empty;

        /// <summary>
        /// This lobby, as opposed to its room code: <see cref="SessionId"/> is what players type and
        /// can be handed out again once the lobby is gone, this cannot. Stamped on every
        /// <see cref="Models.Quiz.Match"/> played here (<c>Match.LobbyId</c>), which is how the
        /// lobby's review and the history page find "the matches of this lobby".
        /// </summary>
        public Guid LobbyId { get; } = Guid.NewGuid();

        public string LobbyName { get; set; } = "Quiz Lobby";
        public int MaxPlayers { get; set; } = 4;
        /// <summary>
        /// The host's current pick, or null until one is made. Held in full (not just the id) so
        /// a player joining after the host chose can be replayed the same QuizSelected payload
        /// everyone else already received.
        /// </summary>
        public SelectedQuizView? SelectedQuiz { get; set; }

        /// <summary>Convenience accessor for the id alone — what the match loop needs.</summary>
        public string? SelectedQuizId => SelectedQuiz?.Id;
        public string HostUsername { get; set; } = string.Empty;

        /// <summary>
        /// Every account that has been in this lobby, by the name it plays under here → its user id.
        /// Added on create/join and never removed, so a player who leaves mid-match still resolves to
        /// an account when the match is saved, and someone who comes back gets the same name back.
        ///
        /// <para>The match state (scores, answers, host) is keyed by that name, but the name is only
        /// a label: it is PINNED to the account for the lobby's lifetime. Display names can change
        /// (PUT /Users/me/username); before this map the match resolved players at save time by
        /// lower-casing the name and matching <c>ImmutableName</c>, which silently dropped the
        /// results of anyone who had ever renamed. See docs/auth/account-identity-changes.md.</para>
        /// </summary>
        public ConcurrentDictionary<string, Guid> PlayerUserIds { get; set; } =
            new(StringComparer.OrdinalIgnoreCase);
        public List<Participant> Participants { get; set; } = new();
        public QuizState QuizState { get; set; } = QuizState.Lobby;
        public int CurrentQuestionIndex { get; set; } = 0;
        public DateTime QuestionStartTime { get; set; }
        public ConcurrentDictionary<string, int> PlayerScores { get; set; } = new();
        public ConcurrentDictionary<string, string> PlayerAnswers { get; set; } = new();

        // ── Live-match runtime state (populated when a match starts; see MatchOrchestrator) ──
        /// <summary>The quiz's questions for this match, loaded once at start.</summary>
        public List<RoundQuestion> Questions { get; set; } = new();
        /// <summary>When the current question stops accepting answers.</summary>
        public DateTime QuestionDeadlineUtc { get; set; }
        /// <summary>This round's submissions, keyed by username. Cleared each question.</summary>
        public ConcurrentDictionary<string, RoundAnswer> CurrentRoundAnswers { get; set; } = new();
        /// <summary>Running count of correct answers per player (for standings/tiebreak).</summary>
        public ConcurrentDictionary<string, int> PlayerCorrect { get; set; } = new();
        /// <summary>Cancels the match loop if the lobby is torn down mid-game.</summary>
        public CancellationTokenSource? MatchCts { get; set; }

        /// <summary>
        /// When the lobby last became empty, or null while someone is in it.
        ///
        /// <para>A lobby used to be destroyed the instant its last participant left, and that made
        /// a host refreshing their own page a coin toss: the disconnect handler removes a
        /// participant 5s after the socket drops, a cold page load frequently takes longer than
        /// that to reconnect, and a host alone in a lobby is the common case. The room was gone
        /// before the browser finished starting, and the client's auto-resume then asked to rejoin
        /// a session that no longer existed.</para>
        ///
        /// <para>An empty lobby now lingers for <c>InMemoryQuizSessionManager.AbandonedLobbyGrace</c>
        /// instead. Everything that makes it *this* lobby — the code, the name, the host, the quiz
        /// the host picked — is still here when they come back, and <c>HostUsername</c> is
        /// untouched by the last participant leaving, so they return as host rather than as a
        /// stranger in their own room.</para>
        /// </summary>
        public DateTime? EmptySinceUtc { get; set; }

        // ── What the match will be written down as (saved once, at the end; see MatchOrchestrator) ──

        /// <summary>When the match began. Becomes every player session's StartTime, so they share
        /// one start rather than each recording when their own first question opened.</summary>
        public DateTime MatchStartedUtc { get; set; }

        /// <summary>
        /// The quiz version the questions were loaded from, pinned at start for the same reason a
        /// single-player session pins one: the author editing mid-game must not change what these
        /// answers are later judged against.
        /// </summary>
        public int MatchQuizVersion { get; set; } = 1;

        /// <summary>
        /// The host's account id, resolved at start — while the host is certainly still here. A
        /// match's host row cannot be filled in at the end, because by then they may have left.
        /// </summary>
        public Guid MatchHostUserId { get; set; }

        /// <summary>
        /// Every graded answer of the match so far, keyed by username and then by QuizQuestion id.
        /// The match loop already builds these objects to hand to the grader and used to drop them;
        /// holding them costs one small object per player per question and saves a database round
        /// trip inside the round loop, which is latency the players would feel.
        ///
        /// <para>A player who leaves simply stops getting entries, so the gaps are the record of
        /// when they went — filled in as <see cref="AnswerStatus.NotAnswered"/> rows at save time,
        /// as distinct from the <see cref="AnswerStatus.TimedOut"/> rows of someone who was present
        /// and said nothing.</para>
        /// </summary>
        public ConcurrentDictionary<string, ConcurrentDictionary<int, UserAnswer>> RecordedAnswers
        { get; set; } = new();

        // ── Associations Duel runtime (see AssociationMatchOrchestrator) ──

        /// <summary>
        /// The Duel being played, or null. Set when a Duel starts and cleared by the shared
        /// <c>ResetToLobbyAsync</c>, like the Classic fields above.
        /// </summary>
        public DuelMatch? Duel { get; set; }

        /// <summary>
        /// Who opened the last Duel in this lobby, so a rematch between the same two players is
        /// opened by the other one (D12). Survives the reset on purpose — it is about the lobby's
        /// history, not the match.
        /// </summary>
        public string? LastDuelOpener { get; set; }

        /// <summary>Ephemeral lobby chat — a capped buffer of recent messages (in-memory only).</summary>
        public List<LobbyChatMessage> RecentMessages { get; set; } = new();

        /// <summary>
        /// Which account suggested which quiz here. Kept apart from <see cref="RecentMessages"/>
        /// because it is what lets the host pick a suggester's own Draft or Unlisted quiz, and must
        /// not lapse when the chat buffer drops the line. Gone with the lobby.
        /// </summary>
        public HashSet<(int QuizId, Guid UserId)> QuizSuggestions { get; } = new();
    }

    public class Participant
    {
        /// <summary>The account behind this participant — the identity. See <see cref="MultiplayerSession.PlayerUserIds"/>.</summary>
        public Guid UserId { get; set; }

        /// <summary>The name shown and used as the match key; pinned for the lobby's lifetime.</summary>
        public string Username { get; set; } = string.Empty;
        public bool IsReady { get; set; } = false;
        public bool IsHost { get; set; } = false;
        public string ConnectionId { get; set; } = string.Empty;
        /// <summary>The account's avatar at join time; null when the user has none.</summary>
        public string? ProfileImageUrl { get; set; }

        /// <summary>
        /// When this account first entered the lobby. The chat catch-up is filtered to messages
        /// sent at or after this instant, so a new arrival never reads what was said before they
        /// were in the room.
        ///
        /// Set **once**, on the first join, and deliberately left alone on rejoin — a refresh or a
        /// reconnect is the same person continuing, and re-stamping it would blank the chat they'd
        /// already read. Leaving the lobby drops the participant record entirely, so a genuine
        /// leave-and-come-back does reset the watermark, which is the intent.
        /// </summary>
        public DateTime FirstJoinedAt { get; set; } = DateTime.UtcNow;
    }

    /// <summary>
    /// The host's quiz pick, as broadcast to the lobby. The client sends the <see cref="Id"/>;
    /// <c>QuizHub.SelectQuiz</c> validates it against <c>IQuizService.CanHostQuizAsync</c> and fills
    /// everything else from the quiz itself, so guests can show its card without each fetching it.
    /// </summary>
    public sealed class SelectedQuizView
    {
        public string Id { get; init; } = string.Empty;
        public string Title { get; init; } = string.Empty;
        public string? Category { get; init; }
        /// <summary>The icon picked for the category, by key; null when the app picks it from the name.</summary>
        public string? CategoryIcon { get; init; }
        public string? Difficulty { get; init; }
        public int? QuestionCount { get; init; }
        public int? TimeLimitInSeconds { get; init; }
        /// <summary>The quiz's cover. Server-filled like the rest: every player's browser loads it.</summary>
        public string? ImageUrl { get; init; }

        /// <summary>
        /// <c>Classic</c> or <c>Associations</c>. The lobby's rules follow from it: an Associations quiz is a Duel, for exactly 2 players
        /// (docs/quiz/multiplayer.md §4.3). Replayed to late joiners with the rest of the pick.
        /// </summary>
        public string? Format { get; init; }
    }

    public enum QuizState
    {
        Lobby,
        Starting,
        InProgress,
        QuestionActive,
        QuestionEnded,
        QuizEnded
    }

    /// <summary>
    /// Why a join was refused. Sent to the client as a stable string alongside the human-readable
    /// message so the UI can style/branch on the cause instead of matching on copy.
    /// </summary>
    public static class JoinFailureReason
    {
        public const string NotFound = "not-found";
        public const string Full = "full";
        public const string NameInUse = "name-in-use";
    }

    /// <summary>
    /// A join refused for a reason the player can act on (bad code, full lobby) rather than a
    /// server fault. <c>QuizHub.JoinSession</c> converts this to a <c>HubException</c>, which is
    /// the only exception type SignalR relays verbatim to the client — a plain
    /// <c>InvalidOperationException</c> would reach the browser as "An unexpected error occurred"
    /// and the real cause would be lost.
    /// </summary>
    public sealed class SessionJoinException : Exception
    {
        /// <summary>One of <see cref="JoinFailureReason"/>.</summary>
        public string Reason { get; }

        public SessionJoinException(string reason, string message) : base(message) => Reason = reason;
    }

    /// <summary>
    /// The result of a pre-flight lookup for a room code — what <c>QuizHub.CheckSession</c> returns
    /// so the join dialog can reject a bad code *before* navigating the user to the lobby route.
    /// The same conditions are re-checked inside <c>AddParticipantAsync</c>: this is a courtesy
    /// check, never the enforcement point (a lobby can fill between the check and the join).
    /// </summary>
    public sealed class SessionAvailability
    {
        /// <summary>True when the caller may proceed to the lobby route.</summary>
        public bool CanJoin { get; init; }
        /// <summary>One of <see cref="JoinFailureReason"/>, or null when <see cref="CanJoin"/>.</summary>
        public string? Reason { get; init; }
        /// <summary>Human-readable explanation, null when <see cref="CanJoin"/>.</summary>
        public string? Message { get; init; }
        /// <summary>
        /// True when a match is already running. Informational only — joining mid-match is
        /// permitted (see the late-joiner rule in docs/quiz/multiplayer.md §2), so this never
        /// clears <see cref="CanJoin"/>; the dialog just warns.
        /// </summary>
        public bool InProgress { get; init; }
        public string LobbyName { get; init; } = string.Empty;
        public int ParticipantCount { get; init; }
        public int MaxPlayers { get; init; }
    }
}
