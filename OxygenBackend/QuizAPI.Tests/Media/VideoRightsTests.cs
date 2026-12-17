using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.DTOs.Media;
using QuizAPI.Exceptions;
using QuizAPI.Models.Media;
using QuizAPI.Repositories;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Media;
using QuizAPI.Services.Moderation;
using Xunit;

namespace QuizAPI.Tests.Media;

/// <summary>
/// The author's word that they may use a video (ADR 0052), and what taking a video down removes:
/// the whole cut, never one part of it, and the source file blocked from coming back.
/// docs/media/copyright.md, docs/media/video-cuts.md.
/// </summary>
public class VideoRightsTests
{
    [Fact]
    public async Task Nothing_is_uploaded_without_the_rights_confirmation()
    {
        var w = new VideoWorld();
        await using var ctx = w.Context();

        var ex = await Assert.ThrowsAsync<AppValidationException>(() => w.Videos(ctx).StartSourceUploadAsync(
            VideoWorld.Author, new VideoSourceUploadCM { ByteSize = 1000, ContentType = "video/mp4" }));
        Assert.Equal(VideoCutService.RightsRequired, ex.Message);
    }

    [Fact]
    public async Task A_cut_of_an_uploaded_video_needs_it_too_and_keeps_the_record()
    {
        var w = new VideoWorld();
        var source = await w.UploadSource(VideoWorld.Author);

        await using (var ctx = w.Context())
            await Assert.ThrowsAsync<AppValidationException>(() => w.Videos(ctx).RequestCutAsync(VideoWorld.Author,
                new VideoCutCM { SourceAssetId = source, StartMs = 0, StopMs = 8_000, EndMs = 12_000 }));

        var cut = await w.Cut((await w.RequestCut(VideoWorld.Author, source)).Id);
        Assert.Equal(w.Media.Clock.GetUtcNow().UtcDateTime, cut.RightsConfirmedAt);
        Assert.Equal(VideoWorld.Author, cut.RequestedById);
        // The source is swept after a day; the cut remembers what it was, for a takedown.
        Assert.Equal((await w.Assets()).Single(a => a.Id == source).ContentHash, cut.SourceContentHash);
    }

    private static ModerationService Moderation(VideoWorld w, QuizAPI.Data.ApplicationDbContext ctx)
    {
        var notifications = new Mock<INotificationService>();
        return new ModerationService(new ModerationRepository(ctx), new MediaRepository(ctx), w.Media.Storage, notifications.Object,
            Mock.Of<IAuditService>(), Microsoft.Extensions.Options.Options.Create(new ModerationOptions()), w.Media.Clock,
            NullLogger<ModerationService>.Instance);
    }

    [Fact]
    public async Task Removing_one_part_of_a_video_removes_the_whole_cut_and_the_question_loses_it()
    {
        var w = new VideoWorld();
        var cutId = await w.ReadyCut(VideoWorld.Author);
        var questionId = await w.SaveQuestion(VideoWorld.Author, cutId);
        var cut = await w.Cut(cutId);

        await using (var ctx = w.Context())
            await Moderation(w, ctx).RemoveMediaAsync(Guid.NewGuid(), cut.LeadUpAssetId!.Value);

        // All three parts: the reveal is most of the clip, and the stop frame a still of it.
        var parts = (await w.Assets()).Where(a => a.Id == cut.LeadUpAssetId || a.Id == cut.RevealAssetId || a.Id == cut.StopFrameAssetId).ToList();
        Assert.Equal(3, parts.Count);
        Assert.All(parts, p => Assert.NotNull(p.RemovedAt));
        Assert.All(parts, p => Assert.False(w.Media.Storage.Objects.ContainsKey(p.StorageKey)));

        var q = await w.Question(questionId);
        Assert.Null(q.MediaAssetId);
        Assert.Null(q.RevealUrl);
        Assert.Null(q.StopFrameUrl);
        Assert.Null(q.VideoCutId);
        Assert.False(q.IsVideoReady);

        // And no save can put it back.
        var after = await w.Cut(cutId);
        Assert.Equal(VideoCutStatus.Failed, after.Status);
        await Assert.ThrowsAsync<AppValidationException>(() => w.SaveQuestion(VideoWorld.Author, cutId));
    }

    [Fact]
    public async Task A_removed_videos_source_cant_be_uploaded_again_even_after_the_sweep()
    {
        var w = new VideoWorld();
        var cutId = await w.ReadyCut(VideoWorld.Author, seed: 7);
        await w.SaveQuestion(VideoWorld.Author, cutId);
        var cut = await w.Cut(cutId);

        // The sweep has taken the source (a day later): only the cut's hash remembers it.
        await using (var ctx = w.Context())
        {
            ctx.MediaAssets.Remove(await ctx.MediaAssets.SingleAsync(a => a.Id == cut.SourceAssetId));
            await ctx.SaveChangesAsync();
        }

        await using (var ctx = w.Context())
            await Moderation(w, ctx).RemoveMediaAsync(Guid.NewGuid(), cut.RevealAssetId!.Value);

        var tombstone = (await w.Assets()).Single(a => a.ContentHash == cut.SourceContentHash);
        Assert.NotNull(tombstone.RemovedAt);

        // The same file, uploaded again by anyone.
        var ex = await Assert.ThrowsAsync<AppValidationException>(() => w.UploadSource(VideoWorld.OtherAuthor, seed: 7));
        Assert.Contains("removed by moderators", ex.Message);
    }
}
