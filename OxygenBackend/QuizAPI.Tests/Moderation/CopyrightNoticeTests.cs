using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.Data;
using QuizAPI.DTOs.Moderation;
using QuizAPI.Exceptions;
using QuizAPI.Models.Moderation;
using QuizAPI.Repositories;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Email;
using QuizAPI.Services.Moderation;
using Xunit;

namespace QuizAPI.Tests.Moderation;

/// <summary>
/// The takedown channel (docs/media/copyright.md, ADR 0053): a rights holder's notice from the public
/// form, and the moderator's decision — the media taken down everywhere and blocked, the author told,
/// the claimant answered — or a rejection with a reason. Built on <see cref="ModerationWorld"/>: an
/// author's quiz with a cover and a question sharing one image.
/// </summary>
public class CopyrightNoticeTests
{
    private sealed class World
    {
        public readonly ModerationWorld M = new();
        public readonly List<(string To, string Subject, string Text)> Emails = new();

        public CopyrightNoticeService Service(ApplicationDbContext ctx)
        {
            var sender = new Mock<IEmailSender>();
            sender.Setup(e => e.SendAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
                .Callback<string, string, string, string?, CancellationToken>((to, subject, _, text, _) => Emails.Add((to, subject, text ?? "")))
                .Returns(Task.CompletedTask);
            var notifications = new Mock<INotificationService>();
            notifications.Setup(n => n.CreateAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
                .Callback<Guid, string, string, string, CancellationToken>((u, _, t, m, _) => M.Sent.Add((u, t, m)))
                .ReturnsAsync(new QuizAPI.DTOs.Notification.NotificationDTO());
            var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["App:FrontendBaseUrl"] = "https://oxygenquiz.test",
            }).Build();
            return new CopyrightNoticeService(new CopyrightNoticeRepository(ctx), new ModerationRepository(ctx), M.Moderation(ctx),
                notifications.Object, sender.Object, Mock.Of<IAuditService>(), config, M.Clock, NullLogger<CopyrightNoticeService>.Instance);
        }

        public async Task<T> With<T>(Func<CopyrightNoticeService, Task<T>> f)
        {
            await using var ctx = M.Context();
            return await f(Service(ctx));
        }

        public async Task With(Func<CopyrightNoticeService, Task> f)
        {
            await using var ctx = M.Context();
            await f(Service(ctx));
        }

        public SubmitCopyrightNoticeCM Valid(string? link = null) => new()
        {
            ClaimantName = "Dana Rights",
            ClaimantEmail = "dana@studio.example",
            OnBehalfOf = "Example Studios",
            Work = "The film \"Colours\" (2019), scene at 00:41:10",
            ContentUrl = link ?? $"https://oxygenquiz.com/q/{M.QuizId}/colours",
            Details = "Question 1 uses a still from our film.",
            GoodFaith = true,
            Accurate = true,
            Signature = "Dana Rights",
        };

        public Task<CopyrightNotice> Notice() =>
            M.With(c => c.CopyrightNotices.AsNoTracking().SingleAsync());
    }

    // ── Sending one ─────────────────────────────────────────────────────────────────────

    [Fact]
    public async Task A_notice_needs_contact_details_the_work_a_link_and_both_statements()
    {
        var w = new World();
        var broken = new Func<SubmitCopyrightNoticeCM, SubmitCopyrightNoticeCM>[]
        {
            cm => { cm.ClaimantName = " "; return cm; },
            cm => { cm.ClaimantEmail = "not-an-email"; return cm; },
            cm => { cm.Work = null; return cm; },
            cm => { cm.ContentUrl = "oxygenquiz.com/q/1"; return cm; },      // not a full link
            cm => { cm.ContentUrl = "javascript:alert(1)"; return cm; },
            cm => { cm.GoodFaith = false; return cm; },
            cm => { cm.Accurate = false; return cm; },
            cm => { cm.Signature = ""; return cm; },
            cm => { cm.Work = new string('x', CopyrightNotice.MaxTextLength + 1); return cm; },
        };
        foreach (var breakIt in broken)
            await Assert.ThrowsAsync<AppValidationException>(() => w.With(s => s.SubmitAsync(breakIt(w.Valid()))));

        Assert.Equal(0, await w.M.With(c => c.CopyrightNotices.CountAsync()));
    }

