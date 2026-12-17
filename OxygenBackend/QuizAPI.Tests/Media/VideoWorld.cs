using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.Data;
using QuizAPI.DTOs.Media;
using QuizAPI.DTOs.Notification;
using QuizAPI.Models;
using QuizAPI.Models.Media;
using QuizAPI.Repositories;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Media;

namespace QuizAPI.Tests.Media;

/// <summary>
/// <see cref="MediaWorld"/> plus what a what-happens-next video needs: a fake ffmpeg, a queue that
/// remembers what it was given, the worker's runner wired through a real service scope, and the
/// notifications it sends. Each call gets a fresh DbContext, as each request does.
/// </summary>
internal sealed class VideoWorld
{
    public static readonly Guid Author = Guid.Parse("aaaaaaaa-0000-0000-0000-000000000001");
    public static readonly Guid OtherAuthor = Guid.Parse("aaaaaaaa-0000-0000-0000-000000000002");

    public readonly MediaWorld Media = new();
    public readonly FakeVideoTools Tools = new();
    public readonly RecordingQueue Queue = new();
    public readonly List<(Guid UserId, string Title, string Message)> Notifications = new();

    public ApplicationDbContext Context() => Media.Context();

    public VideoCutService Videos(ApplicationDbContext ctx) => new(
        new VideoCutRepository(ctx), new MediaRepository(ctx), Media.Storage, Tools, Queue,
        Options.Create(Media.Options), Media.Clock, NullLogger<VideoCutService>.Instance);

    /// <summary>The worker's runner, resolving its per-cut services from a real scope.</summary>
    public VideoCutRunner Runner()
    {
        var services = new ServiceCollection();
        services.AddScoped(_ => Context());
        services.AddScoped<IMediaRepository, MediaRepository>();
        services.AddScoped<IVideoCutRepository, VideoCutRepository>();
        services.AddSingleton<IMediaStorage>(Media.Storage);
        services.AddSingleton<IVideoTools>(Tools);
        services.AddSingleton<TimeProvider>(Media.Clock);
        services.AddSingleton(Options.Create(Media.Options));
        services.AddSingleton<ILoggerFactory, NullLoggerFactory>();
        services.AddSingleton(typeof(ILogger<>), typeof(NullLogger<>));
        services.AddScoped<IMediaQuotaPolicy>(_ => Mock.Of<IMediaQuotaPolicy>(p =>
            p.GetQuotaAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()) == Task.FromResult(Media.Quota)));
        services.AddScoped<IMediaService, MediaService>();
        services.AddScoped<IMediaAttachmentService, MediaAttachmentService>();
        services.AddScoped<INotificationService>(_ => Notifier());
        var provider = services.BuildServiceProvider();
        return new VideoCutRunner(provider.GetRequiredService<IServiceScopeFactory>(), NullLogger<VideoCutRunner>.Instance);
    }

    private INotificationService Notifier()
    {
        var mock = new Mock<INotificationService>();
        mock.Setup(n => n.CreateAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Callback<Guid, string, string, string, CancellationToken>((u, _, t, m, _) => Notifications.Add((u, t, m)))
            .ReturnsAsync(new NotificationDTO());
        return mock.Object;
    }

    /// <summary>Uploads a source video the way the editor does — start, PUT, complete — and
    /// returns its asset id. <paramref name="seed"/> makes the bytes (and so the asset) distinct.</summary>
    public async Task<Guid> UploadSource(Guid author, int durationMs = 20_000, int seed = 1)
    {
        Tools.NextProbe = new VideoProbe(durationMs, 1280, 720, HasAudio: true);
        Guid uploadId;
        await using (var ctx = Context())
        {
            var start = await Videos(ctx).StartSourceUploadAsync(author, new VideoSourceUploadCM { RightsConfirmed = true, ByteSize = 1000, ContentType = "video/mp4" });
            uploadId = start.UploadId;
        }
        // The browser's PUT, straight to storage.
        Media.Storage.Objects[VideoStorageKeys.Source(author, uploadId)] = (SourceBytes(seed), "video/mp4");
        await using (var ctx = Context())
            return (await Videos(ctx).CompleteSourceUploadAsync(author, uploadId)).AssetId;
    }

    public static byte[] SourceBytes(int seed) => Encoding.UTF8.GetBytes($"pretend this is an mp4 #{seed}");

    public async Task<VideoCutDTO> RequestCut(Guid author, Guid sourceId, int start = 0, int stop = 8_000, int end = 12_000)
    {
        await using var ctx = Context();
        return await Videos(ctx).RequestCutAsync(author, new VideoCutCM { RightsConfirmed = true, SourceAssetId = sourceId, StartMs = start, StopMs = stop, EndMs = end });
    }

    /// <summary>Uploads, cuts and runs the worker: a Ready cut.</summary>
    public async Task<Guid> ReadyCut(Guid author, int seed = 1)
    {
        var cut = await RequestCut(author, await UploadSource(author, seed: seed));
        await Runner().RunAsync(cut.Id);
        return cut.Id;
    }

    /// <summary>Saves a what-happens-next question on <paramref name="cutId"/>, as the create endpoint does.</summary>
    public async Task<int> SaveQuestion(Guid author, Guid cutId)
    {
        await using var ctx = Context();
        var q = new WhatHappensNextQuestion
        {
            Text = "What happens next?", UserId = author, CategoryId = 1, LanguageId = 1, DifficultyId = 1,
            CreatedAt = DateTime.UtcNow,
            AnswerOptions =
            {
                new AnswerOption { Text = "He trips", IsCorrect = true },
                new AnswerOption { Text = "The dog takes the cake", IsCorrect = false },
                new AnswerOption { Text = "He drops it on purpose", IsCorrect = false },
                new AnswerOption { Text = "The cake slides off", IsCorrect = false },
            },
        };
        await Media.Attachments(ctx).ApplyVideoCutAsync(q, cutId, author);
        ctx.Questions.Add(q);
        await ctx.SaveChangesAsync();
        return q.Id;
    }

    public async Task<WhatHappensNextQuestion> Question(int id)
    {
        await using var ctx = Context();
        return await ctx.WhatHappensNextQuestions.IgnoreQueryFilters().AsNoTracking().SingleAsync(q => q.Id == id);
    }

    public async Task<VideoCut> Cut(Guid id)
    {
        await using var ctx = Context();
        return await ctx.VideoCuts.AsNoTracking().SingleAsync(c => c.Id == id);
    }

    public async Task<List<MediaAsset>> Assets()
    {
        await using var ctx = Context();
        return await ctx.MediaAssets.AsNoTracking().ToListAsync();
    }
}

