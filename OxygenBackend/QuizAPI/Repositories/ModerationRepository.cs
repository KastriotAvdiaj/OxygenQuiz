using Microsoft.EntityFrameworkCore;
using QuizAPI.Data;
using QuizAPI.Models;
using QuizAPI.Models.Moderation;
using QuizAPI.Models.Quiz;

namespace QuizAPI.Repositories.Interfaces
{
    public interface IModerationRepository
    {
        Task AddReportAsync(ContentReport report, CancellationToken ct = default);
        Task<int> SaveChangesAsync(CancellationToken ct = default);

        Task<bool> HasOpenReportAsync(Guid reporterId, int? questionId, int? quizId, CancellationToken ct = default);

        /// <summary>Tracked, unfiltered (a report is a fact about the row, whoever reads it).</summary>
        Task<QuestionBase?> GetQuestionAsync(int id, CancellationToken ct = default);


        /// <summary>Tracked; soft-deleted quizzes are not reportable.</summary>
        Task<Quiz?> GetQuizAsync(int id, CancellationToken ct = default);

        /// <summary>
        /// Whether <paramref name="userId"/> could have seen this question: the caller's question
        /// filter lets them read it (public, theirs, in a Public quiz), or they have played a quiz it
        /// is in — an Unlisted one through its share link, a lobby's. What a report and "Show
        /// anyway" require, so neither can probe ids the caller was never shown.
        /// </summary>
        Task<bool> CanReachQuestionAsync(int questionId, Guid userId, CancellationToken ct = default);

        /// <summary>The same for a quiz: Public, or one the caller has played.</summary>
        Task<bool> CanReachQuizAsync(int quizId, Guid userId, CancellationToken ct = default);

        /// <summary>Distinct reporters with an open report of <paramref name="reason"/> on the target.</summary>
        Task<int> CountOpenReportersAsync(int? questionId, int? quizId, ReportReason reason, CancellationToken ct = default);

        /// <summary>Quizzes in which the question is live (not retired by a later version). Tracked.</summary>
        Task<List<Quiz>> GetQuizzesWithLiveQuestionAsync(int questionId, CancellationToken ct = default);

        /// <summary>Open reports on one target, tracked, for resolving them together.</summary>
        Task<List<ContentReport>> GetOpenReportsAsync(int? questionId, int? quizId, CancellationToken ct = default);

        /// <summary>Every open report with its question and quiz, for the admin lanes.</summary>
        Task<List<ContentReport>> ListOpenWithTargetsAsync(CancellationToken ct = default);

        /// <summary>The most recently resolved reports, for the Resolved lane.</summary>
        Task<List<ContentReport>> ListRecentlyResolvedAsync(int take, CancellationToken ct = default);

        /// <summary>Open wrong-answer reports on content <paramref name="authorId"/> owns.</summary>
        Task<List<ContentReport>> ListOpenWrongAnswerForAuthorAsync(Guid authorId, CancellationToken ct = default);

        Task<List<QuestionBase>> GetQuestionsUsingAssetAsync(Guid assetId, CancellationToken ct = default);
        Task<List<Quiz>> GetQuizzesUsingAssetAsync(Guid assetId, CancellationToken ct = default);

        /// <summary>Video cuts with the asset as one of their parts (lead-up, reveal or stop frame). Tracked.</summary>
        Task<List<QuizAPI.Models.Media.VideoCut>> GetVideoCutsUsingAssetAsync(Guid assetId, CancellationToken ct = default);

        /// <summary>What-happens-next questions playing one of these cuts. Tracked, unfiltered.</summary>
        Task<List<WhatHappensNextQuestion>> GetQuestionsPlayingCutsAsync(IReadOnlyCollection<Guid> cutIds, CancellationToken ct = default);

        /// <summary>Usernames by id, for the queue's "by" column.</summary>
        Task<Dictionary<Guid, string>> GetUsernamesAsync(IEnumerable<Guid> ids, CancellationToken ct = default);

        /// <summary>Whether the account holds Admin or SuperAdmin — staff content skips the author step.</summary>
        Task<bool> IsStaffAsync(Guid userId, CancellationToken ct = default);

        // ── Needs fixing (upheld, not yet marked fixed) ─────────────────────────────────────

        /// <summary>Upheld, unfixed reports on these questions, and on the quiz itself when given — read-only.</summary>
        Task<List<ContentReport>> ListNeedsFixingAsync(IReadOnlyCollection<int> questionIds, int? quizId, CancellationToken ct = default);

        /// <summary>The same, tracked, for one question or one quiz — to mark them fixed.</summary>
        Task<List<ContentReport>> GetNeedsFixingAsync(int? questionId, int? quizId, CancellationToken ct = default);

        /// <summary>Reports on one question or quiz marked fixed at exactly this moment — tracked, for an undo.</summary>
        Task<List<ContentReport>> GetFixedAtAsync(int? questionId, int? quizId, DateTime fixedAt, CancellationToken ct = default);

