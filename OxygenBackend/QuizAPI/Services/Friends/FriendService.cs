using Microsoft.AspNetCore.SignalR;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.Controllers.Users.Services.UserStatsService;
using QuizAPI.DTOs.Friends;
using QuizAPI.Exceptions;
using QuizAPI.Hubs;
using QuizAPI.Hubs.Clients;
using QuizAPI.Models;
using QuizAPI.Models.Friends;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Interfaces;

namespace QuizAPI.Services.Friends
{
    public interface IFriendService
    {
        Task<FriendsOverviewDTO> GetOverviewAsync(Guid userId, CancellationToken ct = default);
        Task<FriendProfileDTO> GetProfileAsync(Guid userId, Guid friendId, CancellationToken ct = default);
        Task<IReadOnlyList<FoundUserDTO>> SearchAsync(Guid userId, string? name, CancellationToken ct = default);
        Task<FriendRequestResultDTO> RequestAsync(Guid userId, SendFriendRequestDTO dto, CancellationToken ct = default);
        Task AcceptAsync(Guid userId, Guid otherId, CancellationToken ct = default);
        Task RemoveAsync(Guid userId, Guid otherId, CancellationToken ct = default);
        Task BlockAsync(Guid userId, Guid otherId, CancellationToken ct = default);
        Task UnblockAsync(Guid userId, Guid otherId, CancellationToken ct = default);
        Task InviteToLobbyAsync(Guid userId, Guid friendId, string roomCode, CancellationToken ct = default);
    }

