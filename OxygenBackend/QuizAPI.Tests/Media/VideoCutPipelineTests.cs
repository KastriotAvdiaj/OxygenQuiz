using Microsoft.EntityFrameworkCore;
using QuizAPI.DTOs.Media;
using QuizAPI.Exceptions;
using QuizAPI.Models;
using QuizAPI.Models.Media;
using QuizAPI.Services.Media;
using Xunit;

namespace QuizAPI.Tests.Media;

/// <summary>
/// The video behind a what-happens-next question, from the author's upload to the sweep
/// (docs/media/video-cuts.md): what the source may be, where it goes, how a cut becomes three
/// ordinary assets, how a question saved before the cut finished gets them, and what the sweep
/// keeps. ffmpeg itself is faked here; <see cref="FfmpegVideoToolsTests"/> runs the real one.
/// </summary>
public class VideoCutPipelineTests
{
    // ── The source upload ────────────────────────────────────────────────────

    [Fact]
    public async Task With_signing_storage_the_browser_uploads_straight_to_it()
    {
        var w = new VideoWorld();
        await using var ctx = w.Context();

        var start = await w.Videos(ctx).StartSourceUploadAsync(VideoWorld.Author, new VideoSourceUploadCM { RightsConfirmed = true, ByteSize = 50_000_000, ContentType = "video/quicktime" });

        Assert.False(start.ThroughApi);
        Assert.StartsWith("https://upload.test/incoming/", start.UploadUrl);
        // The PUT must carry the type it was signed with.
        Assert.Equal("video/quicktime", start.ContentType);
    }

    [Fact]
    public async Task Without_signing_storage_the_upload_goes_through_the_api()
    {
        var w = new VideoWorld();
        w.Media.Storage.SupportsDirectUpload = false;
        await using var ctx = w.Context();

        var start = await w.Videos(ctx).StartSourceUploadAsync(VideoWorld.Author, new VideoSourceUploadCM { RightsConfirmed = true, ByteSize = 1000 });

        Assert.True(start.ThroughApi);
        Assert.Equal($"media/video-sources/{start.UploadId}/content", start.UploadUrl);
        Assert.Equal("video/mp4", start.ContentType);
    }

    [Fact]
    public async Task A_source_over_200_MB_is_refused_before_it_is_sent()
    {
        var w = new VideoWorld();
        await using var ctx = w.Context();

        var ex = await Assert.ThrowsAsync<AppValidationException>(() => w.Videos(ctx).StartSourceUploadAsync(
            VideoWorld.Author, new VideoSourceUploadCM { RightsConfirmed = true, ByteSize = 200L * 1024 * 1024 + 1 }));
        Assert.Contains("200 MB", ex.Message);
    }

    [Fact]
    public async Task A_fourth_waiting_source_is_refused()
    {
        var w = new VideoWorld();
        for (var i = 1; i <= 3; i++) await w.UploadSource(VideoWorld.Author, seed: i);
        await using var ctx = w.Context();

        await Assert.ThrowsAsync<QuotaExceededException>(() => w.Videos(ctx).StartSourceUploadAsync(
            VideoWorld.Author, new VideoSourceUploadCM { RightsConfirmed = true, ByteSize = 1000 }));
    }

    [Fact]
    public async Task A_source_used_in_a_saved_question_stops_counting_as_waiting()
    {
        var w = new VideoWorld();
        for (var i = 1; i <= 2; i++) await w.UploadSource(VideoWorld.Author, seed: i);
        await w.SaveQuestion(VideoWorld.Author, await w.ReadyCut(VideoWorld.Author, seed: 3));
        await using var ctx = w.Context();

        // Two waiting, one used: a third may start.
        var start = await w.Videos(ctx).StartSourceUploadAsync(VideoWorld.Author, new VideoSourceUploadCM { RightsConfirmed = true, ByteSize = 1000 });
        Assert.NotEqual(Guid.Empty, start.UploadId);
    }

