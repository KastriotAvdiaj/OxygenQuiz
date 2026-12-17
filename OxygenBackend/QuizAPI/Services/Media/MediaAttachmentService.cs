using QuizAPI.Exceptions;
using QuizAPI.Models;
using QuizAPI.Models.Media;
using QuizAPI.Models.Quiz;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Services.Media
{
    public interface IMediaAttachmentService
    {
        /// <summary>
        /// Points the question at <paramref name="assetId"/> (or clears its media when null), charging
        /// <paramref name="saverId"/>'s quota if this is new media for them. Changes the tracked entity
        /// only; the caller's own SaveChanges persists it — so a save that fails afterwards charges
        /// nothing.
        /// </summary>
        Task ApplyToQuestionAsync(QuestionBase question, Guid? assetId, Guid saverId, CancellationToken ct = default);

        /// <summary>Same, for a quiz's cover. Images only.</summary>
        Task ApplyToQuizCoverAsync(Quiz quiz, Guid? assetId, Guid saverId, CancellationToken ct = default);

        /// <summary>
        /// Points a what-happens-next question at a video cut. A Ready cut is attached at once — its
        /// lead-up, reveal and stop frame, charged as <b>one</b> new item and the three files' bytes.
        /// A cut still processing is remembered and attached by the video worker when it finishes
        /// (<see cref="AttachReadyCutAsync"/>); until then the question isn't ready to play. Only the
        /// account that asked for a cut may put it on a new question. docs/media/video-cuts.md.
        /// </summary>
        Task ApplyVideoCutAsync(WhatHappensNextQuestion question, Guid cutId, Guid saverId, CancellationToken ct = default);

        /// <summary>The worker's half: copies a Ready cut's parts onto a question that was saved
        /// while it was processing, charging the question's owner.</summary>
        Task AttachReadyCutAsync(WhatHappensNextQuestion question, VideoCut cut, CancellationToken ct = default);
    }

    /// <summary>
    /// What a save does with an asset id — the only code that writes a question's media fields or a
    /// quiz's cover. docs/media/media-pipeline.md, "Quota counts what you save, not what you try".
    ///
    /// <para><b>The rule:</b> uploading costs nothing; a save that attaches media the saver isn't
    /// already using somewhere in their content is charged — one against today's count, its size
    /// against their storage. Attaching an asset they already use (a builder copy of a question, the
    /// same flag on two questions) is free. Keeping the same asset on an edit is not a new
    /// attachment at all.</para>
    ///
    /// <para><b>Scoped per request, and it keeps a tally.</b> The AI import attaches media to many
    /// questions before a single SaveChanges; the database can't see those yet, so this instance
    /// adds what it has charged in this request to what the database says.</para>
    /// </summary>
    public sealed class MediaAttachmentService(
        IMediaRepository media,
        IVideoCutRepository cuts,
        IMediaQuotaPolicy quotas,
        TimeProvider clock) : IMediaAttachmentService
    {
        private readonly HashSet<Guid> _chargedThisRequest = new();
        private int _pendingCount;
        private long _pendingBytes;
        private MediaQuota? _quota;

        /// <summary>The quota day is UTC midnight to midnight, like the AI quota — a window anchored
        /// to the client's clock is one the client can move.</summary>
        public static DateTime DayStart(TimeProvider clock) => clock.GetUtcNow().UtcDateTime.Date;

        public async Task ApplyToQuestionAsync(QuestionBase question, Guid? assetId, Guid saverId, CancellationToken ct = default)
        {
            // Its media is its video, attached by cut (ApplyVideoCutAsync) — never as a loose file.
            if (question is WhatHappensNextQuestion)
                throw new InvalidOperationException("A what-happens-next question's media is attached by its video cut.");
            if (assetId == question.MediaAssetId) return;

            if (assetId is null)
            {
                question.MediaAssetId = null;
                question.MediaUrl = null;
                question.MediaType = QuestionMediaType.None;
                question.MediaCredit = null;
                question.MediaCreditUrl = null;
                question.MediaCountedAt = null;
                return;
            }

            var asset = await LoadUsableAsync(assetId.Value, ct);
            // A video is only ever a cut part, and only a what-happens-next question plays one.
            if (asset.Kind == MediaKind.Video)
                throw new AppValidationException("A video can only be used in a Video question.");
            var counted = await ChargeAsync(saverId, [asset], exceptQuestionId: question.Id == 0 ? null : question.Id, exceptQuizId: null, ct);

            question.MediaAssetId = asset.Id;
            question.MediaUrl = asset.Url;
            question.MediaType = asset.Kind == MediaKind.Audio ? QuestionMediaType.Audio : QuestionMediaType.Image;
            question.MediaCredit = MediaCredits.Line(asset);
            question.MediaCreditUrl = MediaCredits.Url(asset);
            question.MediaCountedAt = counted;
            MarkAttached(asset);
        }

        public async Task ApplyToQuizCoverAsync(Quiz quiz, Guid? assetId, Guid saverId, CancellationToken ct = default)
        {
            if (assetId == quiz.CoverAssetId) return;

            if (assetId is null)
            {
                quiz.CoverAssetId = null;
                quiz.ImageUrl = null;
                quiz.CoverCredit = null;
                quiz.CoverCreditUrl = null;
                quiz.CoverCountedAt = null;
                return;
            }

            var asset = await LoadUsableAsync(assetId.Value, ct);
            if (asset.Kind != MediaKind.Image)
                throw new AppValidationException("A quiz cover must be an image.");

            var counted = await ChargeAsync(saverId, [asset], exceptQuestionId: null, exceptQuizId: quiz.Id == 0 ? null : quiz.Id, ct);

            quiz.CoverAssetId = asset.Id;
            quiz.ImageUrl = asset.Url;
            quiz.CoverCredit = MediaCredits.Line(asset);
            quiz.CoverCreditUrl = MediaCredits.Url(asset);
            quiz.CoverCountedAt = counted;
            MarkAttached(asset);
        }

        public async Task ApplyVideoCutAsync(WhatHappensNextQuestion question, Guid cutId, Guid saverId, CancellationToken ct = default)
        {
            // The same cut, already attached: an edit that kept the video.
            if (cutId == question.VideoCutId && question.IsVideoReady) return;

            var cut = await cuts.GetAsync(cutId, ct)
                ?? throw new AppValidationException("That video is no longer available. Please upload it again.");
            // Whose cut it may be: one the saver asked for, or one already on a saved question — a
            // copy of a question shares its video as a copy shares its image (ADR 0030), and an
            // asset was never owned. Keeping the cut a question already has is always allowed, so
            // an admin's edit of someone's question doesn't trip over it. What is refused is
            // someone else's cut that no question has used yet: an id from another author's editor.
            if (cut.Id != question.VideoCutId && cut.RequestedById != saverId && !await cuts.IsOnAQuestionAsync(cut.Id, ct))
                throw new AppValidationException("That video is no longer available. Please upload it again.");
            if (cut.Status == VideoCutStatus.Failed)
                throw new AppValidationException(cut.Error ?? "That video couldn't be prepared. Please upload it again.");

            ClearVideo(question);
            question.VideoCutId = cut.Id;
            if (cut.Status == VideoCutStatus.Ready)
                await AttachPartsAsync(question, cut, saverId, ct);
        }

        public Task AttachReadyCutAsync(WhatHappensNextQuestion question, VideoCut cut, CancellationToken ct = default)
        {
            if (cut.Status != VideoCutStatus.Ready || question.VideoCutId != cut.Id)
                throw new InvalidOperationException("Only a Ready cut can be attached, and only to a question waiting for it.");
            return AttachPartsAsync(question, cut, question.UserId, ct);
        }

        private async Task AttachPartsAsync(WhatHappensNextQuestion question, VideoCut cut, Guid chargeTo, CancellationToken ct)
        {
            var parts = new[] { cut.LeadUpAsset, cut.RevealAsset, cut.StopFrameAsset };
            if (parts.Any(p => p is null || p.RemovedAt is not null))
                throw new AppValidationException("That video is no longer available. Please upload it again.");
            var leadUp = parts[0]!;

            var counted = await ChargeAsync(chargeTo, parts!, exceptQuestionId: question.Id == 0 ? null : question.Id, exceptQuizId: null, ct);

            question.MediaAssetId = leadUp.Id;
            question.MediaUrl = leadUp.Url;
            question.MediaType = QuestionMediaType.Video;
            // A clip from a free library carries its credit (on every part; the lead-up's is the
            // question's). The author's own footage has none.
            question.MediaCredit = MediaCredits.Line(leadUp);
            question.MediaCreditUrl = MediaCredits.Url(leadUp);
            question.MediaCountedAt = counted;
            question.RevealUrl = cut.RevealAsset!.Url;
            question.StopFrameUrl = cut.StopFrameAsset!.Url;
            question.LeadUpDurationMs = cut.LeadUpDurationMs ?? leadUp.DurationMs;
            foreach (var part in parts) MarkAttached(part!);
        }

        private static void ClearVideo(WhatHappensNextQuestion question)
        {
            question.MediaAssetId = null;
            question.MediaUrl = null;
            question.MediaType = QuestionMediaType.None;
            question.MediaCredit = null;
            question.MediaCreditUrl = null;
            question.MediaCountedAt = null;
            question.RevealUrl = null;
            question.StopFrameUrl = null;
            question.LeadUpDurationMs = null;
        }

        private async Task<MediaAsset> LoadUsableAsync(Guid assetId, CancellationToken ct)
        {
            var asset = await media.GetAsync(assetId, ct);
            if (asset is null)
                throw new AppValidationException("That image or audio clip is no longer available. Please upload it again.");
            if (asset.RemovedAt is not null)
                throw new AppValidationException("That file was removed by moderators and can't be used.");
            return asset;
        }

        private void MarkAttached(MediaAsset asset)
        {
            var now = clock.GetUtcNow().UtcDateTime;
            asset.FirstAttachedAt ??= now;
            asset.UnreferencedSince = null;
        }

        /// <summary>
        /// Returns when the attachment was charged, or null when it was free. <paramref name="assets"/>
        /// is what one attachment stores — one file, or a video's three parts — and costs one item
        /// against the day and their bytes together. Whether it is already in use is asked of the
        /// first, which is what the question's MediaAssetId will hold.
        /// </summary>
        private async Task<DateTime?> ChargeAsync(Guid saverId, IReadOnlyList<MediaAsset> assets, int? exceptQuestionId, int? exceptQuizId, CancellationToken ct)
        {
            var asset = assets[0];
            if (_chargedThisRequest.Contains(asset.Id)
                || await media.IsUsedByOwnerAsync(saverId, asset.Id, exceptQuestionId, exceptQuizId, ct))
                return null;
            var byteSize = assets.Sum(a => a.ByteSize);

            _quota ??= await quotas.GetQuotaAsync(saverId, ct);

            if (_quota.DailyNew is int daily)
            {
                var used = await media.CountChargedSinceAsync(saverId, DayStart(clock), ct) + _pendingCount;
                if (used >= daily)
                    throw new QuotaExceededException(
                        $"You've added {daily} new images or clips today, your daily limit. It resets at midnight UTC.");
            }

            if (_quota.StorageBytes is long storage)
            {
                var bytes = await media.SumReferencedBytesAsync(saverId, ct) + _pendingBytes;
                if (bytes + byteSize > storage)
                    throw new QuotaExceededException(
                        $"Your media storage is full ({storage / (1024 * 1024)} MB). Remove images from questions you no longer need to free space.");
            }

            _chargedThisRequest.Add(asset.Id);
            _pendingCount++;
            _pendingBytes += byteSize;
            return clock.GetUtcNow().UtcDateTime;
        }
    }
}
