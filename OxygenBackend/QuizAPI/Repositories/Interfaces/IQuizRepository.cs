using Microsoft.EntityFrameworkCore.Storage;
using QuizAPI.ManyToManyTables;
using QuizAPI.DTOs.Quiz;
using QuizAPI.Models.Quiz;

namespace QuizAPI.Repositories.Interfaces
{
    /// <summary>
    /// Data-access boundary for quizzes and their quiz-question join rows. Owns every EF query
    /// behind <c>QuizService</c>, including the existence checks the create/update flows validate
    /// against and the transaction the multi-step writes run inside.
    /// </summary>
    public interface IQuizRepository
    {
        /// <summary>No-tracking quiz query with the standard navigations (User / Category /
        /// Language / Difficulty / QuizQuestions) included, for filtering + mapping.
        /// When <paramref name="includeDeleted"/> is true the global soft-delete query filter is
        /// bypassed (admin-only), so soft-deleted quizzes are returned alongside live ones.</summary>
        IQueryable<Quiz> Query(bool includeDeleted = false);

        Task<Quiz?> GetByIdAsync(int id, CancellationToken ct = default);
        Task<bool> ExistsAsync(int id, CancellationToken ct = default);

        /// <summary>
        /// Looks up a live quiz by its share token, bypassing the discovery query filter so an
        /// Unlisted quiz is reachable (the token is the access grant). Soft-deleted quizzes are
        /// still excluded. Returns null when no live quiz carries the token.
        /// </summary>
        Task<Quiz?> GetByShareTokenAsync(string shareToken, CancellationToken ct = default);

        /// <summary>
        /// Fetches a live quiz by id whatever its status (Unlisted/Draft included), for
        /// authorization checks that must see the quiz regardless of the caller. Soft-deleted
        /// quizzes are excluded. (Quiz has no visibility query filter — ADR 0019 — so the status
        /// is always the caller's job to check.)
        /// </summary>
        Task<Quiz?> GetByIdUnfilteredAsync(int id, CancellationToken ct = default);

        /// <summary>The quiz's questions with full question detail, ordered by position.
        /// When <paramref name="ignoreFilters"/> is true the QuestionBase discovery filter is
        /// bypassed (used by the authorized multiplayer match running without a current user).</summary>
        Task<List<QuizQuestion>> GetQuizQuestionsAsync(int quizId, bool ignoreFilters = false, CancellationToken ct = default);

        // ── Tracked reads for mutation ────────────────────────────────────────────
        Task<Quiz?> GetWithQuestionsForUpdateAsync(int id, CancellationToken ct = default);
        Task<Quiz?> GetTrackedAsync(int id, CancellationToken ct = default);

        // ── Validation helpers ────────────────────────────────────────────────────
        /// <summary>True only if the category, language and difficulty (and, when supplied, the
        /// user) all exist — the referential check the create/update flows enforce.</summary>
        Task<bool> ReferencedEntitiesExistAsync(
            int categoryId, int languageId, int difficultyId, Guid? userId = null, CancellationToken ct = default);

        /// <summary>
        /// Display names of the referenced category, language and difficulty; null for any id that
        /// doesn't exist.
        ///
        /// <para>Two rules read this. The AI import refuses a quiz whose category or language is
        /// the seeded "Unspecified" row, because its questions inherit those values and a question
        /// may never be stored as Unspecified. The publication gate refuses <c>Public</c> on any
        /// quiz where any of the three is Unspecified — difficulty included, which is why this
        /// returns it. See docs/quiz/quiz-question-classification.md and quiz-visibility.md.</para>
        /// </summary>
        Task<(string? Category, string? Language, string? Difficulty)> GetClassificationNamesAsync(
            int categoryId, int languageId, int difficultyId, CancellationToken ct = default);

        /// <summary>True if every distinct id in <paramref name="questionIds"/> exists.</summary>
        Task<bool> AllQuestionsExistAsync(IReadOnlyCollection<int> questionIds, CancellationToken ct = default);

        /// <summary>
        /// True when every id is a question <paramref name="userId"/> owns or a Public one — what
        /// anyone, admins included, may add to a quiz (docs/quiz/question-bank.md, "Picking").
        /// </summary>
        Task<bool> AllQuestionsAttachableAsync(
            IReadOnlyCollection<int> questionIds, Guid userId, CancellationToken ct = default);

        /// <summary>
        /// True when any of these questions is a what-happens-next question with no video attached
        /// yet — still being cut, or failed. Such a quiz can be saved as a Draft but not published.
        /// </summary>
        Task<bool> AnyVideoNotReadyAsync(IReadOnlyCollection<int> questionIds, CancellationToken ct = default);

        /// <summary>The same, for the questions live in a saved quiz's current version.</summary>
        Task<bool> AnyVideoNotReadyInQuizAsync(int quizId, CancellationToken ct = default);

        /// <summary>One live quiz as its card shows it, at any status — no access check. Null when it
        /// doesn't exist or is deleted.</summary>
        Task<QuizSummaryDTO?> GetSummaryAsync(int quizId, CancellationToken ct = default);

        /// <summary>Which of <paramref name="quizIds"/> this user has finished, alone or in a match. A
        /// session left halfway is closed as completed too, so abandoned ones are left out.</summary>
        Task<HashSet<int>> GetFinishedQuizIdsAsync(
            Guid userId, IReadOnlyCollection<int> quizIds, CancellationToken ct = default);

        /// <summary>Whether the quiz's current version contains a what-happens-next question.</summary>
        Task<bool> HasWhatHappensNextAsync(int quizId, CancellationToken ct = default);

        // ── Writes ────────────────────────────────────────────────────────────────
        Task AddAsync(Quiz quiz, CancellationToken ct = default);
        Task AddQuizQuestionsAsync(IEnumerable<QuizQuestion> quizQuestions, CancellationToken ct = default);
        Task AddQuizQuestionAsync(QuizQuestion quizQuestion, CancellationToken ct = default);
        // QuizQuestion rows are never hard-deleted — edits retire rows via RemovedInVersion
        // (docs/quiz/quiz-editing.md), so session/answer FKs stay valid forever.
        void Remove(Quiz quiz);
        Task<int> SaveChangesAsync(CancellationToken ct = default);

        /// <summary>Begins a DB transaction for the multi-step create/update/delete flows.</summary>
        Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct = default);
    }
}