    [Fact]
    public async Task A_completed_upload_that_isnt_a_video_is_refused_and_deleted()
    {
        var w = new VideoWorld();
        Guid uploadId;
        await using (var ctx = w.Context())
            uploadId = (await w.Videos(ctx).StartSourceUploadAsync(VideoWorld.Author, new VideoSourceUploadCM { RightsConfirmed = true, ByteSize = 10 })).UploadId;
        var key = VideoStorageKeys.Source(VideoWorld.Author, uploadId);
        w.Media.Storage.Objects[key] = ("<html>"u8.ToArray(), "video/mp4");
        w.Tools.NextProbe = null;

        await using (var ctx = w.Context())
            await Assert.ThrowsAsync<AppValidationException>(() => w.Videos(ctx).CompleteSourceUploadAsync(VideoWorld.Author, uploadId));

        Assert.False(w.Media.Storage.Objects.ContainsKey(key));
        Assert.Empty(await w.Assets());
    }

    [Fact]
    public async Task A_source_over_3_minutes_is_refused()
    {
        var w = new VideoWorld();
        var ex = await Assert.ThrowsAsync<AppValidationException>(() => w.UploadSource(VideoWorld.Author, durationMs: 181_000));
        Assert.Contains("3 minutes", ex.Message);
    }

    [Fact]
    public async Task A_completed_source_is_recorded_without_a_url()
    {
        var w = new VideoWorld();
        var id = await w.UploadSource(VideoWorld.Author, durationMs: 42_000);

        var source = (await w.Assets()).Single(a => a.Id == id);
        Assert.Equal(MediaKind.Video, source.Kind);
        Assert.StartsWith(VideoStorageKeys.SourcePrefix, source.StorageKey);
        // Never served: it holds the answer.
        Assert.Equal(string.Empty, source.Url);
        Assert.Equal(42_000, source.DurationMs);
        Assert.Null(source.FirstAttachedAt);
    }

    [Fact]
    public async Task The_same_file_uploaded_twice_is_one_source()
    {
        var w = new VideoWorld();
        var first = await w.UploadSource(VideoWorld.Author, seed: 7);
        var second = await w.UploadSource(VideoWorld.Author, seed: 7);

        Assert.Equal(first, second);
        Assert.Single(w.Media.Storage.Objects.Keys, k => k.StartsWith(VideoStorageKeys.SourcePrefix));
    }

    [Fact]
    public async Task The_same_file_again_after_its_stored_copy_went_is_stored_anew_and_cuts()
    {
        var w = new VideoWorld();
        var first = await w.UploadSource(VideoWorld.Author, seed: 7);
        foreach (var k in w.Media.Storage.Objects.Keys.Where(k => k.StartsWith(VideoStorageKeys.SourcePrefix)).ToList())
            w.Media.Storage.Objects.Remove(k); // the record stayed, the file didn't

        var second = await w.UploadSource(VideoWorld.Author, seed: 7);
        var cut = await w.RequestCut(VideoWorld.Author, second);
        await w.Runner().RunAsync(cut.Id);

        Assert.Equal(first, second);
        Assert.Single(w.Media.Storage.Objects.Keys, k => k.StartsWith(VideoStorageKeys.SourcePrefix));
        await using var ctx = w.Context();
        Assert.Equal(VideoCutStatus.Ready, (await ctx.VideoCuts.SingleAsync()).Status);
    }

    [Fact]
    public async Task A_part_stored_with_a_relative_url_gets_a_real_one_when_cut_again()
    {
        // Disk storage once gave the worker's files "/uploads/media/…" URLs (DiskMediaStorageTests):
        // they loaded from nowhere, and the same bytes cut again kept handing them out.
        var w = new VideoWorld();
        w.Tools.SameBytesEachCut = true;
        var source = await w.UploadSource(VideoWorld.Author);
        var first = await w.RequestCut(VideoWorld.Author, source);
        await w.Runner().RunAsync(first.Id);
        await using (var ctx = w.Context())
        {
            foreach (var part in ctx.MediaAssets.Where(a => a.StorageKey.StartsWith("videos/") || a.StorageKey.StartsWith("images/")))
                part.Url = "/uploads/media/" + part.StorageKey;
            await ctx.SaveChangesAsync();
        }

        var again = await w.RequestCut(VideoWorld.Author, source);
        await w.Runner().RunAsync(again.Id);

        await using var check = w.Context();
        var cut = await check.VideoCuts.SingleAsync(c => c.Id == again.Id);
        Assert.Equal((await check.VideoCuts.SingleAsync(c => c.Id == first.Id)).LeadUpAssetId, cut.LeadUpAssetId); // the same part
        var leadUp = await check.MediaAssets.SingleAsync(a => a.Id == cut.LeadUpAssetId);
        Assert.Equal($"https://media.test/{leadUp.StorageKey}", leadUp.Url);
    }

