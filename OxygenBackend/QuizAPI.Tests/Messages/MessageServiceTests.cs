using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.Data;
using QuizAPI.DTOs.Messages;
using QuizAPI.Exceptions;
using QuizAPI.Hubs;
using QuizAPI.Hubs.Clients;
using QuizAPI.Models;
using QuizAPI.Models.Friends;
using QuizAPI.Models.Moderation;
using QuizAPI.Repositories;
using QuizAPI.Services.AccountClosure;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Email;
using QuizAPI.Services.Messages;
using QuizAPI.Tests.TestSupport;
using Xunit;

namespace QuizAPI.Tests.Messages;

/// <summary>Messages between friends and reports of them (docs/auth/messages.md).</summary>
public class MessageServiceTests
{
    private readonly ApplicationDbContext _db = new(
        new DbContextOptionsBuilder<ApplicationDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options,
        new TestCurrentUserService());
    private readonly InMemoryMessageRepository _store = new();
    private readonly NotificationRepository _bell;
    private readonly Mock<IHubContext<NotificationHub, INotificationClient>> _hub = new();
    private readonly Mock<INotificationClient> _client = new();
    private readonly MessageService _sut;
    private readonly MessageReportService _reports;
    private readonly Guid _ana, _ben;
    private static int ThisYear => DateTime.UtcNow.Year;

    public MessageServiceTests()
    {
        _hub.Setup(h => h.Clients.User(It.IsAny<string>())).Returns(_client.Object);
        _bell = new NotificationRepository(_db);
        var notifications = new NotificationService(_bell, _hub.Object, NullLogger<NotificationService>.Instance);
        _sut = new MessageService(_store, new FriendRepository(_db), new UserRepository(_db), _hub.Object, TimeProvider.System);
        _reports = new MessageReportService(_store, new MessageReportRepository(_db), new ModerationRepository(_db),
            notifications, new Mock<IAuditService>().Object, TimeProvider.System);
        _ana = Account("Ana", 1990);
        _ben = Account("Ben", 1990);
        Befriend(_ana, _ben);
    }

    private Guid Account(string name, int? birthYear)
    {
        var user = new User
        {
            Id = Guid.NewGuid(), Username = name, ImmutableName = name.ToLowerInvariant(), BirthYear = birthYear,
            Email = $"{name}@example.com", PasswordHash = "x", ProfileImageUrl = string.Empty,
        };
        _db.Users.Add(user);
        _db.SaveChanges();
        return user.Id;
    }

    private void Befriend(Guid one, Guid other)
    {
        _db.Friendships.Add(new Friendship(one, other, DateTime.UtcNow) { AcceptedAt = DateTime.UtcNow });
        _db.SaveChanges();
    }

    private void Unfriend()
    {
        _db.Friendships.RemoveRange(_db.Friendships);
        _db.SaveChanges();
    }

    private async Task<IEnumerable<(Guid, int)>> UnreadOf(Guid user) =>
        (await _sut.GetOverviewAsync(user)).Conversations.Where(c => c.Unread > 0).Select(c => (c.UserId, c.Unread));
    private async Task<IEnumerable<string>> Read(Guid user, Guid other) => (await _sut.GetAsync(user, other)).Messages.Select(m => m.Text);

    [Fact]
    public async Task A_message_reaches_the_friend_oldest_first_and_waits_until_it_is_read()
    {
        await _sut.SendAsync(_ana, _ben, "  hi  ");
        var second = await _sut.SendAsync(_ana, _ben, "are you there?");

        Assert.Equal(["hi", "are you there?"], await Read(_ben, _ana));
        Assert.All((await _sut.GetAsync(_ben, _ana)).Messages, m => Assert.False(m.Mine));
        Assert.All((await _sut.GetAsync(_ana, _ben)).Messages, m => Assert.True(m.Mine));
        Assert.Equal([(_ana, 2)], await UnreadOf(_ben));
        Assert.Empty(await UnreadOf(_ana));
        // Two messages, one toast.
        _client.Verify(c => c.MessageReceived(_ana, "Ana", true), Times.Once);
        _client.Verify(c => c.MessageReceived(_ana, "Ana", false), Times.Once);
        Assert.Empty(await _bell.GetForUserAsync(_ben, unreadOnly: false));

        await _sut.MarkReadAsync(_ben, _ana, second.Id);

        Assert.Empty(await UnreadOf(_ben));
        await _sut.SendAsync(_ana, _ben, "good");
        Assert.Equal([(_ana, 1)], await UnreadOf(_ben)); // only what came after the one that was read
        _client.Verify(c => c.MessageReceived(_ana, "Ana", true), Times.Exactly(2));
    }