        /// <summary>The questions in the quiz's current version.</summary>
        Task<List<int>> GetLiveQuestionIdsAsync(int quizId, CancellationToken ct = default);

        /// <summary>
        /// Whether anything still stands against the quiz: an upheld report not yet fixed, or an open
        /// harmful one — on the quiz itself or on a question in its current version.
        /// </summary>
        Task<bool> HasOutstandingAsync(int quizId, CancellationToken ct = default);

        /// <summary>When the last report upheld against the quiz or its current questions was decided.</summary>
        Task<DateTime?> LastUpheldAtAsync(int quizId, CancellationToken ct = default);
    }
}

namespace QuizAPI.Repositories
{
    using QuizAPI.Repositories.Interfaces;

    /// <summary>
    /// Data access for reports and moderation. Question reads ignore the global filter: whether a
    /// question was reported, or holds a reported image, is a fact about the database, and the
    /// moderator reading it isn't the question's audience.
    /// </summary>
    public sealed class ModerationRepository(ApplicationDbContext db) : IModerationRepository
    {
        public async Task AddReportAsync(ContentReport report, CancellationToken ct = default) =>
            await db.ContentReports.AddAsync(report, ct);

        public Task<int> SaveChangesAsync(CancellationToken ct = default) => db.SaveChangesAsync(ct);

        public Task<bool> HasOpenReportAsync(Guid reporterId, int? questionId, int? quizId, CancellationToken ct = default) =>
            questionId is int q
                ? db.ContentReports.AnyAsync(r => r.ReporterId == reporterId && r.QuestionId == q && r.Status == ReportStatus.Open, ct)
                : db.ContentReports.AnyAsync(r => r.ReporterId == reporterId && r.QuestionId == null && r.QuizId == quizId && r.Status == ReportStatus.Open, ct);

        public Task<QuestionBase?> GetQuestionAsync(int id, CancellationToken ct = default) =>
            db.Questions.IgnoreQueryFilters().FirstOrDefaultAsync(q => q.Id == id, ct);


        public Task<Quiz?> GetQuizAsync(int id, CancellationToken ct = default) =>
            db.Quizzes.FirstOrDefaultAsync(q => q.Id == id, ct);

        public async Task<bool> CanReachQuestionAsync(int questionId, Guid userId, CancellationToken ct = default) =>
            await db.Questions.AnyAsync(q => q.Id == questionId, ct)
            || await db.QuizQuestions.AnyAsync(qq => qq.QuestionId == questionId
                && db.QuizSessions.Any(s => s.QuizId == qq.QuizId && s.UserId == userId), ct);

        public Task<bool> CanReachQuizAsync(int quizId, Guid userId, CancellationToken ct = default) =>
            db.Quizzes.AnyAsync(q => q.Id == quizId
                && (q.Status == QuizStatus.Public || db.QuizSessions.Any(s => s.QuizId == q.Id && s.UserId == userId)), ct);

        public Task<int> CountOpenReportersAsync(int? questionId, int? quizId, ReportReason reason, CancellationToken ct = default) =>
            (questionId is int q
                ? db.ContentReports.Where(r => r.QuestionId == q)
                : db.ContentReports.Where(r => r.QuestionId == null && r.QuizId == quizId))
            .Where(r => r.Status == ReportStatus.Open && r.Reason == reason)
            .Select(r => r.ReporterId).Distinct().CountAsync(ct);

        public Task<List<Quiz>> GetQuizzesWithLiveQuestionAsync(int questionId, CancellationToken ct = default) =>
            db.Quizzes.Where(z => z.QuizQuestions.Any(qq => qq.QuestionId == questionId && qq.RemovedInVersion == null))
                .ToListAsync(ct);

        public Task<List<ContentReport>> GetOpenReportsAsync(int? questionId, int? quizId, CancellationToken ct = default) =>
            (questionId is int q
                ? db.ContentReports.Where(r => r.QuestionId == q)
                : db.ContentReports.Where(r => r.QuestionId == null && r.QuizId == quizId))
            .Where(r => r.Status == ReportStatus.Open).ToListAsync(ct);

        public Task<List<ContentReport>> ListOpenWithTargetsAsync(CancellationToken ct = default) =>
            db.ContentReports.IgnoreQueryFilters()
                .Where(r => r.Status == ReportStatus.Open)
                .Include(r => r.Question).Include(r => r.Quiz)
                .AsNoTracking().ToListAsync(ct);

        public Task<List<ContentReport>> ListRecentlyResolvedAsync(int take, CancellationToken ct = default) =>
            db.ContentReports.IgnoreQueryFilters()
                .Where(r => r.Status == ReportStatus.Resolved)
                .OrderByDescending(r => r.ResolvedAt).Take(take)
                .Include(r => r.Question).Include(r => r.Quiz)
                .AsNoTracking().ToListAsync(ct);

