using QuizAPI.Models;

namespace QuizAPI.Repositories.Interfaces
{
    /// <summary>
    /// Data-access boundary for questions. Owns every EF query touching the question tables so
    /// <c>QuestionService</c> can stay focused on mapping, validation and the filtering framework.
    ///
    /// Read methods return <b>no-tracking</b> graphs with the standard navigations
    /// (Difficulty / Category / Language / User, plus AnswerOptions for multiple-choice) already
    /// included, so callers can project or map without re-specifying includes. The <c>*ForUpdate</c>
    /// methods return <b>tracked</b> entities meant to be mutated and saved.
    /// </summary>
    public interface IQuestionRepository
    {
        // ── Composable read queries (no-tracking, standard includes) ──────────────
        // Exposed as IQueryable so the service can layer the shared FilterEngine, AutoMapper
        // ProjectTo and pagination on top — mirrors IUserRepository.Query().
        IQueryable<QuestionBase> Query();
        /// <summary>Plain multiple choice — never a what-happens-next question, which is one in the model.</summary>
        IQueryable<MultipleChoiceQuestion> QueryMultipleChoice();
        IQueryable<WhatHappensNextQuestion> QueryWhatHappensNext();
        IQueryable<TrueFalseQuestion> QueryTrueFalse();
        IQueryable<TypeTheAnswerQuestion> QueryTypeTheAnswer();

        // ── Single-item reads (no-tracking, fully included) ───────────────────────
        Task<QuestionBase?> GetBaseByIdAsync(int id, CancellationToken ct = default);
        Task<MultipleChoiceQuestion?> GetMultipleChoiceByIdAsync(int id, CancellationToken ct = default);
        Task<WhatHappensNextQuestion?> GetWhatHappensNextByIdAsync(int id, CancellationToken ct = default);
        Task<TrueFalseQuestion?> GetTrueFalseByIdAsync(int id, CancellationToken ct = default);
        Task<TypeTheAnswerQuestion?> GetTypeTheAnswerByIdAsync(int id, CancellationToken ct = default);

        Task<Guid?> GetOwnerIdAsync(int id, CancellationToken ct = default);
        /// <summary>In the current version of a quiz that isn't deleted.</summary>
        Task<bool> IsUsedInAnyQuizAsync(int id, CancellationToken ct = default);
        /// <summary>Any quiz row at all — deleted quizzes and older versions included.</summary>
        Task<bool> HasHistoryAsync(int id, CancellationToken ct = default);
        Task<List<QuestionUsageRow>> GetLiveUsageAsync(int id, CancellationToken ct = default);
        Task<(int DeletedQuizzes, int OlderVersions)> GetHistoryUsageAsync(int id, CancellationToken ct = default);

        /// <summary>
        /// The facts <see cref="QuizAPI.Common.QuestionEditRule"/> needs, for those of
        /// <paramref name="ids"/> that <paramref name="ownerId"/> owns (other ids are simply absent —
        /// nothing about someone else's question is read). <paramref name="exceptQuizId"/> is the
        /// quiz being edited, not counted as "another quiz"; null while a quiz is being created.
        /// </summary>
        Task<List<QuizAPI.Common.QuestionEditFacts>> GetEditFactsAsync(
            IReadOnlyCollection<int> ids, Guid ownerId, int? exceptQuizId, CancellationToken ct = default);

        /// <summary>
        /// Display names of the referenced category and language; either is null when that id
        /// doesn't exist. The service uses this to reject the seeded "Unspecified" rows **by name**
        /// rather than by a hard-coded id, matching the frontend's `isUnspecifiedLookup` — row
        /// ordering isn't guaranteed across environments. See docs/quiz/quiz-question-classification.md.
        /// </summary>
        Task<(string? Category, string? Language)> GetClassificationNamesAsync(
            int categoryId, int languageId, CancellationToken ct = default);

        // ── Tracked reads for mutation ────────────────────────────────────────────
        // When ownerId is supplied the lookup is clamped to that owner (used to enforce
        // "you may only edit your own" without a separate query).
        Task<MultipleChoiceQuestion?> GetMultipleChoiceForUpdateAsync(int id, Guid? ownerId, CancellationToken ct = default);
        Task<WhatHappensNextQuestion?> GetWhatHappensNextForUpdateAsync(int id, Guid? ownerId, CancellationToken ct = default);
        Task<TrueFalseQuestion?> GetTrueFalseForUpdateAsync(int id, Guid? ownerId, CancellationToken ct = default);
        Task<TypeTheAnswerQuestion?> GetTypeTheAnswerForUpdateAsync(int id, Guid? ownerId, CancellationToken ct = default);

        /// <summary>Tracked, no includes — used by delete after the ownership/usage checks.</summary>
        Task<QuestionBase?> GetTrackedByIdAsync(int id, CancellationToken ct = default);

        // ── Writes ────────────────────────────────────────────────────────────────
        Task AddMultipleChoiceAsync(MultipleChoiceQuestion question, CancellationToken ct = default);
        Task AddWhatHappensNextAsync(WhatHappensNextQuestion question, CancellationToken ct = default);
        Task AddTrueFalseAsync(TrueFalseQuestion question, CancellationToken ct = default);
        Task AddTypeTheAnswerAsync(TypeTheAnswerQuestion question, CancellationToken ct = default);
        void Remove(QuestionBase question);
        Task<int> SaveChangesAsync(CancellationToken ct = default);

        /// <summary>
        /// Sets <c>UpdatedAt</c> to now on every quiz this question is live in
        /// (<c>RemovedInVersion IS NULL</c>), whoever owns those quizzes — one <c>UPDATE</c>. A
        /// question is shared across quizzes, so an edit from the question bank changes them all.
        /// Not supported by the InMemory provider (ExecuteUpdate); tests mock this.
        /// docs/quiz/quiz-listing.md, "Quiz.UpdatedAt".
        /// </summary>
        Task TouchQuizzesContainingAsync(int questionId, CancellationToken ct = default);

        /// <summary>
        /// Takes every picked quiz this question is live in out of the picked catalogue — one
        /// <c>UPDATE</c>, whoever owns them. For an edit by someone without <c>quiz:autopick</c>
        /// (<see cref="QuizAPI.Common.QuizHouse"/>). Not supported by the InMemory provider; tests mock this.
        /// </summary>
        Task UnpickQuizzesContainingAsync(int questionId, CancellationToken ct = default);
    }

    /// <summary>A quiz a question is live in.</summary>
    public sealed record QuestionUsageRow(int QuizId, string Title, QuizAPI.Models.Quiz.QuizStatus Status, Guid OwnerId, string? OwnerName);
}
