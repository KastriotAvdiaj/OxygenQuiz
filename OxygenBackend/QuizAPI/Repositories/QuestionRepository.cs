using Microsoft.EntityFrameworkCore;
using QuizAPI.Common;
using QuizAPI.Data;
using QuizAPI.Models;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Repositories
{
    /// <summary>
    /// EF Core implementation of <see cref="IQuestionRepository"/>. The single place that knows
    /// how a question graph is loaded (which navigations, tracked vs. no-tracking).
    /// </summary>
    public class QuestionRepository : IQuestionRepository
    {
        private readonly ApplicationDbContext _context;

        public QuestionRepository(ApplicationDbContext context) => _context = context;

        // Standard navigations every question DTO needs.
        // Every bank read goes through here, so a question deleted from the bank but kept for
        // history (QuestionBase.DeletedAt) is gone from all of them at once.
        private static IQueryable<T> WithRelations<T>(IQueryable<T> source) where T : QuestionBase =>
            source.Where(q => q.DeletedAt == null)
                  .Include(q => q.Difficulty)
                  .Include(q => q.Category)
                  .Include(q => q.Language)
                  .Include(q => q.User);

        // ── Composable read queries ───────────────────────────────────────────────
        public IQueryable<QuestionBase> Query() =>
            WithRelations(_context.Questions.AsNoTracking());

        // Plain multiple choice only. TPH returns subclasses from a base set, and a
        // what-happens-next question IS a multiple-choice question in the model (ADR 0048) — but in
        // the bank's typed lists, its editor and its update endpoint it is its own type.
        public IQueryable<MultipleChoiceQuestion> QueryMultipleChoice() =>
            WithRelations(_context.MultipleChoiceQuestions.AsNoTracking()
                .Where(q => q.Type == QuestionType.MultipleChoice)
                .Include(q => q.AnswerOptions));

        public IQueryable<WhatHappensNextQuestion> QueryWhatHappensNext() =>
            WithRelations(_context.WhatHappensNextQuestions.AsNoTracking()
                .Include(q => q.AnswerOptions)
                .Include(q => q.VideoCut));

        public IQueryable<TrueFalseQuestion> QueryTrueFalse() =>
            WithRelations(_context.TrueFalseQuestions.AsNoTracking());

        public IQueryable<TypeTheAnswerQuestion> QueryTypeTheAnswer() =>
            WithRelations(_context.TypeTheAnswerQuestions.AsNoTracking());

        // ── Single-item reads ─────────────────────────────────────────────────────
        public Task<QuestionBase?> GetBaseByIdAsync(int id, CancellationToken ct = default) =>
            Query().FirstOrDefaultAsync(q => q.Id == id, ct);

        public Task<MultipleChoiceQuestion?> GetMultipleChoiceByIdAsync(int id, CancellationToken ct = default) =>
            QueryMultipleChoice().FirstOrDefaultAsync(q => q.Id == id, ct);

        public Task<WhatHappensNextQuestion?> GetWhatHappensNextByIdAsync(int id, CancellationToken ct = default) =>
            QueryWhatHappensNext().FirstOrDefaultAsync(q => q.Id == id, ct);

        public Task<TrueFalseQuestion?> GetTrueFalseByIdAsync(int id, CancellationToken ct = default) =>
            QueryTrueFalse().FirstOrDefaultAsync(q => q.Id == id, ct);

        public Task<TypeTheAnswerQuestion?> GetTypeTheAnswerByIdAsync(int id, CancellationToken ct = default) =>
            QueryTypeTheAnswer().FirstOrDefaultAsync(q => q.Id == id, ct);

        public async Task<Guid?> GetOwnerIdAsync(int id, CancellationToken ct = default) =>
            await _context.Questions
                .Where(q => q.Id == id && q.DeletedAt == null)
                .Select(q => (Guid?)q.UserId)
                .FirstOrDefaultAsync(ct);

        public Task<bool> IsUsedInAnyQuizAsync(int id, CancellationToken ct = default) =>
            _context.QuizQuestions.IgnoreQueryFilters()
                .AnyAsync(qq => qq.QuestionId == id && qq.RemovedInVersion == null && qq.Quiz.DeletedAt == null, ct);

        public Task<bool> HasHistoryAsync(int id, CancellationToken ct = default) =>
            _context.QuizQuestions.IgnoreQueryFilters().AnyAsync(qq => qq.QuestionId == id, ct);

        // IgnoreQueryFilters on Questions: the visibility filter is about who may *read* a
        // question, and the owner clamp below already decides that here. Live rows only
        // (RemovedInVersion == null) in quizzes that aren't soft-deleted: a quiz that dropped the
        // question in an earlier version no longer uses it. Any UserAnswer row counts as played —
        // a served-but-unanswered question still has a row, and its results still show it.
        public Task<List<QuestionEditFacts>> GetEditFactsAsync(
            IReadOnlyCollection<int> ids, Guid ownerId, int? exceptQuizId, CancellationToken ct = default) =>
            _context.Questions
                .IgnoreQueryFilters()
                .Where(q => ids.Contains(q.Id) && q.UserId == ownerId)
                .Select(q => new QuestionEditFacts(
                    q.Id,
                    q.UserId,
                    _context.QuizQuestions
                        .Where(qq => qq.QuestionId == q.Id
                                     && qq.RemovedInVersion == null
                                     && qq.Quiz.DeletedAt == null
                                     && (exceptQuizId == null || qq.QuizId != exceptQuizId))
                        .Select(qq => qq.QuizId)
                        .Distinct()
                        .Count(),
                    _context.UserAnswers.Any(a => a.QuizQuestion.QuestionId == q.Id),
                    _context.QuizQuestions
                        .Where(qq => qq.QuestionId == q.Id
                                     && qq.RemovedInVersion == null
                                     && qq.Quiz.DeletedAt == null
                                     && qq.Quiz.IsPicked)
                        .Select(qq => qq.QuizId)
                        .Distinct()
                        .Count()))
                .ToListAsync(ct);

        // IgnoreQueryFilters so a soft-deleted lookup still resolves to a name — the caller needs
        // to distinguish "this row is Unspecified" from "this id doesn't exist", and a filtered-out
        // row would silently read as the latter.
        public async Task<(string? Category, string? Language)> GetClassificationNamesAsync(
            int categoryId, int languageId, CancellationToken ct = default)
        {
            var category = await _context.QuestionCategories
                .IgnoreQueryFilters()
                .Where(c => c.Id == categoryId)
                .Select(c => c.Name)
                .FirstOrDefaultAsync(ct);

            var language = await _context.QuestionLanguages
                .IgnoreQueryFilters()
                .Where(l => l.Id == languageId)
                .Select(l => l.Language)
                .FirstOrDefaultAsync(ct);

            return (category, language);
        }

        // ── Tracked reads for mutation ────────────────────────────────────────────
        public Task<MultipleChoiceQuestion?> GetMultipleChoiceForUpdateAsync(int id, Guid? ownerId, CancellationToken ct = default)
        {
            var query = _context.MultipleChoiceQuestions
                .Include(q => q.AnswerOptions)
                .Where(q => q.Id == id && q.Type == QuestionType.MultipleChoice);

            if (ownerId is { } uid) query = query.Where(q => q.UserId == uid);
            return query.FirstOrDefaultAsync(ct);
        }

        public Task<WhatHappensNextQuestion?> GetWhatHappensNextForUpdateAsync(int id, Guid? ownerId, CancellationToken ct = default)
        {
            var query = _context.WhatHappensNextQuestions
                .Include(q => q.AnswerOptions)
                .Where(q => q.Id == id);
            if (ownerId is { } uid) query = query.Where(q => q.UserId == uid);
            return query.FirstOrDefaultAsync(ct);
        }

        public Task<TrueFalseQuestion?> GetTrueFalseForUpdateAsync(int id, Guid? ownerId, CancellationToken ct = default)
        {
            var query = _context.TrueFalseQuestions.Where(q => q.Id == id);
            if (ownerId is { } uid) query = query.Where(q => q.UserId == uid);
            return query.FirstOrDefaultAsync(ct);
        }

        public Task<TypeTheAnswerQuestion?> GetTypeTheAnswerForUpdateAsync(int id, Guid? ownerId, CancellationToken ct = default)
        {
            var query = _context.TypeTheAnswerQuestions.Where(q => q.Id == id);
            if (ownerId is { } uid) query = query.Where(q => q.UserId == uid);
            return query.FirstOrDefaultAsync(ct);
        }

        public Task<QuestionBase?> GetTrackedByIdAsync(int id, CancellationToken ct = default) =>
            _context.Questions.FirstOrDefaultAsync(q => q.Id == id && q.DeletedAt == null, ct);

        // A quiz "uses" a question when the question is in its current version and the quiz isn't
        // deleted. Older versions and deleted quizzes are history: they keep the question alive,
        // but they don't stop anyone deleting it from the bank.
        public Task<List<QuestionUsageRow>> GetLiveUsageAsync(int id, CancellationToken ct = default) =>
            _context.QuizQuestions.IgnoreQueryFilters()
                .Where(qq => qq.QuestionId == id && qq.RemovedInVersion == null && qq.Quiz.DeletedAt == null)
                .Select(qq => new QuestionUsageRow(qq.QuizId, qq.Quiz.Title, qq.Quiz.Status, qq.Quiz.UserId, qq.Quiz.User.Username))
                .Distinct()
                .ToListAsync(ct);

        public async Task<(int DeletedQuizzes, int OlderVersions)> GetHistoryUsageAsync(int id, CancellationToken ct = default)
        {
            var rows = _context.QuizQuestions.IgnoreQueryFilters().Where(qq => qq.QuestionId == id);
            var deleted = await rows.Where(qq => qq.Quiz.DeletedAt != null).Select(qq => qq.QuizId).Distinct().CountAsync(ct);
            var older = await rows.Where(qq => qq.Quiz.DeletedAt == null && qq.RemovedInVersion != null
                    && !rows.Any(live => live.QuizId == qq.QuizId && live.RemovedInVersion == null))
                .Select(qq => qq.QuizId).Distinct().CountAsync(ct);
            return (deleted, older);
        }

        // ── Writes ────────────────────────────────────────────────────────────────
        public async Task AddMultipleChoiceAsync(MultipleChoiceQuestion question, CancellationToken ct = default) =>
            await _context.MultipleChoiceQuestions.AddAsync(question, ct);

        public async Task AddWhatHappensNextAsync(WhatHappensNextQuestion question, CancellationToken ct = default) =>
            await _context.WhatHappensNextQuestions.AddAsync(question, ct);

        public async Task AddTrueFalseAsync(TrueFalseQuestion question, CancellationToken ct = default) =>
            await _context.TrueFalseQuestions.AddAsync(question, ct);

        public async Task AddTypeTheAnswerAsync(TypeTheAnswerQuestion question, CancellationToken ct = default) =>
            await _context.TypeTheAnswerQuestions.AddAsync(question, ct);

        public void Remove(QuestionBase question) => _context.Questions.Remove(question);

        public Task<int> SaveChangesAsync(CancellationToken ct = default) => _context.SaveChangesAsync(ct);

        public Task TouchQuizzesContainingAsync(int questionId, CancellationToken ct = default)
        {
            var now = DateTime.UtcNow;
            // Soft-deleted quizzes are left alone by the query filter; they have no listing anyway.
            return _context.Quizzes
                .Where(q => q.QuizQuestions.Any(qq => qq.QuestionId == questionId && qq.RemovedInVersion == null))
                .ExecuteUpdateAsync(s => s.SetProperty(q => q.UpdatedAt, now), ct);
        }

        public Task UnpickQuizzesContainingAsync(int questionId, CancellationToken ct = default) =>
            _context.Quizzes
                .Where(q => q.IsPicked
                    && q.QuizQuestions.Any(qq => qq.QuestionId == questionId && qq.RemovedInVersion == null))
                .ExecuteUpdateAsync(s => s
                    .SetProperty(q => q.IsPicked, false)
                    .SetProperty(q => q.PickedAt, (DateTime?)null), ct);
    }
}