    [Fact]
    public async Task Typing_is_told_to_a_friend_who_could_read_the_message_and_to_nobody_else()
    {
        var young = Account("Cleo", ThisYear - 15);
        var unasked = Account("Dan", null);
        Befriend(_ana, young);
        Befriend(_ana, unasked);

        await _sut.TypingAsync(_ana, young);
        await _sut.TypingAsync(young, _ana);
        await _sut.TypingAsync(_ana, unasked);
        _client.Verify(c => c.FriendTyping(It.IsAny<Guid>()), Times.Never);

        await _sut.TypingAsync(_ana, _ben);
        _client.Verify(c => c.FriendTyping(_ana), Times.Once);

        Unfriend();
        await _sut.TypingAsync(_ana, _ben);
        _client.Verify(c => c.FriendTyping(_ana), Times.Once);
    }

    [Fact]
    public async Task The_list_shows_each_last_message_newest_first_and_keeps_who_is_no_longer_a_friend()
    {
        var cleo = Account("Cleo", 1990);
        Befriend(_ben, cleo);
        await _sut.SendAsync(_ana, _ben, "first");
        await _sut.SendAsync(cleo, _ben, "second");
        await _sut.SendAsync(_ben, _ana, "third");
        Unfriend();

        var list = (await _sut.GetOverviewAsync(_ben)).Conversations;
        Assert.Equal([("Ana", "third", true, 0), ("Cleo", "second", false, 1)],
            list.Select(c => (c.Username, c.Last!.Text, c.Last.Mine, c.Unread)));

        // A closed account's conversation can't be opened, so it isn't offered.
        _db.Users.Single(u => u.Id == cleo).IsDeleted = true;
        await _db.SaveChangesAsync();
        Assert.Equal(["Ana"], (await _sut.GetOverviewAsync(_ben)).Conversations.Select(c => c.Username));
    }

    [Fact]
    public async Task Older_messages_come_a_page_at_a_time()
    {
        for (var i = 0; i < MessageService.PageSize + 1; i++) await _sut.SendAsync(_ana, _ben, $"{i}");

        var newest = await _sut.GetAsync(_ben, _ana);
        Assert.True(newest.HasOlder);
        Assert.Equal("1", newest.Messages[0].Text);
        var older = await _sut.GetAsync(_ben, _ana, newest.Messages[0].Id);
        Assert.False(older.HasOlder);
        Assert.Equal(["0"], older.Messages.Select(m => m.Text));
    }

    [Fact]
    public async Task Only_friends_write_but_what_was_written_stays_readable()
    {
        await Assert.ThrowsAsync<AppValidationException>(() => _sut.SendAsync(_ana, _ben, "   "));
        await Assert.ThrowsAsync<AppValidationException>(() => _sut.SendAsync(_ana, _ben, new string('x', 1001)));
        await _sut.SendAsync(_ana, _ben, "hi");
        Unfriend();

        await Assert.ThrowsAsync<ConflictException>(() => _sut.SendAsync(_ana, _ben, "hello?"));
        var conversation = await _sut.GetAsync(_ben, _ana);
        Assert.Equal(["hi"], conversation.Messages.Select(m => m.Text));
        Assert.NotNull(conversation.ClosedBecause);

        var stranger = Account("Cleo", 1990);
        await Assert.ThrowsAsync<ConflictException>(() => _sut.SendAsync(stranger, _ben, "hi"));
        await Assert.ThrowsAsync<NotFoundException>(() => _sut.GetAsync(stranger, _ben));
    }

    [Theory]
    [InlineData(17, "Allowed")]
    [InlineData(16, "TooYoung")] // may still be 15 until their birthday
    [InlineData(12, "TooYoung")]
    public async Task The_birth_year_decides_and_is_asked_once(int yearsAgo, string expected)
    {
        var dan = Account("Dan", null);
        Befriend(_ana, dan);
        await _sut.SendAsync(_ana, dan, "hi Dan");

        // Not asked yet: told there is something, shown nothing, and can't answer.
        var unasked = await _sut.GetAsync(dan, _ana);
        Assert.Equal("Unknown", unasked.Age);
        Assert.Empty(unasked.Messages);
        var listed = Assert.Single((await _sut.GetOverviewAsync(dan)).Conversations);
        Assert.Equal(1, listed.Unread);
        Assert.Null(listed.Last);
        await Assert.ThrowsAsync<ForbiddenException>(() => _sut.SendAsync(dan, _ana, "hi"));

        await _sut.SetBirthYearAsync(dan, ThisYear - yearsAgo);
        await Assert.ThrowsAsync<ConflictException>(() => _sut.SetBirthYearAsync(dan, 1980));

        var asked = await _sut.GetAsync(dan, _ana);
        Assert.Equal(expected, asked.Age);
        if (expected == "Allowed")
        {
            Assert.Equal(["hi Dan"], asked.Messages.Select(m => m.Text));
            return;
        }
        Assert.Empty(_store.Messages); // not kept for a birthday
        await Assert.ThrowsAsync<ForbiddenException>(() => _sut.SendAsync(dan, _ana, "hi"));
        await Assert.ThrowsAsync<ConflictException>(() => _sut.SendAsync(_ana, dan, "still there?"));
    }