    [Fact]
    public async Task A_notice_is_stored_with_its_reference_and_the_quiz_read_from_the_link()
    {
        var w = new World();
        var receipt = await w.With(s => s.SubmitAsync(w.Valid()));

        var notice = await w.Notice();
        Assert.Equal(CopyrightNoticeService.ReferenceOf(notice.Id), receipt.Reference);
        Assert.Matches("^CN-[0-9A-F]{8}$", receipt.Reference);
        Assert.Equal(w.M.QuizId, notice.QuizId);
        Assert.Equal(CopyrightNoticeStatus.Open, notice.Status);
        // No mail on receipt: the form takes any address, and that would make us mail strangers.
        Assert.Empty(w.Emails);
    }

    [Theory]
    [InlineData("https://oxygenquiz.com/quiz/{0}/play")]
    [InlineData("https://www.oxygenquiz.com/q/{0}")]
    [InlineData("https://oxygenquiz.com/dashboard/quiz/{0}?tab=questions")]
    public async Task Every_page_of_ours_that_names_a_quiz_is_understood(string pattern)
    {
        var w = new World();
        await w.With(s => s.SubmitAsync(w.Valid(string.Format(pattern, w.M.QuizId))));
        Assert.Equal(w.M.QuizId, (await w.Notice()).QuizId);
    }

    [Fact]
    public async Task A_share_link_is_resolved_to_its_quiz_and_an_unknown_page_to_none()
    {
        var w = new World();
        await w.M.With(async c =>
        {
            var quiz = await c.Quizzes.SingleAsync(z => z.Id == w.M.QuizId);
            quiz.ShareToken = "abc123";
            return await c.SaveChangesAsync();
        });
        await w.With(s => s.SubmitAsync(w.Valid("https://oxygenquiz.com/play/shared/abc123")));
        await w.With(s => s.SubmitAsync(w.Valid("https://oxygenquiz.com/choose-quiz")));

        var quizIds = await w.M.With(c => c.CopyrightNotices.OrderBy(n => n.ReceivedAt).ThenBy(n => n.QuizId == null).Select(n => n.QuizId).ToListAsync());
        Assert.Contains(w.M.QuizId, quizIds);
        Assert.Contains(null, quizIds);
    }

    [Fact]
    public async Task A_bot_that_fills_the_hidden_field_is_answered_but_nothing_is_kept()
    {
        var w = new World();
        var cm = w.Valid();
        cm.Website = "http://spam.example";

        var receipt = await w.With(s => s.SubmitAsync(cm));

        Assert.StartsWith("CN-", receipt.Reference);
        Assert.Equal(0, await w.M.With(c => c.CopyrightNotices.CountAsync()));
    }

    // ── The queue ───────────────────────────────────────────────────────────────────────

    [Fact]
    public async Task An_open_notice_lists_the_linked_quizs_media_to_choose_from()
    {
        var w = new World();
        await w.With(s => s.SubmitAsync(w.Valid()));

        var notice = Assert.Single(await w.With(s => s.ListAsync(CopyrightNoticeStatus.Open)));
        Assert.Equal("Colours", notice.QuizTitle);
        Assert.Collection(notice.Media,
            cover => { Assert.True(cover.IsCover); Assert.Equal(w.M.AssetId, cover.AssetId); },
            question => { Assert.Equal(w.M.QuestionId, question.QuestionId); Assert.Equal("author", question.Author); });
        Assert.Equal(1, await w.With(s => s.CountOpenAsync()));
    }

    // ── Deciding ────────────────────────────────────────────────────────────────────────

    [Fact]
    public async Task Removing_takes_the_media_down_everywhere_tells_the_author_and_answers_the_claimant()
    {
        var w = new World();
        await w.With(s => s.SubmitAsync(w.Valid()));
        var id = (await w.Notice()).Id;

        await w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Removed", QuestionId = w.M.QuestionId, Note = "Still from the film." }));

        // The file is gone from the question and from the cover that shared it, and can't come back.
        Assert.Null((await w.M.Question(w.M.QuestionId)).MediaAssetId);
        Assert.Null((await w.M.Quiz(w.M.QuizId)).CoverAssetId);
        Assert.NotNull((await w.M.With(c => c.MediaAssets.AsNoTracking().SingleAsync(a => a.Id == w.M.AssetId))).RemovedAt);
        Assert.Empty(w.M.Storage.Objects);

        var notice = await w.Notice();
        Assert.Equal(CopyrightNoticeOutcome.Removed, notice.Outcome);
        Assert.Equal(ModerationWorld.Author, notice.AuthorId);
        Assert.Equal(w.M.AssetId, notice.RemovedAssetId);

        var told = Assert.Single(w.M.Sent, n => n.UserId == ModerationWorld.Author);
        Assert.Contains("copyright", told.Message);
        Assert.Contains("Still from the film.", told.Message);
        Assert.DoesNotContain("Dana", told.Message); // the author is told why, not who

        var mail = Assert.Single(w.Emails);
        Assert.Equal("dana@studio.example", mail.To);
        Assert.Contains("removed", mail.Subject);
        Assert.Contains(CopyrightNoticeService.ReferenceOf(id), mail.Text);
    }