/// <summary>ffmpeg as the services see it: probe answers what it is told, and a cut writes three
/// small files — the frame a real PNG, since it is stored through the image pipeline.</summary>
internal sealed class FakeVideoTools : IVideoTools
{
    public VideoProbe? NextProbe { get; set; } = new(20_000, 1280, 720, true);
    public bool FailCut { get; set; }
    /// <summary>Every cut makes the same three files, as ffmpeg does for the same source and times —
    /// to reach what happens when a part's bytes are already stored.</summary>
    public bool SameBytesEachCut { get; set; }
    public int Cuts { get; private set; }

    public Task<VideoProbe?> ProbeAsync(string path, CancellationToken ct = default) => Task.FromResult(NextProbe);

    public async Task<VideoCutFiles> CutAsync(string sourcePath, int startMs, int stopMs, int endMs, string workDir, CancellationToken ct = default)
    {
        Cuts++;
        if (FailCut) throw new VideoToolException("ffmpeg could not cut lead-up.");
        var tag = SameBytesEachCut ? $"{startMs}-{stopMs}-{endMs}" : $"{sourcePath.GetHashCode()}-{startMs}-{stopMs}-{endMs}-{Cuts}";
        var leadUp = Path.Combine(workDir, "lead-up.mp4");
        var reveal = Path.Combine(workDir, "reveal.mp4");
        var frame = Path.Combine(workDir, "stop-frame.png");
        await File.WriteAllTextAsync(leadUp, $"lead-up {tag}", ct);
        await File.WriteAllTextAsync(reveal, $"reveal {tag}", ct);
        await File.WriteAllBytesAsync(frame, MediaProcessorTests.Png(SameBytesEachCut ? 16 : 16 + Cuts, 9), ct);
        return new VideoCutFiles(leadUp, reveal, frame, stopMs - startMs);
    }
}

internal sealed class RecordingQueue : IVideoCutQueue
{
    public List<Guid> Enqueued { get; } = new();

    public ValueTask EnqueueAsync(Guid cutId, CancellationToken ct = default)
    {
        Enqueued.Add(cutId);
        return ValueTask.CompletedTask;
    }

    public IAsyncEnumerable<Guid> ReadAllAsync(CancellationToken ct) => throw new NotSupportedException();
}