    [Fact]
    public async Task A_part_whose_file_went_is_stored_again_when_cut_again()
    {
        var w = new VideoWorld();
        w.Tools.SameBytesEachCut = true;
        var source = await w.UploadSource(VideoWorld.Author);
        var first = await w.RequestCut(VideoWorld.Author, source);
        await w.Runner().RunAsync(first.Id);
        var parts = w.Media.Storage.Objects.Keys.Where(k => k.StartsWith("videos/") || k.StartsWith("images/")).ToList();
        foreach (var k in parts) w.Media.Storage.Objects.Remove(k); // the records stayed, the files didn't

        var again = await w.RequestCut(VideoWorld.Author, source);
        await w.Runner().RunAsync(again.Id);

        Assert.All(parts, k => Assert.True(w.Media.Storage.Objects.ContainsKey(k), $"{k} is stored again"));
    }

    [Fact]
    public async Task Someone_elses_upload_cant_be_completed()
    {
        var w = new VideoWorld();
        Guid uploadId;
        await using (var ctx = w.Context())
            uploadId = (await w.Videos(ctx).StartSourceUploadAsync(VideoWorld.Author, new VideoSourceUploadCM { RightsConfirmed = true, ByteSize = 10 })).UploadId;
        w.Media.Storage.Objects[VideoStorageKeys.Source(VideoWorld.Author, uploadId)] = (VideoWorld.SourceBytes(1), "video/mp4");

        // The key is built from the caller's own id, so the other author finds nothing there.
        await using (var ctx = w.Context())
            await Assert.ThrowsAsync<AppValidationException>(() => w.Videos(ctx).CompleteSourceUploadAsync(VideoWorld.OtherAuthor, uploadId));
    }

    // ── Asking for a cut ─────────────────────────────────────────────────────

    [Theory]
    [InlineData(0, 8_000, 12_000, null)]
    [InlineData(5_000, 4_000, 12_000, "in that order")]
    [InlineData(0, 500, 12_000, "at least 1 s before it stops")]
    [InlineData(0, 8_000, 8_500, "reveal must be at least 1 s")]
    [InlineData(0, 10_000, 26_000, "at most 25 seconds")]
    [InlineData(30_000, 38_000, 41_000, "past the end")]
    public async Task A_cut_obeys_the_rules(int start, int stop, int end, string? refusal)
    {
        var w = new VideoWorld();
        var source = await w.UploadSource(VideoWorld.Author, durationMs: 40_000);

        if (refusal is null)
        {
            var cut = await w.RequestCut(VideoWorld.Author, source, start, stop, end);
            Assert.Equal("Processing", cut.Status);
            Assert.Equal([cut.Id], w.Queue.Enqueued);
        }
        else
        {
            var ex = await Assert.ThrowsAsync<AppValidationException>(() => w.RequestCut(VideoWorld.Author, source, start, stop, end));
            Assert.Contains(refusal, ex.Message);
            Assert.Empty(w.Queue.Enqueued);
        }
    }

    [Fact]
    public async Task Only_the_uploader_can_cut_a_source()
    {
        var w = new VideoWorld();
        var source = await w.UploadSource(VideoWorld.Author);

        await Assert.ThrowsAsync<AppValidationException>(() => w.RequestCut(VideoWorld.OtherAuthor, source));
    }

    // ── The worker ───────────────────────────────────────────────────────────