    [Fact]
    public async Task Removing_can_also_hold_every_quiz_the_question_is_in()
    {
        var w = new World();
        await w.With(s => s.SubmitAsync(w.Valid()));
        var id = (await w.Notice()).Id;

        await w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Removed", QuestionId = w.M.QuestionId, HoldQuiz = true }));

        Assert.NotNull((await w.M.Quiz(w.M.QuizId)).ModerationHeldAt);
        Assert.NotNull((await w.M.Quiz(w.M.OtherQuizId)).ModerationHeldAt);
    }

    [Fact]
    public async Task Removing_needs_something_to_remove()
    {
        var w = new World();
        await w.With(s => s.SubmitAsync(w.Valid("https://oxygenquiz.com/choose-quiz")));
        var id = (await w.Notice()).Id;

        await Assert.ThrowsAsync<AppValidationException>(() => w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Removed" })));
        // No quiz in the link: no cover to point at.
        await Assert.ThrowsAsync<AppValidationException>(() => w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Removed", Cover = true })));
        // A question without media.
        await Assert.ThrowsAsync<AppValidationException>(() => w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Removed", QuestionId = w.M.StaffQuestionId })));
        Assert.Equal(CopyrightNoticeStatus.Open, (await w.Notice()).Status);
    }

    [Fact]
    public async Task Rejecting_needs_a_reason_removes_nothing_and_tells_the_claimant_why()
    {
        var w = new World();
        await w.With(s => s.SubmitAsync(w.Valid()));
        var id = (await w.Notice()).Id;

        await Assert.ThrowsAsync<AppValidationException>(() => w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Rejected" })));

        await w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Rejected", Note = "We couldn't find your film in that quiz." }));

        Assert.NotNull((await w.M.Question(w.M.QuestionId)).MediaAssetId);
        Assert.Empty(w.M.Sent);
        var mail = Assert.Single(w.Emails);
        Assert.Contains("We couldn't find your film in that quiz.", mail.Text);
        Assert.Equal(CopyrightNoticeOutcome.Rejected, (await w.Notice()).Outcome);
    }

    [Fact]
    public async Task A_decided_notice_cant_be_decided_again()
    {
        var w = new World();
        await w.With(s => s.SubmitAsync(w.Valid()));
        var id = (await w.Notice()).Id;
        await w.With(s => s.ResolveAsync(ModerationWorld.Staff, id, new ResolveCopyrightNoticeCM { Outcome = "Rejected", Note = "No." }));

        await Assert.ThrowsAsync<ConflictException>(() => w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Removed", QuestionId = w.M.QuestionId })));
        await Assert.ThrowsAsync<AppValidationException>(() => w.With(s => s.ResolveAsync(ModerationWorld.Staff, id,
            new ResolveCopyrightNoticeCM { Outcome = "Upheld" })));
    }

    [Fact]
    public async Task Removals_count_against_the_author_for_the_repeat_infringer_rule()
    {
        var w = new World();
        await w.With(s => s.SubmitAsync(w.Valid()));
        await w.With(async s => await s.ResolveAsync(ModerationWorld.Staff, (await w.Notice()).Id,
            new ResolveCopyrightNoticeCM { Outcome = "Removed", QuestionId = w.M.QuestionId }));

        // The author's next question with media, and a new notice about it.
        await w.M.With(async c =>
        {
            var asset = new QuizAPI.Models.Media.MediaAsset
            {
                Id = Guid.NewGuid(), ContentHash = new string('c', 64), Kind = QuizAPI.Models.Media.MediaKind.Image,
                StorageKey = "images/c.webp", Url = "https://media.test/images/c.webp", ContentType = "image/webp",
                CreatedAt = DateTime.UtcNow, FirstAttachedAt = DateTime.UtcNow,
            };
            c.MediaAssets.Add(asset);
            var q = await c.Questions.SingleAsync(x => x.Id == w.M.QuestionId);
            (q.MediaAssetId, q.MediaUrl, q.MediaType) = (asset.Id, asset.Url, QuizAPI.Models.QuestionMediaType.Image);
            return await c.SaveChangesAsync();
        });
        await w.With(s => s.SubmitAsync(w.Valid()));

        var open = Assert.Single(await w.With(s => s.ListAsync(CopyrightNoticeStatus.Open)));
        Assert.Equal(1, Assert.Single(open.Media, m => m.QuestionId == w.M.QuestionId).AuthorRemovals);
    }
}
