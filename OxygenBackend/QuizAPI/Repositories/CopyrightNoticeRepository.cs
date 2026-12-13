using Microsoft.EntityFrameworkCore;
using QuizAPI.Data;
using QuizAPI.Models;
using QuizAPI.Models.Moderation;

namespace QuizAPI.Repositories.Interfaces
{
    /// <summary>A piece of media in a quiz a notice could be about — a question's, or the cover.</summary>
    public sealed record NoticeMediaCandidate(
        int? QuestionId, string Title, Guid AssetId, string? MediaUrl, string? StopFrameUrl,
        QuestionMediaType MediaType, Guid AuthorId, bool IsCover);

    public interface ICopyrightNoticeRepository
    {
        Task AddAsync(CopyrightNotice notice, CancellationToken ct = default);
        Task<int> SaveChangesAsync(CancellationToken ct = default);

        /// <summary>Tracked.</summary>
        Task<CopyrightNotice?> GetAsync(Guid id, CancellationToken ct = default);

        /// <summary>Open notices oldest first, or the most recently resolved — read-only.</summary>
        Task<List<CopyrightNotice>> ListAsync(CopyrightNoticeStatus status, int take, CancellationToken ct = default);

        Task<int> CountOpenAsync(CancellationToken ct = default);

        /// <summary>
        /// Upheld notices (something was removed) against each of these authors — what a moderator
        /// weighs for the repeat-infringer rule (docs/media/copyright.md §5).
        /// </summary>
        Task<Dictionary<Guid, int>> CountRemovedAgainstAsync(IEnumerable<Guid> authorIds, CancellationToken ct = default);

        /// <summary>
        /// The media in the quiz's current version — each question with a file, and the cover —
        /// whatever its visibility: the moderator isn't the quiz's audience. Empty for a quiz that
        /// doesn't exist.
        /// </summary>
        Task<List<NoticeMediaCandidate>> ListQuizMediaAsync(int quizId, CancellationToken ct = default);

        /// <summary>One question's media, for a notice the moderator points at a question directly.</summary>
        Task<NoticeMediaCandidate?> GetQuestionMediaAsync(int questionId, CancellationToken ct = default);

        Task<string?> GetQuizTitleAsync(int quizId, CancellationToken ct = default);

        /// <summary>The quiz behind a share link's token, for a notice that links one.</summary>
        Task<int?> GetQuizIdByShareTokenAsync(string token, CancellationToken ct = default);
    }
}

namespace QuizAPI.Repositories
{
    using QuizAPI.Repositories.Interfaces;

    /// <summary>Data access for copyright notices (docs/media/copyright.md).</summary>
    public sealed class CopyrightNoticeRepository(ApplicationDbContext db) : ICopyrightNoticeRepository
    {
        public async Task AddAsync(CopyrightNotice notice, CancellationToken ct = default) =>
            await db.CopyrightNotices.AddAsync(notice, ct);

        public Task<int> SaveChangesAsync(CancellationToken ct = default) => db.SaveChangesAsync(ct);

        public Task<CopyrightNotice?> GetAsync(Guid id, CancellationToken ct = default) =>
            db.CopyrightNotices.FirstOrDefaultAsync(n => n.Id == id, ct);

        public Task<List<CopyrightNotice>> ListAsync(CopyrightNoticeStatus status, int take, CancellationToken ct = default)
        {
            var q = db.CopyrightNotices.AsNoTracking().Where(n => n.Status == status);
            q = status == CopyrightNoticeStatus.Open
                ? q.OrderBy(n => n.ReceivedAt)
                : q.OrderByDescending(n => n.ResolvedAt);
            return q.Take(take).ToListAsync(ct);
        }

        public Task<int> CountOpenAsync(CancellationToken ct = default) =>
            db.CopyrightNotices.CountAsync(n => n.Status == CopyrightNoticeStatus.Open, ct);

        public async Task<Dictionary<Guid, int>> CountRemovedAgainstAsync(IEnumerable<Guid> authorIds, CancellationToken ct = default)
        {
            var ids = authorIds.Distinct().ToList();
            return await db.CopyrightNotices
                .Where(n => n.Outcome == CopyrightNoticeOutcome.Removed && n.AuthorId != null && ids.Contains(n.AuthorId.Value))
                .GroupBy(n => n.AuthorId!.Value)
                .Select(g => new { g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        }

        public async Task<List<NoticeMediaCandidate>> ListQuizMediaAsync(int quizId, CancellationToken ct = default)
        {
            var quiz = await db.Quizzes.IgnoreQueryFilters().AsNoTracking()
                .Where(z => z.Id == quizId)
                .Select(z => new { z.Title, z.CoverAssetId, z.ImageUrl, z.UserId })
                .FirstOrDefaultAsync(ct);
            if (quiz is null) return new();

            var liveIds = db.QuizQuestions
                .Where(qq => qq.QuizId == quizId && qq.RemovedInVersion == null)
                .Select(qq => qq.QuestionId);
            var questions = await db.Questions.IgnoreQueryFilters().AsNoTracking()
                .Where(q => liveIds.Contains(q.Id) && q.MediaAssetId != null)
                .OrderBy(q => q.Id)
                .Select(q => new NoticeMediaCandidate(
                    q.Id, q.Text, q.MediaAssetId!.Value, q.MediaUrl,
                    q is WhatHappensNextQuestion ? ((WhatHappensNextQuestion)q).StopFrameUrl : null,
                    q.MediaType, q.UserId, false))
                .ToListAsync(ct);

            if (quiz.CoverAssetId is Guid cover)
                questions.Insert(0, new NoticeMediaCandidate(null, quiz.Title, cover, quiz.ImageUrl, null,
                    QuestionMediaType.Image, quiz.UserId, true));
            return questions;
        }

        public Task<NoticeMediaCandidate?> GetQuestionMediaAsync(int questionId, CancellationToken ct = default) =>
            db.Questions.IgnoreQueryFilters().AsNoTracking()
                .Where(q => q.Id == questionId && q.MediaAssetId != null)
                .Select(q => new NoticeMediaCandidate(
                    q.Id, q.Text, q.MediaAssetId!.Value, q.MediaUrl,
                    q is WhatHappensNextQuestion ? ((WhatHappensNextQuestion)q).StopFrameUrl : null,
                    q.MediaType, q.UserId, false))
                .FirstOrDefaultAsync(ct);

        public Task<string?> GetQuizTitleAsync(int quizId, CancellationToken ct = default) =>
            db.Quizzes.IgnoreQueryFilters().Where(z => z.Id == quizId).Select(z => (string?)z.Title).FirstOrDefaultAsync(ct);

        public Task<int?> GetQuizIdByShareTokenAsync(string token, CancellationToken ct = default) =>
            db.Quizzes.IgnoreQueryFilters().Where(z => z.ShareToken == token).Select(z => (int?)z.Id).FirstOrDefaultAsync(ct);
    }
}