        public Task<List<ContentReport>> ListOpenWrongAnswerForAuthorAsync(Guid authorId, CancellationToken ct = default) =>
            db.ContentReports.IgnoreQueryFilters()
                .Where(r => r.Status == ReportStatus.Open && r.Reason == ReportReason.WrongAnswer
                    && ((r.QuestionId != null && r.Question!.UserId == authorId)
                        || (r.QuestionId == null && r.Quiz!.UserId == authorId)))
                .Include(r => r.Question).Include(r => r.Quiz)
                .OrderByDescending(r => r.CreatedAt)
                .AsNoTracking().ToListAsync(ct);

        public Task<List<QuestionBase>> GetQuestionsUsingAssetAsync(Guid assetId, CancellationToken ct = default) =>
            db.Questions.IgnoreQueryFilters().Where(q => q.MediaAssetId == assetId).ToListAsync(ct);

        public Task<List<Quiz>> GetQuizzesUsingAssetAsync(Guid assetId, CancellationToken ct = default) =>
            db.Quizzes.IgnoreQueryFilters().Where(q => q.CoverAssetId == assetId).ToListAsync(ct);

        public Task<List<QuizAPI.Models.Media.VideoCut>> GetVideoCutsUsingAssetAsync(Guid assetId, CancellationToken ct = default) =>
            db.VideoCuts.Where(c => c.LeadUpAssetId == assetId || c.RevealAssetId == assetId || c.StopFrameAssetId == assetId)
                .ToListAsync(ct);

        public Task<List<WhatHappensNextQuestion>> GetQuestionsPlayingCutsAsync(IReadOnlyCollection<Guid> cutIds, CancellationToken ct = default) =>
            db.WhatHappensNextQuestions.IgnoreQueryFilters()
                .Where(q => q.VideoCutId != null && cutIds.Contains(q.VideoCutId.Value)).ToListAsync(ct);

        public async Task<Dictionary<Guid, string>> GetUsernamesAsync(IEnumerable<Guid> ids, CancellationToken ct = default)
        {
            var set = ids.Distinct().ToList();
            return await db.Users.IgnoreQueryFilters().Where(u => set.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.Username, ct);
        }

        public Task<List<ContentReport>> ListNeedsFixingAsync(IReadOnlyCollection<int> questionIds, int? quizId, CancellationToken ct = default) =>
            db.ContentReports.IgnoreQueryFilters().Where(ContentReport.NeedsFixing)
                .Where(r => (r.QuestionId != null && questionIds.Contains(r.QuestionId.Value))
                    || (quizId != null && r.QuestionId == null && r.QuizId == quizId))
                .Include(r => r.Question).Include(r => r.Quiz)
                .AsNoTracking().ToListAsync(ct);

        public Task<List<ContentReport>> GetNeedsFixingAsync(int? questionId, int? quizId, CancellationToken ct = default) =>
            (questionId is int q
                ? db.ContentReports.Where(r => r.QuestionId == q)
                : db.ContentReports.Where(r => r.QuestionId == null && r.QuizId == quizId))
            .Where(ContentReport.NeedsFixing).ToListAsync(ct);

        public Task<List<ContentReport>> GetFixedAtAsync(int? questionId, int? quizId, DateTime fixedAt, CancellationToken ct = default) =>
            (questionId is int q
                ? db.ContentReports.Where(r => r.QuestionId == q)
                : db.ContentReports.Where(r => r.QuestionId == null && r.QuizId == quizId))
            .Where(r => r.FixedAt == fixedAt).ToListAsync(ct);

        public Task<List<int>> GetLiveQuestionIdsAsync(int quizId, CancellationToken ct = default) =>
            db.QuizQuestions.Where(qq => qq.QuizId == quizId && qq.RemovedInVersion == null)
                .Select(qq => qq.QuestionId).ToListAsync(ct);

        private IQueryable<ContentReport> AgainstQuiz(int quizId) =>
            db.ContentReports.IgnoreQueryFilters().Where(r =>
                (r.QuestionId == null && r.QuizId == quizId)
                || (r.QuestionId != null && db.QuizQuestions.Any(qq =>
                    qq.QuizId == quizId && qq.RemovedInVersion == null && qq.QuestionId == r.QuestionId)));

        public Task<bool> HasOutstandingAsync(int quizId, CancellationToken ct = default) =>
            AgainstQuiz(quizId).AnyAsync(r =>
                (r.Outcome == ReportOutcome.Upheld && r.FixedAt == null)
                || (r.Status == ReportStatus.Open
                    && (r.Reason == ReportReason.InappropriateMedia || r.Reason == ReportReason.Offensive)), ct);

        public Task<DateTime?> LastUpheldAtAsync(int quizId, CancellationToken ct = default) =>
            AgainstQuiz(quizId).Where(r => r.Outcome == ReportOutcome.Upheld).MaxAsync(r => r.ResolvedAt, ct);

        public Task<bool> IsStaffAsync(Guid userId, CancellationToken ct = default) =>
            db.Users.IgnoreQueryFilters().AnyAsync(u => u.Id == userId
                && u.UserRoles.Any(ur => ur.Role.Name == "Admin" || ur.Role.Name == "SuperAdmin"), ct);
    }
}
