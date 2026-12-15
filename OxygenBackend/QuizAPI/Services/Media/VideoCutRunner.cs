using System.Threading.Channels;
using Microsoft.Extensions.Options;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.Exceptions;
using QuizAPI.Models.Media;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Services.Media
{
    /// <summary>
    /// Hands cut ids from the request that asked to the worker that cuts them. In this process, as
    /// the AI generation queue is (ADR 0046) and for the same reason — a cut should start the moment
    /// it is asked for, while the author is still in the editor. What it gives up, a cut in flight
    /// when the process stops, is picked up again at start-up (<see cref="VideoCutWorker"/>): the
    /// source is still in storage for 24 hours.
    /// </summary>
    public interface IVideoCutQueue
    {
        ValueTask EnqueueAsync(Guid cutId, CancellationToken ct = default);
        IAsyncEnumerable<Guid> ReadAllAsync(CancellationToken ct);
    }

    public sealed class VideoCutQueue : IVideoCutQueue
    {
        private readonly Channel<Guid> _channel = Channel.CreateUnbounded<Guid>(new UnboundedChannelOptions { SingleReader = true });

        public ValueTask EnqueueAsync(Guid cutId, CancellationToken ct = default) => _channel.Writer.WriteAsync(cutId, ct);

        public IAsyncEnumerable<Guid> ReadAllAsync(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
    }

    /// <summary>
    /// Cuts one source video: fetches it, runs ffmpeg, stores the three parts, marks the cut Ready
    /// — then attaches it to any question saved while it was processing and tells their owners.
    /// docs/media/video-cuts.md, "How a cut is made".
    ///
    /// <para><b>A scope per cut</b>, from <see cref="IServiceScopeFactory"/>: the runner is a
    /// singleton, and the repositories it needs are per-request services.</para>
    /// </summary>
    public sealed class VideoCutRunner(IServiceScopeFactory scopes, ILogger<VideoCutRunner> logger)
    {
        public const string NotificationType = "media";

        public async Task RunAsync(Guid cutId, CancellationToken ct = default)
        {
            await using var scope = scopes.CreateAsyncScope();
            var sp = scope.ServiceProvider;
            var cuts = sp.GetRequiredService<IVideoCutRepository>();
            var storage = sp.GetRequiredService<IMediaStorage>();
            var tools = sp.GetRequiredService<IVideoTools>();
            var media = sp.GetRequiredService<IMediaService>();
            var clock = sp.GetRequiredService<TimeProvider>();

            var cut = await cuts.GetAsync(cutId, ct);
            if (cut is null || cut.Status != VideoCutStatus.Processing) return;

            var work = Path.Combine(Path.GetTempPath(), $"oq-cut-{cut.Id:N}");
            try
            {
                var source = cut.SourceAsset;
                if (source is null || source.RemovedAt is not null || await storage.GetSizeAsync(source.StorageKey, ct) is null)
                {
                    await FailAsync(sp, cut, "The uploaded video has expired. Please upload it again.", ct);
                    return;
                }

                Directory.CreateDirectory(work);
                var sourcePath = Path.Combine(work, "source");
                await storage.DownloadToFileAsync(source.StorageKey, sourcePath, ct);

                var files = await tools.CutAsync(sourcePath, cut.StartMs, cut.StopMs, cut.EndMs, work, ct);

                // A library video's credit goes onto every part, so it shows wherever they play.
                var credit = source.Source == MediaSource.Upload ? null : new MediaImportCredit(
                    source.Source, source.CreditAuthor, source.CreditAuthorUrl, source.CreditSourceUrl,
                    source.CreditLicense, source.CreditLicenseUrl);
                var leadUp = await media.StoreCutPartAsync(await File.ReadAllBytesAsync(files.LeadUpPath, ct),
                    MediaKind.Video, cut.RequestedById, files.LeadUpDurationMs, credit, ct);
                var reveal = await media.StoreCutPartAsync(await File.ReadAllBytesAsync(files.RevealPath, ct),
                    MediaKind.Video, cut.RequestedById, cut.EndMs - cut.StopMs, credit, ct);
                var stopFrame = await media.StoreCutPartAsync(await File.ReadAllBytesAsync(files.StopFramePath, ct),
                    MediaKind.Image, cut.RequestedById, null, credit, ct);

                cut.LeadUpAssetId = leadUp.Id;
                cut.LeadUpAsset = leadUp;
                cut.RevealAssetId = reveal.Id;
                cut.RevealAsset = reveal;
                cut.StopFrameAssetId = stopFrame.Id;
                cut.StopFrameAsset = stopFrame;
                cut.LeadUpDurationMs = files.LeadUpDurationMs;
                cut.Status = VideoCutStatus.Ready;
                cut.CompletedAt = clock.GetUtcNow().UtcDateTime;
                await cuts.SaveChangesAsync(ct);

                await AttachWaitingAsync(sp, cut, ct);
            }
            catch (VideoToolException ex)
            {
                logger.LogWarning(ex, "Video cut {CutId} failed in ffmpeg.", cut.Id);
                await FailAsync(sp, cut, "That video couldn't be prepared. Please try another file.", ct);
            }
            catch (AppValidationException ex)
            {
                await FailAsync(sp, cut, ex.Message, ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                // Stopping: left Processing, so start-up picks it up again.
                throw;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Video cut {CutId} crashed.", cut.Id);
                await FailAsync(sp, cut, "That video couldn't be prepared. Please try again.", ct);
            }
            finally
            {
                try { if (Directory.Exists(work)) Directory.Delete(work, recursive: true); }
                catch (Exception ex) { logger.LogWarning(ex, "Could not delete video work folder {Path}", work); }
            }
        }

        /// <summary>
        /// Questions saved while the cut was processing get its parts now. Each is charged to its
        /// owner like any save; one over quota stays unready and its owner is told why.
        /// </summary>
        private static async Task AttachWaitingAsync(IServiceProvider sp, VideoCut cut, CancellationToken ct)
        {
            var cuts = sp.GetRequiredService<IVideoCutRepository>();
            var attachments = sp.GetRequiredService<IMediaAttachmentService>();
            var notifications = sp.GetRequiredService<INotificationService>();

            var waiting = await cuts.ListWaitingQuestionsAsync(cut.Id, ct);
            foreach (var question in waiting)
            {
                try
                {
                    await attachments.AttachReadyCutAsync(question, cut, ct);
                    await cuts.SaveChangesAsync(ct);
                    await notifications.CreateAsync(question.UserId, NotificationType, "Your video is ready",
                        $"\"{Short(question.Text)}\" can now be played.", ct);
                }
                catch (Exception ex) when (ex is QuotaExceededException or AppValidationException)
                {
                    await notifications.CreateAsync(question.UserId, NotificationType, "Your video couldn't be added",
                        $"\"{Short(question.Text)}\": {ex.Message}", ct);
                }
            }
        }

        private async Task FailAsync(IServiceProvider sp, VideoCut cut, string error, CancellationToken ct)
        {
            var cuts = sp.GetRequiredService<IVideoCutRepository>();
            var notifications = sp.GetRequiredService<INotificationService>();
            var clock = sp.GetRequiredService<TimeProvider>();
            try
            {
                cut.Status = VideoCutStatus.Failed;
                cut.Error = error.Length <= 300 ? error : error[..300];
                cut.CompletedAt = clock.GetUtcNow().UtcDateTime;
                await cuts.SaveChangesAsync(ct);

                foreach (var question in await cuts.ListWaitingQuestionsAsync(cut.Id, ct))
                    await notifications.CreateAsync(question.UserId, NotificationType, "Your video couldn't be prepared",
                        $"\"{Short(question.Text)}\": {error} Open the question to upload it again.", ct);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Could not record the failure of video cut {CutId}.", cut.Id);
            }
        }

        private static string Short(string text) => text.Length <= 60 ? text : text[..57] + "…";
    }

    /// <summary>Runs queued cuts, <c>Media:Video:MaxConcurrentCuts</c> at a time, and at start-up
    /// re-queues the ones a restart interrupted.</summary>
    public sealed class VideoCutWorker(
        IVideoCutQueue queue, VideoCutRunner runner, IServiceScopeFactory scopes,
        IOptions<MediaOptions> options, ILogger<VideoCutWorker> logger) : BackgroundService
    {
        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            await Task.Yield();
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var interrupted = await scope.ServiceProvider.GetRequiredService<IVideoCutRepository>().ListProcessingIdsAsync(stoppingToken);
                foreach (var id in interrupted) await queue.EnqueueAsync(id, stoppingToken);
                if (interrupted.Count > 0)
                    logger.LogInformation("Re-queued {Count} video cut(s) a restart interrupted.", interrupted.Count);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // A database that hasn't been migrated yet: the next request's cut still runs.
                logger.LogWarning(ex, "Couldn't check for interrupted video cuts at start-up.");
            }

            var gate = new SemaphoreSlim(Math.Max(1, options.Value.Video.MaxConcurrentCuts));
            try
            {
                await foreach (var cutId in queue.ReadAllAsync(stoppingToken))
                {
                    await gate.WaitAsync(stoppingToken);
                    _ = Task.Run(async () =>
                    {
                        try { await runner.RunAsync(cutId, stoppingToken); }
                        catch (OperationCanceledException) { }
                        catch (Exception ex) { logger.LogError(ex, "Video cut {CutId} crashed its runner.", cutId); }
                        finally { gate.Release(); }
                    }, CancellationToken.None);
                }
            }
            catch (OperationCanceledException)
            {
                // Stopping.
            }
        }
    }
}