    [Fact]
    public async Task The_worker_turns_a_cut_into_a_lead_up_a_reveal_and_a_stop_frame()
    {
        var w = new VideoWorld();
        var cutId = await w.ReadyCut(VideoWorld.Author);

        var cut = await w.Cut(cutId);
        Assert.Equal(VideoCutStatus.Ready, cut.Status);
        Assert.Equal(8_000, cut.LeadUpDurationMs);
        var assets = (await w.Assets()).ToDictionary(a => a.Id);
        Assert.Equal(MediaKind.Video, assets[cut.LeadUpAssetId!.Value].Kind);
        Assert.StartsWith("videos/", assets[cut.RevealAssetId!.Value].StorageKey);
        Assert.Equal(MediaService.VideoContentType, assets[cut.RevealAssetId!.Value].ContentType);
        // The frame went through the image pipeline: WebP, with a thumbnail.
        Assert.Equal(MediaKind.Image, assets[cut.StopFrameAssetId!.Value].Kind);
        Assert.NotNull(assets[cut.StopFrameAssetId!.Value].ThumbUrl);
    }

    [Fact]
    public async Task A_question_saved_while_the_cut_runs_waits_and_is_attached_when_it_is_done()
    {
        var w = new VideoWorld();
        var cut = await w.RequestCut(VideoWorld.Author, await w.UploadSource(VideoWorld.Author));
        var questionId = await w.SaveQuestion(VideoWorld.Author, cut.Id);

        var waiting = await w.Question(questionId);
        Assert.Equal(cut.Id, waiting.VideoCutId);
        Assert.False(waiting.IsVideoReady);
        Assert.Null(waiting.MediaUrl);

        await w.Runner().RunAsync(cut.Id);

        var ready = await w.Question(questionId);
        Assert.True(ready.IsVideoReady);
        Assert.Equal(QuestionMediaType.Video, ready.MediaType);
        Assert.Equal(8_000, ready.LeadUpDurationMs);
        Assert.NotNull(ready.MediaCountedAt);
        // The author walked away; they are told.
        Assert.Contains(w.Notifications, n => n.UserId == VideoWorld.Author && n.Title == "Your video is ready");
    }

    [Fact]
    public async Task A_failed_cut_tells_the_author_whose_question_was_waiting()
    {
        var w = new VideoWorld();
        w.Tools.FailCut = true;
        var cut = await w.RequestCut(VideoWorld.Author, await w.UploadSource(VideoWorld.Author));
        var questionId = await w.SaveQuestion(VideoWorld.Author, cut.Id);

        await w.Runner().RunAsync(cut.Id);

        Assert.Equal(VideoCutStatus.Failed, (await w.Cut(cut.Id)).Status);
        Assert.False((await w.Question(questionId)).IsVideoReady);
        Assert.Contains(w.Notifications, n => n.Title == "Your video couldn't be prepared");
    }

    [Fact]
    public async Task A_cut_whose_source_was_swept_fails_asking_for_a_new_upload()
    {
        var w = new VideoWorld();
        var cut = await w.RequestCut(VideoWorld.Author, await w.UploadSource(VideoWorld.Author));
        foreach (var key in w.Media.Storage.Objects.Keys.Where(k => k.StartsWith(VideoStorageKeys.SourcePrefix)).ToList())
            w.Media.Storage.Objects.Remove(key);

        await w.Runner().RunAsync(cut.Id);

        var failed = await w.Cut(cut.Id);
        Assert.Equal(VideoCutStatus.Failed, failed.Status);
        Assert.Contains("upload it again", failed.Error);
        Assert.Equal(0, w.Tools.Cuts);
    }

    // ── Attaching ────────────────────────────────────────────────────────────

    [Fact]
    public async Task A_ready_cut_is_one_item_against_the_day_and_three_files_against_storage()
    {
        var w = new VideoWorld();
        var cutId = await w.ReadyCut(VideoWorld.Author);
        var questionId = await w.SaveQuestion(VideoWorld.Author, cutId);

        await using var ctx = w.Context();
        var status = await w.Media.Uploads(ctx).GetQuotaStatusAsync(VideoWorld.Author);
        Assert.Equal(1, status.UsedToday);

        var cut = await w.Cut(cutId);
        var parts = (await w.Assets()).Where(a => a.Id == cut.LeadUpAssetId || a.Id == cut.RevealAssetId || a.Id == cut.StopFrameAssetId);
        Assert.Equal(parts.Sum(a => a.ByteSize), status.StorageUsedBytes);
        Assert.True((await w.Question(questionId)).IsVideoReady);
    }

