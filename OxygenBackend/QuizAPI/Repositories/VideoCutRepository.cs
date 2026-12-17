using Microsoft.EntityFrameworkCore;
using QuizAPI.Data;
using QuizAPI.Models;
using QuizAPI.Models.Media;

namespace QuizAPI.Repositories.Interfaces
{
    public interface IVideoCutRepository
    {
        /// <summary>Tracked, with its three parts loaded — what attaching and the worker need.</summary>
        Task<VideoCut?> GetAsync(Guid id, CancellationToken ct = default);

        Task AddAsync(VideoCut cut, CancellationToken ct = default);
        void Remove(VideoCut cut);
        Task<int> SaveChangesAsync(CancellationToken ct = default);

        /// <summary>
        /// Source videos this account uploaded that are still waiting to become a saved question —
        /// not yet swept, and no question points at a cut from them. Capped by
        /// <c>Media:Video:MaxWaitingSources</c>.
        /// </summary>
        /// <param name="imported">Count free-library imports (<c>MaxWaitingImports</c>) rather
        /// than the author's own uploads (<c>MaxWaitingSources</c>).</param>
        Task<int> CountWaitingSourcesAsync(Guid uploaderId, bool imported, CancellationToken ct = default);

        /// <summary>Questions saved while this cut was processing, still waiting for its parts.
        /// Tracked, query filters ignored — the worker has no caller.</summary>
        Task<List<WhatHappensNextQuestion>> ListWaitingQuestionsAsync(Guid cutId, CancellationToken ct = default);

        /// <summary>Whether a saved question already plays this cut — then a copy may share it.</summary>
        Task<bool> IsOnAQuestionAsync(Guid cutId, CancellationToken ct = default);

        /// <summary>Cuts still marked Processing — at start-up, the ones a restart interrupted.</summary>
        Task<List<Guid>> ListProcessingIdsAsync(CancellationToken ct = default);

        /// <summary>Cuts created before <paramref name="createdBefore"/> that no question points at —
        /// an editor's abandoned attempts. The sweep deletes the rows; their parts go with the
        /// never-saved uploads.</summary>
        Task<List<VideoCut>> ListAbandonedAsync(DateTime createdBefore, int take, CancellationToken ct = default);
    }
}

namespace QuizAPI.Repositories
{
    using QuizAPI.Repositories.Interfaces;

    /// <summary>Query filters are ignored throughout, for the reason <see cref="MediaRepository"/>
    /// gives: whether a cut is in use is a fact about the database, not about a caller.</summary>
    public sealed class VideoCutRepository(ApplicationDbContext db) : IVideoCutRepository
    {
        public Task<VideoCut?> GetAsync(Guid id, CancellationToken ct = default) =>
            db.VideoCuts
                .Include(c => c.LeadUpAsset)
                .Include(c => c.RevealAsset)
                .Include(c => c.StopFrameAsset)
                .Include(c => c.SourceAsset)
                .FirstOrDefaultAsync(c => c.Id == id, ct);

        public async Task AddAsync(VideoCut cut, CancellationToken ct = default) => await db.VideoCuts.AddAsync(cut, ct);

        public void Remove(VideoCut cut) => db.VideoCuts.Remove(cut);

        public Task<int> SaveChangesAsync(CancellationToken ct = default) => db.SaveChangesAsync(ct);

        public Task<int> CountWaitingSourcesAsync(Guid uploaderId, bool imported, CancellationToken ct = default)
        {
            var usedSources = db.VideoCuts
                .Where(c => c.SourceAssetId != null
                    && db.WhatHappensNextQuestions.IgnoreQueryFilters().Any(q => q.VideoCutId == c.Id))
                .Select(c => c.SourceAssetId);
            return db.MediaAssets.CountAsync(a =>
                a.UploadedById == uploaderId
                && a.Kind == MediaKind.Video
                && a.StorageKey.StartsWith(QuizAPI.Services.Media.VideoStorageKeys.SourcePrefix)
                && a.RemovedAt == null
                && (a.Source == MediaSource.Upload) != imported
                && !usedSources.Contains((Guid?)a.Id), ct);
        }

        public Task<List<WhatHappensNextQuestion>> ListWaitingQuestionsAsync(Guid cutId, CancellationToken ct = default) =>
            db.WhatHappensNextQuestions.IgnoreQueryFilters()
                .Where(q => q.VideoCutId == cutId && q.MediaAssetId == null)
                .ToListAsync(ct);

        public Task<bool> IsOnAQuestionAsync(Guid cutId, CancellationToken ct = default) =>
            db.WhatHappensNextQuestions.IgnoreQueryFilters().AnyAsync(q => q.VideoCutId == cutId && q.MediaAssetId != null, ct);

        public Task<List<Guid>> ListProcessingIdsAsync(CancellationToken ct = default) =>
            db.VideoCuts.Where(c => c.Status == VideoCutStatus.Processing)
                .OrderBy(c => c.CreatedAt).Select(c => c.Id).ToListAsync(ct);

        public Task<List<VideoCut>> ListAbandonedAsync(DateTime createdBefore, int take, CancellationToken ct = default) =>
            db.VideoCuts
                .Where(c => c.CreatedAt < createdBefore
                    && c.Status != VideoCutStatus.Processing
                    && !db.WhatHappensNextQuestions.IgnoreQueryFilters().Any(q => q.VideoCutId == c.Id))
                .OrderBy(c => c.CreatedAt).Take(take).ToListAsync(ct);
    }
}
