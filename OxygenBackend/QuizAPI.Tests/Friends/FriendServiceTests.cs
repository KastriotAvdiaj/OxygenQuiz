using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.Controllers.Users.Services.UserStatsService;
using QuizAPI.Data;
using QuizAPI.DTOs.Friends;
using QuizAPI.Exceptions;
using QuizAPI.Hubs;
using QuizAPI.Hubs.Clients;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.Repositories;
using QuizAPI.Services;
using QuizAPI.Services.AccountClosure;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Email;
using QuizAPI.Services.Friends;
using QuizAPI.Services.QuizSessionServices;
using QuizAPI.Tests.TestSupport;
using Xunit;

namespace QuizAPI.Tests.Friends;

/// <summary>Friend requests, friendships and blocks (docs/auth/friends.md), on the real repositories.</summary>
public class FriendServiceTests
{
    private readonly ApplicationDbContext _db = new(
        new DbContextOptionsBuilder<ApplicationDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options,
        new TestCurrentUserService());
    private readonly List<(Guid To, string Message)> _told = [];
    private readonly List<(Guid To, string? Link)> _invited = [];
    private readonly OnlineUsers _online = new();
    private readonly InMemoryQuizSessionManager _lobbies = new();
    private readonly FriendRepository _repo;
    private readonly FriendService _sut;
    private readonly Guid _ana, _ben;