    [Fact]
    public async Task Someone_elses_cut_cant_be_put_on_a_question()
    {
        var w = new VideoWorld();
        var cutId = await w.ReadyCut(VideoWorld.Author);

        await Assert.ThrowsAsync<AppValidationException>(() => w.SaveQuestion(VideoWorld.OtherAuthor, cutId));
    }

    [Fact]
    public async Task A_copy_of_a_saved_question_shares_its_video()
    {
        // Copying someone's Public question into your quiz copies its video too (ADR 0030 for images).
        var w = new VideoWorld();
        var cutId = await w.ReadyCut(VideoWorld.Author);
        await w.SaveQuestion(VideoWorld.Author, cutId);

        var copyId = await w.SaveQuestion(VideoWorld.OtherAuthor, cutId);

        Assert.True((await w.Question(copyId)).IsVideoReady);
    }

    [Fact]
    public async Task A_failed_cut_cant_be_put_on_a_question()
    {
        var w = new VideoWorld();
        w.Tools.FailCut = true;
        var cut = await w.RequestCut(VideoWorld.Author, await w.UploadSource(VideoWorld.Author));
        await w.Runner().RunAsync(cut.Id);

        var ex = await Assert.ThrowsAsync<AppValidationException>(() => w.SaveQuestion(VideoWorld.Author, cut.Id));
        Assert.Contains("couldn't be prepared", ex.Message);
    }

    [Fact]
    public async Task A_video_part_cant_be_attached_to_an_ordinary_question()
    {
        var w = new VideoWorld();
        var cut = await w.Cut(await w.ReadyCut(VideoWorld.Author));

        var ex = await Assert.ThrowsAsync<AppValidationException>(() => w.Media.AddQuestion(VideoWorld.Author, cut.RevealAssetId));
        Assert.Contains("What happens next?", ex.Message);
    }

    // ── The sweep ────────────────────────────────────────────────────────────

    [Fact]
    public async Task The_sweep_keeps_a_saved_questions_reveal_and_stop_frame_and_drops_its_source()
    {
        var w = new VideoWorld();
        var cutId = await w.ReadyCut(VideoWorld.Author);
        await w.SaveQuestion(VideoWorld.Author, cutId);
        var cut = await w.Cut(cutId);

        w.Media.Clock.Advance(TimeSpan.FromHours(25).TotalSeconds);
        await using (var ctx = w.Context()) await w.Media.Sweeper(ctx).RunAsync();
        // A second run: the 7-day stamp would be the first thing to catch a part wrongly unused.
        w.Media.Clock.Advance(TimeSpan.FromDays(8).TotalSeconds);
        await using (var ctx = w.Context()) await w.Media.Sweeper(ctx).RunAsync();

        var left = (await w.Assets()).Select(a => a.Id).ToHashSet();
        Assert.Contains(cut.LeadUpAssetId!.Value, left);
        Assert.Contains(cut.RevealAssetId!.Value, left);
        Assert.Contains(cut.StopFrameAssetId!.Value, left);
        Assert.DoesNotContain(cut.SourceAssetId!.Value, left);
        Assert.DoesNotContain(w.Media.Storage.Objects.Keys, k => k.StartsWith(VideoStorageKeys.SourcePrefix));
    }

    [Fact]
    public async Task An_abandoned_cut_and_everything_it_made_are_swept_after_a_day()
    {
        var w = new VideoWorld();
        var cutId = await w.ReadyCut(VideoWorld.Author);

        w.Media.Clock.Advance(TimeSpan.FromHours(23).TotalSeconds);
        await using (var ctx = w.Context()) await w.Media.Sweeper(ctx).RunAsync();
        Assert.Equal(4, (await w.Assets()).Count);   // source + three parts, still inside the day

        w.Media.Clock.Advance(TimeSpan.FromHours(2).TotalSeconds);
        MediaSweeper.Result result;
        await using (var ctx = w.Context()) result = await w.Media.Sweeper(ctx).RunAsync();

        Assert.Equal(1, result.DeletedCuts);
        Assert.Empty(await w.Assets());
        Assert.Empty(w.Media.Storage.Objects);
        await using var check = w.Context();
        Assert.Empty(check.VideoCuts);
        _ = cutId;
    }
}
