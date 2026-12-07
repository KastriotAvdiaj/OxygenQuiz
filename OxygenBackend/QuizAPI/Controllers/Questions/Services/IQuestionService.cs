using QuizAPI.DTOs.Question;
using QuizAPI.Filtering;
using QuizAPI.Models;

namespace QuizAPI.Controllers.Questions.Services
{
    public interface IQuestionService
    {
        Task<Guid?> GetQuestionOwnerAsync(int questionId);

        /// <summary>
        /// For each id, whether the quiz builder may edit it in place for <paramref name="userId"/>
        /// (QuestionEditRule). <paramref name="quizId"/>: the quiz being edited, null when creating.
        /// </summary>
        Task<List<QuestionEditabilityDTO>> GetEditabilityAsync(Guid userId, IReadOnlyCollection<int> ids, int? quizId);

        /// <summary>Throws <see cref="QuizAPI.Exceptions.ConflictException"/> unless the rule allows an in-place edit.</summary>
        Task EnsureEditableInPlaceAsync(Guid userId, int questionId, int? quizId);

        // Get methods
        Task<List<QuestionBaseDTO>> GetAllQuestionsAsync(string visibility = null);
        Task<PagedList<QuestionBaseDTO>> GetPaginatedQuestionsAsync(QuestionFilterParams filterParams);

        // Shared filtering framework (operators + search + sort + body-envelope pagination).
        // SearchQuestionsAsync returns lightweight base DTOs; the typed variants return the
        // rich per-type DTOs the type-tabbed UI needs. See docs/quiz/filtering.md.
        // Clamps, applied before the caller's filters so no query parameter can widen them:
        // restrictToUserId = that user's own; ownOrPublicFor = that user's own plus Public ones
        // (a non-admin's "all"); publicOnly = Public only (the picker's Public tab, for everyone).
        Task<PagedResponse<QuestionBaseDTO>> SearchQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false);

        Task<PagedResponse<MultipleChoiceQuestionDTO>> SearchMultipleChoiceQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false);
        Task<PagedResponse<WhatHappensNextQuestionDTO>> SearchWhatHappensNextQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false);
        Task<PagedResponse<TrueFalseQuestionDTO>> SearchTrueFalseQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false);
        Task<PagedResponse<TypeTheAnswerQuestionDTO>> SearchTypeTheAnswerQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false);
        Task<QuestionBaseDTO> GetQuestionByIdAsync(int id);
        Task<List<QuestionBaseDTO>> GetQuestionsByCategoryAsync(int categoryId);
        Task<List<QuestionBaseDTO>> GetQuestionsByDifficultyAsync(int difficultyId);
        Task<List<QuestionBaseDTO>> GetQuestionsByUserAsync(Guid userId);

        // Type-specific get methods
        Task<PagedList<MultipleChoiceQuestionDTO>> GetPaginatedMultipleChoiceQuestionsAsync(QuestionFilterParams filterParams);
        Task<PagedList<TrueFalseQuestionDTO>> GetPaginatedTrueFalseQuestionsAsync(QuestionFilterParams filterParams);
        Task<PagedList<TypeTheAnswerQuestionDTO>> GetPaginatedTypeTheAnswerQuestionsAsync(QuestionFilterParams filterParams);

        // Create methods
        Task<MultipleChoiceQuestionDTO> CreateMultipleChoiceQuestionAsync(MultipleChoiceQuestionCM questionCM, Guid userId, bool canShare = false);
        Task<WhatHappensNextQuestionDTO> CreateWhatHappensNextQuestionAsync(WhatHappensNextQuestionCM questionCM, Guid userId, bool canShare = false);
        Task<TrueFalseQuestionDTO> CreateTrueFalseQuestionAsync(TrueFalseQuestionCM questionCM, Guid userId, bool canShare = false);
        Task<TypeTheAnswerQuestionDTO> CreateTypeTheAnswerQuestionAsync(TypeTheAnswerQuestionCM questionCM, Guid userId, bool canShare = false);

        // Update methods (Fixed parameters to match implementation)
        Task<MultipleChoiceQuestionDTO> UpdateMultipleChoiceQuestionAsync(MultipleChoiceQuestionUM questionUM, Guid userId, bool canUpdateAny, bool canShare = false);
        Task<WhatHappensNextQuestionDTO> UpdateWhatHappensNextQuestionAsync(WhatHappensNextQuestionUM questionUM, Guid userId, bool canUpdateAny, bool canShare = false);
        Task<TrueFalseQuestionDTO> UpdateTrueFalseQuestionAsync(TrueFalseQuestionUM questionUM, Guid userId, bool canUpdateAny, bool canShare = false);
        Task<TypeTheAnswerQuestionDTO> UpdateTypeTheAnswerQuestionAsync(TypeTheAnswerQuestionUM questionUM, Guid userId, bool canUpdateAny, bool canShare = false);

        // Delete method (Fixed parameter from isAdmin -> canDeleteAny)
        Task<(bool Success, string? ErrorMessage, bool IsCustomMessage)> DeleteQuestionAsync(int id, Guid userId, bool canDeleteAny);

        /// <summary>The quizzes a question is in now, and the history that keeps it alive.</summary>
        Task<QuestionUsageDTO> GetUsageAsync(int id, Guid viewerId, bool isAdmin);
    }
}