    [Fact]
    public async Task A_report_copies_the_message_and_ten_before_it_until_it_is_decided()
    {
        for (var i = 0; i < 15; i++)
            await (i % 2 == 0 ? _sut.SendAsync(_ana, _ben, $"{i}") : _sut.SendAsync(_ben, _ana, $"{i}"));
        await _sut.SendAsync(_ana, _ben, "something awful");
        var awful = _store.Messages[^1].Id;
        await _sut.SendAsync(_ana, _ben, "after it");
        Unfriend(); // ending the friendship protects nobody

        await _reports.ReportAsync(_ben, new() { MessageId = awful, Reason = "Offensive" });
        await Assert.ThrowsAsync<ConflictException>(() => _reports.ReportAsync(_ben, new() { MessageId = awful, Reason = "Spam" }));
        await _store.DeleteAllOfAsync(_ana); // the copy doesn't depend on the original

        var moderator = Guid.NewGuid();
        var report = Assert.Single(await _reports.ListAsync(moderator, ReportStatus.Open));
        Assert.Equal(("Ben", "Ana"), (report.Reporter, report.Sender));
        Assert.Equal(11, report.Messages.Count);
        Assert.Equal(("5", "something awful"), (report.Messages[0].Text, report.Messages[^1].Text));

        await _reports.ResolveAsync(moderator, report.Id, new() { Outcome = "Upheld", Note = "Be kind." });

        var decided = Assert.Single(await _reports.ListAsync(moderator, ReportStatus.Resolved));
        Assert.Empty(decided.Messages);
        Assert.Equal(1, decided.SenderUpheld);
        Assert.Null(_db.MessageReports.Single().TranscriptJson);
        Assert.Contains((await _bell.GetForUserAsync(_ana, true)), n => n.Message.Contains("Be kind."));
        Assert.Contains((await _bell.GetForUserAsync(_ben, true)), n => n.Title == "Your report was reviewed");
        await Assert.ThrowsAsync<ConflictException>(() => _reports.ResolveAsync(moderator, report.Id, new() { Outcome = "Rejected" }));
    }

    [Fact]
    public async Task Only_the_one_who_got_a_message_reports_it_and_never_judges_it()
    {
        await _sut.SendAsync(_ana, _ben, "hi");
        var id = _store.Messages[0].Id;
        var stranger = Account("Cleo", 1990);
        ReportMessageDTO Report(string? messageId = null, string reason = "Spam") => new() { MessageId = messageId ?? id, Reason = reason };

        await Assert.ThrowsAsync<NotFoundException>(() => _reports.ReportAsync(stranger, Report()));
        await Assert.ThrowsAsync<NotFoundException>(() => _reports.ReportAsync(_ana, Report())); // your own
        await Assert.ThrowsAsync<NotFoundException>(() => _reports.ReportAsync(_ben, Report("nonsense")));
        await Assert.ThrowsAsync<AppValidationException>(() => _reports.ReportAsync(_ben, Report(reason: "WrongAnswer")));
        await Assert.ThrowsAsync<AppValidationException>(() => _reports.ReportAsync(_ben, Report(reason: "Other")));

        await _reports.ReportAsync(_ben, Report());
        // Ana is a moderator: she isn't shown who reported her, and can't dismiss it.
        Assert.Empty(await _reports.ListAsync(_ana, ReportStatus.Open));
        Assert.Equal(0, await _reports.CountOpenAsync(_ana));
        Assert.Equal(1, await _reports.CountOpenAsync(Guid.NewGuid()));
        await Assert.ThrowsAsync<NotFoundException>(() =>
            _reports.ResolveAsync(_ana, _db.MessageReports.Single().Id, new() { Outcome = "Rejected" }));
    }

    [Fact]
    public async Task Closing_an_account_deletes_its_messages_and_waits_while_they_cant_be()
    {
        await _sut.SendAsync(_ana, _ben, "hi");
        var closure = new AccountClosureService(_db, new Mock<IAuditService>().Object,
            Options.Create(new AccountClosureOptions { GracePeriodDays = 30 }), NullLogger<AccountClosureService>.Instance,
            new Mock<IEmailSender>().Object, new ConfigurationBuilder().Build(), _store);
        await closure.RequestClosureAsync(_ana);
        var ana = _db.Users.IgnoreQueryFilters().Single(u => u.Id == _ana);
        ana.DeletionRequestedAt = DateTime.UtcNow.AddDays(-31);
        await _db.SaveChangesAsync();

        _store.Down = true;
        Assert.Equal(0, await closure.AnonymisePendingAsync());
        Assert.Null(ana.AnonymisedAt);

        _store.Down = false;
        Assert.Equal(1, await closure.AnonymisePendingAsync());
        Assert.Empty(_store.Messages);
        Assert.Null(ana.BirthYear);
    }

    [Fact]
    public async Task Without_a_message_store_messages_say_so_and_an_account_can_still_close()
    {
        var none = new MessageRepository(new ConfigurationBuilder().Build(), NullLogger<MessageRepository>.Instance);
        await Assert.ThrowsAsync<ServiceUnavailableException>(() => none.ListConversationsAsync(_ana));
        await none.DeleteAllOfAsync(_ana);
    }
}