    public FriendServiceTests()
    {
        var notifications = new Mock<INotificationService>();
        notifications
            .Setup(n => n.CreateWithLinkAsync(It.IsAny<Guid>(), "friend", It.IsAny<string>(), It.IsAny<string>(), "/my-dashboard/friends", It.IsAny<CancellationToken>()))
            .Callback((Guid to, string _, string _, string message, string? _, CancellationToken _) => _told.Add((to, message)));
        notifications
            .Setup(n => n.CreateWithLinkAsync(It.IsAny<Guid>(), "lobby-invite", It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
            .Callback((Guid to, string _, string _, string _, string? link, CancellationToken _) => _invited.Add((to, link)));
        var hub = new Mock<IHubContext<NotificationHub, INotificationClient>>();
        hub.Setup(h => h.Clients.User(It.IsAny<string>())).Returns((string to) =>
        {
            var client = new Mock<INotificationClient>();
            client.Setup(c => c.FriendRequestReceived(It.IsAny<string>()))
                .Callback((string from) => _told.Add((Guid.Parse(to), $"{from} asked")));
            return client.Object;
        });
        _repo = new FriendRepository(_db);
        _sut = new FriendService(_repo, new UserRepository(_db), notifications.Object, TimeProvider.System, _online, _lobbies, hub.Object,
            new UserStatsService(_db, NullLogger<UserStatsService>.Instance), new MatchRepository(_db));
        _ana = Account("Ana");
        _ben = Account("Ben");
    }

    private Guid Account(string name, Guid? id = null)
    {
        var user = new User
        {
            Id = id ?? Guid.NewGuid(), Username = name, ImmutableName = name.ToLowerInvariant(),
            Email = $"{name}@example.com", PasswordHash = "x", ProfileImageUrl = string.Empty,
        };
        _db.Users.Add(user);
        _db.SaveChanges();
        return user.Id;
    }

    private Task<FriendRequestResultDTO> Ask(Guid from, Guid to) => _sut.RequestAsync(from, new() { UserId = to });
    private static IEnumerable<string> Names(IEnumerable<FriendUserDTO> list) => list.Select(u => u.Username);

    [Fact]
    public async Task A_request_waits_until_it_is_accepted_and_both_answers_are_announced()
    {
        await Ask(_ana, _ben);

        Assert.Equal(["Ben"], Names((await _repo.GetOverviewAsync(_ana)).Sent));
        var bens = await _repo.GetOverviewAsync(_ben);
        Assert.Equal(["Ana"], Names(bens.Received));
        Assert.Empty(bens.Friends);

        await _sut.AcceptAsync(_ben, _ana);

        Assert.Equal(["Ben"], Names((await _repo.GetOverviewAsync(_ana)).Friends));
        bens = await _repo.GetOverviewAsync(_ben);
        Assert.Equal(["Ana"], Names(bens.Friends));
        Assert.Empty(bens.Received);
        Assert.Equal([(_ben, "Ana asked"), (_ana, "Ben accepted your friend request.")], _told);
    }

    [Fact]
    public async Task Asking_twice_is_one_request_and_one_notification()
    {
        await Ask(_ana, _ben);
        Assert.False((await Ask(_ana, _ben)).Accepted);

        Assert.Single(_db.Friendships);
        Assert.Single(_told);
    }

    [Fact]
    public async Task Asking_someone_who_already_asked_you_accepts()
    {
        await Ask(_ana, _ben);

        Assert.True((await Ask(_ben, _ana)).Accepted);

        Assert.Equal(["Ben"], Names((await _repo.GetOverviewAsync(_ana)).Friends));
        Assert.Single(_db.Friendships);
    }

    [Fact]
    public async Task You_cant_accept_your_own_request_or_one_that_isnt_there()
    {
        await Assert.ThrowsAsync<NotFoundException>(() => _sut.AcceptAsync(_ben, _ana));
        await Ask(_ana, _ben);

        await Assert.ThrowsAsync<NotFoundException>(() => _sut.AcceptAsync(_ana, _ben));

        Assert.Empty((await _repo.GetOverviewAsync(_ana)).Friends);
    }

    [Fact]
    public async Task Declining_and_unfriending_leave_nothing_and_tell_nobody()
    {
        await Ask(_ana, _ben);
        await _sut.RemoveAsync(_ben, _ana);
        Assert.Empty(_db.Friendships);

        await Ask(_ana, _ben);
        await _sut.AcceptAsync(_ben, _ana);
        _told.Clear();
        await _sut.RemoveAsync(_ana, _ben);

        Assert.Empty(_db.Friendships);
        Assert.Empty(_told);
    }

    [Fact]
    public async Task A_block_ends_the_friendship_and_refuses_new_requests_without_saying_why()
    {
        await Ask(_ana, _ben);
        await _sut.AcceptAsync(_ben, _ana);
        _told.Clear();

        await _sut.BlockAsync(_ben, _ana);

        Assert.Empty(_db.Friendships);
        var refused = await Assert.ThrowsAsync<ConflictException>(() => Ask(_ana, _ben));
        Assert.Equal("You can't send Ben a friend request.", refused.Message);
        Assert.Empty((await _repo.GetOverviewAsync(_ana)).Blocked); // nothing on Ana's side shows it
        Assert.Equal(["Ana"], Names((await _repo.GetOverviewAsync(_ben)).Blocked));
        Assert.Empty(_told);

        // The one who blocked is told to undo it, not left guessing.
        Assert.Contains("Unblock", (await Assert.ThrowsAsync<ConflictException>(() => Ask(_ben, _ana))).Message);

        await _sut.UnblockAsync(_ben, _ana);
        await Ask(_ana, _ben);
        Assert.Single(_db.Friendships);
    }

    [Fact]
    public async Task Who_cant_be_asked()
    {
        var guest = Account("guest", GuestAccount.Id);

        await Assert.ThrowsAsync<AppValidationException>(() => Ask(_ana, _ana));
        await Assert.ThrowsAsync<NotFoundException>(() => Ask(_ana, Guid.NewGuid()));
        await Assert.ThrowsAsync<ConflictException>(() => Ask(_ana, guest));
        await Assert.ThrowsAsync<AppValidationException>(() => _sut.BlockAsync(_ana, _ana));
        Assert.Empty(_db.Friendships);
    }

    [Fact]
    public async Task A_closing_account_drops_out_of_the_lists_comes_back_with_it_and_goes_for_good_when_anonymised()
    {
        await Ask(_ana, _ben);
        await _sut.AcceptAsync(_ben, _ana);
        await _sut.BlockAsync(_ana, Account("Cat"));
        await _sut.BlockAsync(Account("Dan"), _ana);
        var closure = new AccountClosureService(_db, new Mock<IAuditService>().Object,
            Options.Create(new AccountClosureOptions { GracePeriodDays = 30 }), NullLogger<AccountClosureService>.Instance,
            new Mock<IEmailSender>().Object, new ConfigurationBuilder().Build(), new InMemoryMessageRepository());

        await closure.RequestClosureAsync(_ana);
        Assert.Empty((await _repo.GetOverviewAsync(_ben)).Friends);
        await closure.CancelClosureAsync(_ana);
        Assert.Equal(["Ana"], Names((await _repo.GetOverviewAsync(_ben)).Friends));

        await closure.RequestClosureAsync(_ana);
        (await _db.Users.IgnoreQueryFilters().SingleAsync(u => u.Id == _ana)).DeletionRequestedAt = DateTime.UtcNow.AddDays(-31);
        await _db.SaveChangesAsync();
        Assert.Equal(1, await closure.AnonymisePendingAsync());

        Assert.Empty(_db.Friendships);
        Assert.Empty(_db.UserBlocks);
    }

    private async Task<string[]> Found(string name) =>
        (await _sut.SearchAsync(_ana, name)).Select(u => u.Exact ? $"{u.Username}!" : u.Username).ToArray();

    [Fact]
    public async Task A_name_search_puts_the_exact_name_first_and_then_the_closest()
    {
        foreach (var name in new[] { "Kalotina", "Kaloti", "Koloti", "Marcus" }) Account(name);

        Assert.Equal(["Kaloti!", "Koloti", "Kalotina"], await Found(" kaLOTI "));
        Assert.Equal(["Kaloti", "Koloti"], await Found("klaoti"));      // two letters swapped: one typo, and two
        Assert.Equal(["Kaloti", "Koloti", "Kalotina"], await Found("kalot")); // the last is only its start
        Assert.Equal(["Ben!"], await Found("ben"));
        Assert.Equal(["Ben"], await Found("bne"));
        Assert.Empty(await Found("be"));                                 // too short to guess from
        Assert.Empty(await Found("nobody"));
        Assert.Empty(await Found(new string('k', 5000)));
        await Assert.ThrowsAsync<AppValidationException>(() => Found(" "));
    }

    [Fact]
    public async Task A_name_search_finds_the_signup_name_and_at_most_five()
    {
        (await _db.Users.SingleAsync(u => u.Id == _ben)).Username = "Zorro_the_Great";
        await _db.SaveChangesAsync();
        Assert.Equal(["Zorro_the_Great!"], await Found("ben"));

        for (var i = 0; i < 7; i++) Account($"player{i}");
        Assert.Equal(5, (await Found("player")).Length);
    }

    [Fact]
    public async Task A_name_search_leaves_out_yourself_the_guest_closed_accounts_and_who_blocked_you()
    {
        Account("guest", GuestAccount.Id);
        var gone = Account("Gone");
        (await _db.Users.SingleAsync(u => u.Id == gone)).IsDeleted = true;
        await _sut.BlockAsync(_ben, _ana);

        foreach (var name in new[] { "ana", "guest", "gone", "ben" }) Assert.Empty(await Found(name));

        Assert.Equal(["Ana"], (await _sut.SearchAsync(_ben, "ana")).Select(u => u.Username)); // to unblock them
    }

    private async Task BefriendAsync(Guid one, Guid other)
    {
        await Ask(one, other);
        await _sut.AcceptAsync(other, one);
    }

    [Fact]
    public async Task Online_is_shown_to_friends_only_and_lasts_until_the_last_tab_closes()
    {
        var cat = Account("Cat");
        await BefriendAsync(_ana, _ben);
        await Ask(cat, _ana);
        _online.Connected(_ben);
        _online.Connected(_ben); // a second tab
        _online.Connected(cat);

        var anas = await _sut.GetOverviewAsync(_ana);
        Assert.True(anas.Friends.Single().Online);
        Assert.False(anas.Received.Single().Online);

        _online.Disconnected(_ben);
        Assert.True((await _sut.GetOverviewAsync(_ana)).Friends.Single().Online);
        _online.Disconnected(_ben);
        Assert.False((await _sut.GetOverviewAsync(_ana)).Friends.Single().Online);
    }

    [Fact]
    public async Task A_friends_profile_counts_their_plays_and_matches_and_strangers_get_none()
    {
        _db.Quizzes.Add(new Quiz { Id = 1, Title = "Capitals", Format = QuizFormat.Classic });
        var match = new QuizAPI.Models.Quiz.Match { Id = Guid.NewGuid(), QuizId = 1, HostUserId = _ben, StartedAt = DateTime.UtcNow, WinnerUserId = _ben };
        _db.Matches.Add(match);
        _db.QuizSessions.AddRange(
            new QuizSession { Id = Guid.NewGuid(), UserId = _ben, QuizId = 1, MatchId = match.Id, IsCompleted = true },
            new QuizSession { Id = Guid.NewGuid(), UserId = _ben, QuizId = 1, IsCompleted = true },
            new QuizSession { Id = Guid.NewGuid(), UserId = _ana, QuizId = 1, IsCompleted = true });
        await _db.SaveChangesAsync();

        await Assert.ThrowsAsync<NotFoundException>(() => _sut.GetProfileAsync(_ana, _ben));
        await Ask(_ana, _ben); // a request isn't a friendship
        await Assert.ThrowsAsync<NotFoundException>(() => _sut.GetProfileAsync(_ana, _ben));
        await _sut.AcceptAsync(_ben, _ana);

        var profile = await _sut.GetProfileAsync(_ana, _ben);
        Assert.Equal(("Ben", 2, 1, 1), (profile.Username, profile.QuizzesPlayed, profile.MatchesPlayed, profile.MatchesWon));

        await _sut.BlockAsync(_ben, _ana);
        await Assert.ThrowsAsync<NotFoundException>(() => _sut.GetProfileAsync(_ana, _ben));
    }

    [Fact]
    public async Task An_online_friend_is_invited_to_the_lobby_you_are_in()
    {
        await BefriendAsync(_ana, _ben);
        await _lobbies.CreateSessionAsync("ROOM01", "Ana's", 2, _ana, "Ana", "a1");
        _online.Connected(_ben);

        await _sut.InviteToLobbyAsync(_ana, _ben, "ROOM01");

        Assert.Equal([(_ben, "/multiplayer/lobby/ROOM01")], _invited);
    }

    [Fact]
    public async Task An_invite_that_would_lead_nowhere_is_refused_with_the_reason()
    {
        var cat = Account("Cat");
        await BefriendAsync(_ana, _ben);
        await _lobbies.CreateSessionAsync("ROOM01", "Ana's", 2, _ana, "Ana", "a1");
        _online.Connected(cat);
        async Task<string> Refused(Guid from, Guid to, string room = "ROOM01") =>
            (await Assert.ThrowsAsync<ConflictException>(() => _sut.InviteToLobbyAsync(from, to, room))).Message;

        Assert.Contains("only invite your friends", await Refused(_ana, cat)); // online, but a stranger
        await Ask(_ana, cat);
        Assert.Contains("only invite your friends", await Refused(_ana, cat)); // a request isn't a friendship
        Assert.Contains("isn't online", await Refused(_ana, _ben));
        _online.Connected(_ben);
        Assert.Contains("not in that lobby", await Refused(_ana, _ben, "NOROOM"));
        Assert.Contains("not in that lobby", await Refused(_ben, _ana));
        await _lobbies.AddParticipantAsync("ROOM01", cat, "Cat", "c1");
        Assert.Contains("full", await Refused(_ana, _ben));
        await _lobbies.RemoveParticipantAsync("ROOM01", "Cat");
        await _lobbies.AddParticipantAsync("ROOM01", _ben, "Ben", "b1");
        Assert.Contains("already here", await Refused(_ana, _ben));
        Assert.Empty(_invited);
    }
}