    /// <summary>
    /// Asking, accepting, leaving and blocking (docs/auth/friends.md). Only good news is announced:
    /// a declined request, an ended friendship and a block tell the other person nothing.
    /// </summary>
    public class FriendService(
        IFriendRepository friends, IUserRepository users, INotificationService notifications, TimeProvider clock,
        OnlineUsers online, IQuizSessionManager lobbies, IHubContext<NotificationHub, INotificationClient> hub,
        IUserStatsService plays, IMatchRepository matches)
        : IFriendService
    {
        /// <summary>
        /// Someone said yes. The client refreshes its friend lists on this type (use-notification-hub.ts).
        /// Being asked is not one: the request waits in the friends panel, which counts it.
        /// </summary>
        public const string NotificationType = "friend";
        public const string PagePath = "/my-dashboard/friends";

        /// <summary>The client shows this one as a toast with *Join* (use-notification-hub.ts).</summary>
        public const string InviteNotificationType = "lobby-invite";

        private DateTime Now => clock.GetUtcNow().UtcDateTime;

        public async Task<FriendsOverviewDTO> GetOverviewAsync(Guid userId, CancellationToken ct = default)
        {
            var overview = await friends.GetOverviewAsync(userId, ct);
            foreach (var friend in overview.Friends) friend.Online = online.IsOnline(friend.UserId);
            return overview;
        }

        /// <summary>
        /// For friends only. Everyone else gets the same 404, whether the account exists or not, so an
        /// id can't be used to find out.
        /// </summary>
        public async Task<FriendProfileDTO> GetProfileAsync(Guid userId, Guid friendId, CancellationToken ct = default)
        {
            var pair = await friends.FindAsync(userId, friendId, ct);
            var friend = pair?.AcceptedAt is null ? null : await users.GetByIdAsync(friendId, ct: ct);
            if (friend is null)
                throw new NotFoundException("You're not friends with this player.");

            var played = (await plays.GetUserQuizStatsAsync(friendId, ct: ct)).Data
                ?? throw new InvalidOperationException("A friend's quiz stats could not be computed.");
            var won = await matches.GetStatsForUserAsync(friendId, ct);
            return new FriendProfileDTO
            {
                UserId = friend.Id, Username = friend.Username, ProfileImageUrl = friend.ProfileImageUrl,
                FriendsSince = pair!.AcceptedAt!.Value, JoinedAt = friend.DateRegistered,
                QuizzesPlayed = played.QuizzesPlayed,
                QuestionsAnswered = played.TotalQuestionsAnswered, CorrectAnswers = played.TotalCorrectAnswers,
                MatchesPlayed = won.Played, MatchesWon = won.Won, MatchesTied = won.Tied,
            };
        }

        /// <summary>
        /// Who was meant by a typed name: that exact name first, then the closest ones (a typo or two,
        /// or the start of a longer name). Someone who blocked the caller isn't found, as if nobody
        /// had the name.
        /// </summary>
        public async Task<IReadOnlyList<FoundUserDTO>> SearchAsync(Guid userId, string? name, CancellationToken ct = default)
        {
            var typed = name?.Trim().ToLowerInvariant() ?? "";
            if (typed.Length == 0)
                throw new AppValidationException("Type their username first.");
            if (typed.Length > 50)
                return []; // no name is that long, and the comparison below costs length squared

            // Nearly every short name is one typo from every other, so those must be exact.
            var typos = typed.Length < 3 ? 0 : typed.Length < 5 ? 1 : 2;
            return (await friends.FindByNameAsync(userId, typed, ct))
                .Select(c => (Person: c, Name: c.Username.ToLowerInvariant()))
                .Select(c => (c.Person, c.Name, Exact: c.Name == typed || c.Person.ImmutableName == typed,
                    Edits: Edits(typed, c.Name)))
                .Where(c => c.Exact || c.Edits <= typos || (typed.Length >= 3 && c.Name.StartsWith(typed, StringComparison.Ordinal)))
                .OrderByDescending(c => c.Exact).ThenBy(c => c.Edits).ThenBy(c => c.Name, StringComparer.Ordinal)
                .Take(5)
                .Select(c => new FoundUserDTO
                {
                    UserId = c.Person.UserId, Username = c.Person.Username,
                    ProfileImageUrl = c.Person.ProfileImageUrl, Exact = c.Exact,
                })
                .ToList();
        }

        /// <summary>Letters added, dropped, changed or swapped with their neighbour to get from one to the other.</summary>
        private static int Edits(string a, string b)
        {
            var d = new int[a.Length + 1, b.Length + 1];
            for (var i = 0; i <= a.Length; i++) d[i, 0] = i;
            for (var j = 0; j <= b.Length; j++) d[0, j] = j;
            for (var i = 1; i <= a.Length; i++)
                for (var j = 1; j <= b.Length; j++)
                {
                    d[i, j] = Math.Min(Math.Min(d[i - 1, j], d[i, j - 1]) + 1, d[i - 1, j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
                    if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1])
                        d[i, j] = Math.Min(d[i, j], d[i - 2, j - 2] + 1);
                }
            return d[a.Length, b.Length];
        }

        public async Task<FriendRequestResultDTO> RequestAsync(Guid userId, SendFriendRequestDTO dto, CancellationToken ct = default)
        {
            var other = await users.GetByIdAsync(dto.UserId, ct: ct) ?? throw new NotFoundException("That player no longer exists.");
            if (other.Id == userId)
                throw new AppValidationException("That's you.");
            if (await friends.FindBlockAsync(userId, other.Id, ct) is not null)
                throw new ConflictException($"You've blocked {other.Username}. Unblock them first.");
            // Deliberately not "they blocked you".
            if (other.Id == GuestAccount.Id || await friends.FindBlockAsync(other.Id, userId, ct) is not null)
                throw new ConflictException($"You can't send {other.Username} a friend request.");

            var pair = await friends.FindAsync(userId, other.Id, ct);
            if (pair is null)
            {
                friends.Add(new Friendship(userId, other.Id, Now));
                await friends.SaveChangesAsync(ct);
                await hub.Clients.User(other.Id.ToString()).FriendRequestReceived(await NameAsync(userId, ct));
                return new FriendRequestResultDTO { Username = other.Username };
            }

            // They asked first: asking back is a yes.
            if (pair.AcceptedAt is null && pair.RequestedById != userId)
                await AcceptAsync(userId, pair, ct);
            return new FriendRequestResultDTO { Username = other.Username, Accepted = pair.AcceptedAt is not null };
        }

        public async Task AcceptAsync(Guid userId, Guid otherId, CancellationToken ct = default)
        {
            var pair = await friends.FindAsync(userId, otherId, ct);
            if (pair is { AcceptedAt: not null }) return;
            // Your own request isn't yours to accept; to you there is no request here.
            if (pair is null || pair.RequestedById == userId)
                throw new NotFoundException("That friend request is no longer there.");
            await AcceptAsync(userId, pair, ct);
        }

        /// <summary>Declines, cancels or unfriends — whatever the two have. Nothing there is already done.</summary>
        public async Task RemoveAsync(Guid userId, Guid otherId, CancellationToken ct = default)
        {
            if (await friends.FindAsync(userId, otherId, ct) is not { } pair) return;
            friends.Remove(pair);
            await friends.SaveChangesAsync(ct);
        }

        public async Task BlockAsync(Guid userId, Guid otherId, CancellationToken ct = default)
        {
            if (otherId == userId)
                throw new AppValidationException("You can't block yourself.");
            if (!await users.ExistsAsync(otherId, ct))
                throw new NotFoundException("That player no longer exists.");
            if (await friends.FindBlockAsync(userId, otherId, ct) is not null) return;

            // One save: never blocked and still friends.
            if (await friends.FindAsync(userId, otherId, ct) is { } pair) friends.Remove(pair);
            friends.AddBlock(new UserBlock { BlockerId = userId, BlockedId = otherId, CreatedAt = Now });
            await friends.SaveChangesAsync(ct);
        }

        public async Task UnblockAsync(Guid userId, Guid otherId, CancellationToken ct = default)
        {
            if (await friends.FindBlockAsync(userId, otherId, ct) is not { } block) return;
            friends.RemoveBlock(block);
            await friends.SaveChangesAsync(ct);
        }

        /// <summary>
        /// Tells a friend who is online about the lobby the caller is in. An invite is only useful
        /// now, so everything that would make it a dead link is refused here, with the reason.
        /// </summary>
        public async Task InviteToLobbyAsync(Guid userId, Guid friendId, string roomCode, CancellationToken ct = default)
        {
            if (await friends.FindAsync(userId, friendId, ct) is not { AcceptedAt: not null })
                throw new ConflictException("You can only invite your friends.");
            var friend = await users.GetByIdAsync(friendId, ct: ct)
                ?? throw new NotFoundException("That player no longer exists.");

            var players = await lobbies.GetParticipantsAsync(roomCode);
            if (players.All(p => p.UserId != userId))
                throw new ConflictException("You're not in that lobby any more.");
            if (players.Any(p => p.UserId == friendId))
                throw new ConflictException($"{friend.Username} is already here.");
            if (await lobbies.CheckSessionAsync(roomCode, friendId) is { CanJoin: false } refusal)
                throw new ConflictException(refusal.Message ?? "They can't join this lobby.");
            if (!online.IsOnline(friendId))
                throw new ConflictException($"{friend.Username} isn't online any more.");

            await notifications.CreateWithLinkAsync(friendId, InviteNotificationType, "Come and play",
                $"{await NameAsync(userId, ct)} invited you to their lobby.",
                $"/multiplayer/lobby/{Uri.EscapeDataString(roomCode)}", ct);
        }

        private async Task AcceptAsync(Guid userId, Friendship pair, CancellationToken ct)
        {
            pair.AcceptedAt = Now;
            await friends.SaveChangesAsync(ct);
            await notifications.CreateWithLinkAsync(pair.RequestedById, NotificationType, "You're friends now",
                $"{await NameAsync(userId, ct)} accepted your friend request.", PagePath, ct);
        }

        private async Task<string> NameAsync(Guid userId, CancellationToken ct) =>
            (await users.GetByIdAsync(userId, ct: ct))?.Username ?? "Someone";
    }
}
