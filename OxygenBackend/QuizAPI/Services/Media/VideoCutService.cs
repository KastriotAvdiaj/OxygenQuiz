using System.Security.Cryptography;
using Microsoft.Extensions.Options;
using QuizAPI.DTOs.Media;
using QuizAPI.Exceptions;
using QuizAPI.Models.Media;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Services.Media
{
    public interface IVideoCutService
    {
        /// <summary>Hands out where to upload a source video: a signed storage URL, or this API when
        /// storage can't sign one. Refuses an oversized file and a fourth waiting source.</summary>
        Task<VideoSourceUploadDTO> StartSourceUploadAsync(Guid userId, VideoSourceUploadCM request, CancellationToken ct = default);

        /// <summary>The disk-storage route for the bytes themselves (development, the E2E stack).</summary>
        Task ReceiveSourceThroughApiAsync(Guid userId, Guid uploadId, Stream body, string contentType, CancellationToken ct = default);

        /// <summary>The upload has arrived: checks it is a video within the limits and records it.</summary>
        Task<VideoSourceDTO> CompleteSourceUploadAsync(Guid userId, Guid uploadId, CancellationToken ct = default);

        /// <summary>
        /// A source that comes from a free library instead of the author's device
        /// (docs/media/free-video-sources.md): the bytes the server downloaded, stored and checked
        /// exactly as an upload is, and carrying the library's credit. Its length limit is the
        /// caller's (<paramref name="maxSeconds"/>) — library videos run longer than phone clips.
        /// </summary>
        Task<MediaAsset> ImportSourceAsync(Guid userId, Stream body, MediaImportCredit credit, int maxSeconds, CancellationToken ct = default);

        /// <summary>Asks for a cut of the caller's source video. Returns at once; the worker cuts it.</summary>
        Task<VideoCutDTO> RequestCutAsync(Guid userId, VideoCutCM request, CancellationToken ct = default);

        /// <summary>The caller's own cut, or null.</summary>
        Task<VideoCutDTO?> GetCutAsync(Guid userId, Guid cutId, CancellationToken ct = default);
    }

    /// <summary>
    /// The author's side of a what-happens-next video: upload the source, ask for a cut, poll it.
    /// The cutting itself is <see cref="VideoCutRunner"/>'s. docs/media/video-cuts.md.
    /// </summary>
    public sealed class VideoCutService(
        IVideoCutRepository cuts,
        IMediaRepository media,
        IMediaStorage storage,
        IVideoTools tools,
        IVideoCutQueue queue,
        IOptions<MediaOptions> options,
        TimeProvider clock,
        ILogger<VideoCutService> logger) : IVideoCutService
    {
        private readonly MediaOptions _media = options.Value;
        private readonly VideoOptions _o = options.Value.Video;

        /// <summary>What the editor's checkbox says, as a refusal. The client requires the box too;
        /// this is the gate (ADR 0053).</summary>
        public const string RightsRequired =
            "Confirm that you filmed this video or have the right to use it.";

        public async Task<VideoSourceUploadDTO> StartSourceUploadAsync(Guid userId, VideoSourceUploadCM request, CancellationToken ct = default)
        {
            if (!request.RightsConfirmed) throw new AppValidationException(RightsRequired);
            if (request.ByteSize <= 0) throw new AppValidationException("The video is empty.");
            if (request.ByteSize > _o.MaxSourceBytes) throw new AppValidationException(TooLarge());

            if (await cuts.CountWaitingSourcesAsync(userId, imported: false, ct) >= _o.MaxWaitingSources)
                throw new QuotaExceededException(
                    $"You have {_o.MaxWaitingSources} videos waiting to be used in a question. Save a question with one, or wait a day for them to clear.");

            var uploadId = Guid.NewGuid();
            var key = VideoStorageKeys.Source(userId, uploadId);
            var contentType = request.ContentType is { Length: > 0 and <= 100 } t && t.StartsWith("video/", StringComparison.OrdinalIgnoreCase)
                ? t : "video/mp4";

            var direct = await storage.CreateDirectUploadAsync(key, contentType, TimeSpan.FromMinutes(_o.DirectUploadMinutes), ct);
            return new VideoSourceUploadDTO
            {
                UploadId = uploadId,
                UploadUrl = direct?.Url ?? $"media/video-sources/{uploadId}/content",
                ContentType = contentType,
                ThroughApi = direct is null,
                ExpiresAt = direct?.ExpiresAt ?? clock.GetUtcNow().UtcDateTime.AddMinutes(_o.DirectUploadMinutes),
            };
        }

        public async Task ReceiveSourceThroughApiAsync(Guid userId, Guid uploadId, Stream body, string contentType, CancellationToken ct = default)
        {
            var key = VideoStorageKeys.Source(userId, uploadId);
            // Only where storage can't sign a URL; otherwise this route is a way around the bucket's
            // own size and the VPS was meant to stay out of the path.
            if (storage.SupportsDirectUpload)
                throw new NotFoundException("Upload the video to the URL you were given.");

            await using var limited = new LimitedReadStream(body, _o.MaxSourceBytes);
            try
            {
                await storage.PutStreamAsync(key, limited, contentType, ct);
            }
            catch (LimitedReadStream.TooLongException)
            {
                await storage.DeleteAsync(key, ct);
                throw new AppValidationException(TooLarge());
            }
        }

        public async Task<VideoSourceDTO> CompleteSourceUploadAsync(Guid userId, Guid uploadId, CancellationToken ct = default) =>
            ToSourceDto(await FinishSourceAsync(userId, uploadId, credit: null, _o.MaxSourceSeconds, ct));

        public async Task<MediaAsset> ImportSourceAsync(Guid userId, Stream body, MediaImportCredit credit, int maxSeconds, CancellationToken ct = default)
        {
            if (await cuts.CountWaitingSourcesAsync(userId, imported: true, ct) >= _o.MaxWaitingImports)
                throw new QuotaExceededException(
                    $"You have {_o.MaxWaitingImports} free videos waiting to be used in a question. Save a question with one, or wait a day for them to clear.");

            var uploadId = Guid.NewGuid();
            var key = VideoStorageKeys.Source(userId, uploadId);
            await using var limited = new LimitedReadStream(body, _o.MaxSourceBytes);
            try
            {
                await storage.PutStreamAsync(key, limited, "video/mp4", ct);
            }
            catch (LimitedReadStream.TooLongException)
            {
                await storage.DeleteAsync(key, ct);
                throw new AppValidationException($"That video is larger than {_o.MaxSourceBytes / (1024 * 1024)} MB. Try a shorter one.");
            }
            return await FinishSourceAsync(userId, uploadId, credit, maxSeconds, ct);
        }

        /// <summary>
        /// The stored source checked and recorded — an upload's or an import's: within the size and
        /// length limits, a video ffprobe can read, deduplicated by hash (a removed file stays
        /// refused), and within the unsaved-uploads cap.
        /// </summary>
        private async Task<MediaAsset> FinishSourceAsync(Guid userId, Guid uploadId, MediaImportCredit? credit, int maxSeconds, CancellationToken ct)
        {
            var key = VideoStorageKeys.Source(userId, uploadId);
            var size = await storage.GetSizeAsync(key, ct)
                ?? throw new AppValidationException("The video didn't arrive. Please upload it again.");
            if (size > _o.MaxSourceBytes)
            {
                await storage.DeleteAsync(key, ct);
                throw new AppValidationException(TooLarge());
            }

            var temp = Path.Combine(Path.GetTempPath(), $"oq-source-{uploadId:N}");
            try
            {
                await storage.DownloadToFileAsync(key, temp, ct);

                var probe = await tools.ProbeAsync(temp, ct);
                if (probe is null)
                {
                    await storage.DeleteAsync(key, ct);
                    throw new AppValidationException("That file isn't a video we can read. Try an MP4, MOV or WebM.");
                }
                if (probe.DurationMs > maxSeconds * 1000)
                {
                    await storage.DeleteAsync(key, ct);
                    throw new AppValidationException(credit is null
                        ? $"That video is {probe.DurationMs / 1000} seconds long. Trim it to at most {maxSeconds / 60} minutes, then upload it."
                        : $"That video is {probe.DurationMs / 1000} seconds long — free videos can be at most {maxSeconds / 60} minutes. Try a shorter one.");
                }

                string hash;
                await using (var file = File.OpenRead(temp))
                    hash = Convert.ToHexString(await SHA256.HashDataAsync(file, ct)).ToLowerInvariant();

                var now = clock.GetUtcNow().UtcDateTime;
                var existing = await media.GetByHashAsync(hash, ct);
                if (existing is not null)
                {
                    // The same file uploaded again — by this author or another. One copy is enough.
                    if (existing.RemovedAt is not null)
                    {
                        await storage.DeleteAsync(key, ct);
                        throw new AppValidationException("This video was removed by moderators and can't be used.");
                    }
                    if (existing.Kind != MediaKind.Video || !existing.StorageKey.StartsWith(VideoStorageKeys.SourcePrefix))
                    {
                        await storage.DeleteAsync(key, ct);
                        throw new AppValidationException("That file isn't a video we can read. Try an MP4, MOV or WebM.");
                    }
                    // The record outlived its file (storage moved or cleared): this upload is the file
                    // now. Keeping the record and dropping the upload would hand back a source every
                    // cut fails on — "expired" — for as long as the record stays.
                    if (await storage.GetSizeAsync(existing.StorageKey, ct) is null)
                        existing.StorageKey = key;
                    else
                        await storage.DeleteAsync(key, ct);
                    // Someone is about to cut it: restart its 24 hours.
                    existing.CreatedAt = now;
                    // The same bytes from a library: the licence is now known, so it carries it. A
                    // library's credit is never replaced by another's, nor taken off by an upload.
                    if (credit is not null && existing.Source == MediaSource.Upload) MediaService.ApplyCredit(existing, credit);
                    await media.SaveChangesAsync(ct);
                    return existing;
                }

                if (await media.CountUnsavedAsync(userId, ct) >= _media.MaxUnsavedPerUser)
                {
                    await storage.DeleteAsync(key, ct);
                    throw new QuotaExceededException(
                        $"You have {_media.MaxUnsavedPerUser} uploads waiting to be saved. Save or remove some before uploading more.");
                }

                var asset = new MediaAsset
                {
                    Id = Guid.NewGuid(),
                    ContentHash = hash,
                    Kind = MediaKind.Video,
                    StorageKey = key,
                    // Never served (VideoStorageKeys): no URL to hand anyone.
                    Url = string.Empty,
                    ContentType = "video/source",
                    ByteSize = size,
                    Width = probe.Width,
                    Height = probe.Height,
                    DurationMs = probe.DurationMs,
                    UploadedById = userId,
                    CreatedAt = now,
                };
                if (credit is not null) MediaService.ApplyCredit(asset, credit);
                await media.AddAsync(asset, ct);
                await media.SaveChangesAsync(ct);
                return asset;
            }
            finally
            {
                try { File.Delete(temp); }
                catch (Exception ex) { logger.LogWarning(ex, "Could not delete temporary source {Path}", temp); }
            }
        }

        public async Task<VideoCutDTO> RequestCutAsync(Guid userId, VideoCutCM request, CancellationToken ct = default)
        {
            var source = await media.GetAsync(request.SourceAssetId, ct);
            // Someone's own upload is theirs alone to cut. A library video is the same file for
            // everyone who imports it (stored once, by hash), so whoever imported it may cut it.
            if (source is null || source.Kind != MediaKind.Video || source.RemovedAt is not null
                || (source.UploadedById != userId && source.Source == MediaSource.Upload)
                || !source.StorageKey.StartsWith(VideoStorageKeys.SourcePrefix))
                throw new AppValidationException("That video is no longer available. Please upload it again.");

            // An uploaded video needs the author's word that they may use it. (A source imported from a
            // licensed library will carry its licence instead.)
            if (source.Source == MediaSource.Upload && !request.RightsConfirmed)
                throw new AppValidationException(RightsRequired);

            VideoCutRules.Validate(request.StartMs, request.StopMs, request.EndMs, source.DurationMs ?? 0, _o);

            var cut = new VideoCut
            {
                Id = Guid.NewGuid(),
                RequestedById = userId,
                SourceAssetId = source.Id,
                StartMs = request.StartMs,
                StopMs = request.StopMs,
                EndMs = request.EndMs,
                Status = VideoCutStatus.Processing,
                CreatedAt = clock.GetUtcNow().UtcDateTime,
                RightsConfirmedAt = request.RightsConfirmed ? clock.GetUtcNow().UtcDateTime : null,
                SourceContentHash = source.ContentHash,
            };
            await cuts.AddAsync(cut, ct);
            await cuts.SaveChangesAsync(ct);
            await queue.EnqueueAsync(cut.Id, ct);
            return ToDto(cut);
        }

        public async Task<VideoCutDTO?> GetCutAsync(Guid userId, Guid cutId, CancellationToken ct = default)
        {
            var cut = await cuts.GetAsync(cutId, ct);
            return cut is null || cut.RequestedById != userId ? null : ToDto(cut);
        }

        private string TooLarge() => $"That video is larger than {_o.MaxSourceBytes / (1024 * 1024)} MB. Trim it, then upload it.";

        public static VideoSourceDTO ToSourceDto(MediaAsset a) => new()
        {
            AssetId = a.Id,
            DurationMs = a.DurationMs ?? 0,
            Width = a.Width ?? 0,
            Height = a.Height ?? 0,
        };

        public static VideoCutDTO ToDto(VideoCut c) => new()
        {
            Id = c.Id,
            Status = c.Status.ToString(),
            Error = c.Error,
            StartMs = c.StartMs,
            StopMs = c.StopMs,
            EndMs = c.EndMs,
            LeadUpUrl = c.LeadUpAsset?.Url,
            RevealUrl = c.RevealAsset?.Url,
            StopFrameUrl = c.StopFrameAsset?.Url,
            LeadUpDurationMs = c.LeadUpDurationMs,
        };
    }

    /// <summary>
    /// The rules a cut's three times obey. Mirrored by <c>validateCut</c> in
    /// <c>src/features/what-happens-next/cut-rules.ts</c>, which gives the editor's handles the same
    /// limits; this is the gate.
    /// </summary>
    public static class VideoCutRules
    {
        public static void Validate(int startMs, int stopMs, int endMs, int sourceDurationMs, VideoOptions o)
        {
            if (startMs < 0 || stopMs <= startMs || endMs <= stopMs)
                throw new AppValidationException("The video must start, then stop, then end — in that order.");
            if (endMs > sourceDurationMs)
                throw new AppValidationException("The end is past the end of the video.");
            if (stopMs - startMs < o.MinPartMs)
                throw new AppValidationException($"Let the video play at least {o.MinPartMs / 1000.0:0.#} s before it stops.");
            if (endMs - stopMs < o.MinPartMs)
                throw new AppValidationException($"The reveal must be at least {o.MinPartMs / 1000.0:0.#} s long.");
            if (endMs - startMs > o.MaxCutMs)
                throw new AppValidationException($"From start to end can be at most {o.MaxCutMs / 1000} seconds.");
        }
    }

    /// <summary>A read-only wrapper that throws once more than <c>max</c> bytes have been read — so
    /// an API-routed upload is refused mid-stream rather than after it filled the disk.</summary>
    internal sealed class LimitedReadStream(Stream inner, long max) : Stream
    {
        public sealed class TooLongException() : IOException("The upload is larger than allowed.");

        private long _read;

        public override int Read(byte[] buffer, int offset, int count) => Count(inner.Read(buffer, offset, count));

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct = default) =>
            Count(await inner.ReadAsync(buffer, ct));

        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken ct) =>
            ReadAsync(buffer.AsMemory(offset, count), ct).AsTask();

        private int Count(int n)
        {
            _read += n;
            if (_read > max) throw new TooLongException();
            return n;
        }

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => _read; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
