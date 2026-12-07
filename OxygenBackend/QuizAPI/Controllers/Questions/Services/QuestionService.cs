using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using QuizAPI.Common;
using QuizAPI.Controllers.Questions.Services.AnswerOptions;
using QuizAPI.DTOs.Question;
using QuizAPI.Exceptions;
using QuizAPI.Filtering;
using QuizAPI.Mapping;
using QuizAPI.Models;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Media;

namespace QuizAPI.Controllers.Questions.Services
{
    /// <summary>
    /// Question business logic: mapping, validation, the shared filtering framework and image
    /// association. All database access is delegated to <see cref="IQuestionRepository"/>, so this
    /// class never touches the DbContext directly. Public surface (IQuestionService) is unchanged.
    /// </summary>
    public class QuestionService : IQuestionService
    {
        private readonly IQuestionRepository _questions;
        private readonly IAnswerOptionService _answerOptionService;
        private readonly IMediaAttachmentService _media;
        private readonly QuizAPI.Services.Permissions.IPermissionService? _permissions;

        public QuestionService(
            IQuestionRepository questions,
            IAnswerOptionService answerOptionService,
            IMediaAttachmentService media,
            QuizAPI.Services.Permissions.IPermissionService? permissions = null)
        {
            // Optional for unit tests; DI always supplies it. See AfterEditAsync.
            _permissions = permissions;
            _questions = questions;
            _answerOptionService = answerOptionService;
            _media = media;
        }

        // ── In-place editing from the quiz builder (QuestionEditRule, ADR 0031) ──────

        public async Task<List<QuestionEditabilityDTO>> GetEditabilityAsync(
            Guid userId, IReadOnlyCollection<int> ids, int? quizId)
        {
            var facts = (await _questions.GetEditFactsAsync(ids, userId, quizId))
                .ToDictionary(f => f.QuestionId);

            return ids.Distinct().Select(id =>
            {
                facts.TryGetValue(id, out var f);
                var reason = QuestionEditRule.Decide(f, userId);
                return new QuestionEditabilityDTO
                {
                    QuestionId = id,
                    CanEditInPlace = reason == QuestionEditLock.None,
                    Reason = reason == QuestionEditLock.None ? null : reason.ToString(),
                    OtherQuizCount = f?.OtherQuizCount ?? 0,
                    PickedQuizCount = f?.PickedQuizCount ?? 0,
                };
            }).ToList();
        }

        public async Task EnsureEditableInPlaceAsync(Guid userId, int questionId, int? quizId)
        {
            var facts = await _questions.GetEditFactsAsync(new[] { questionId }, userId, quizId);
            var reason = QuestionEditRule.Decide(facts.FirstOrDefault(), userId);
            if (reason != QuestionEditLock.None)
                throw new ConflictException(QuestionEditRule.RefusalMessage(reason));
        }

        // ── Classification rules ──────────────────────────────────────────────────

        // The name and the match live in QuizAPI.Common.LookupDefaults — one definition for the
        // three services that need it. See that file for why the rule is by name and not by id.
        private static bool IsUnspecified(string name) => LookupDefaults.IsUnspecified(name);

        /// <summary>
        /// Every question must carry a real category and language. "Unspecified" is an internal
        /// default the app assigns automatically — it must never be what a question is *stored* as,
        /// or the question bank fills with unfilterable, undiscoverable entries.
        ///
        /// Difficulty is deliberately exempt: it legitimately stays Unspecified until someone rates
        /// the question. See docs/quiz/quiz-question-classification.md.
        ///
        /// Matched by name, not by id — the seeded rows aren't guaranteed to land on the same ids
        /// in every environment, which is the same reason the frontend matches by label.
        /// </summary>
        private async Task ValidateClassificationAsync(
            int categoryId, int languageId, CancellationToken ct = default)
        {
            var (category, language) = await _questions.GetClassificationNamesAsync(categoryId, languageId, ct);

            if (category is null)
                throw new AppValidationException("The selected category doesn't exist.");
            if (language is null)
                throw new AppValidationException("The selected language doesn't exist.");

            if (IsUnspecified(category))
                throw new AppValidationException("Pick a category for this question — \"Unspecified\" isn't allowed.");
            if (IsUnspecified(language))
                throw new AppValidationException("Pick a language for this question — \"Unspecified\" isn't allowed.");
        }

        // ── Public questions (docs/quiz/question-bank.md) ───────────────────────────────
        // A Public question is readable by every caller, guests included (the QuestionBase query
        // filter's rule 3), so putting one there is a staff decision. Anything unrecognised —
        // a missing value, "Public", a stray number — lands Private: the safe side of a
        // privacy default is the one that shows nobody. Until 2026-11-08 two of the three
        // creates fell back to Public (then called Global) instead.

        internal const string SharedBankForbidden =
            "Only admins can make a question public.";

        private static bool TryParseVisibility(string? raw, out QuestionVisibility visibility)
        {
            // "Global" is the value's name until 2026-11-10 — older clients and import files.
            if (string.Equals(raw?.Trim(), "Global", StringComparison.OrdinalIgnoreCase))
            {
                visibility = QuestionVisibility.Public;
                return true;
            }
            return Enum.TryParse(raw?.Trim(), true, out visibility)
                && Enum.IsDefined(visibility)
                && !int.TryParse(raw, out _);
        }

        private static QuestionVisibility ResolveNewVisibility(string? requested, bool canShare)
        {
            if (!TryParseVisibility(requested, out var visibility))
                return QuestionVisibility.Private;

            if (visibility == QuestionVisibility.Public && !canShare)
                throw new ForbiddenException(SharedBankForbidden);

            return visibility;
        }

        // An edit may take a question out of the bank, or leave it where it is; only staff may
        // put one in. Leaving an already-Global question Global is not a change, so an older
        // question a user shared before this rule existed stays editable by its owner.
        private static void ApplyVisibilityChange(QuestionBase question, string? requested, bool canShare)
        {
            if (!TryParseVisibility(requested, out var visibility) || visibility == question.Visibility)
                return;

            if (visibility == QuestionVisibility.Public && !canShare)
                throw new ForbiddenException(SharedBankForbidden);

            question.Visibility = visibility;
        }

        // Cleans the alternative answers and enforces the cap. Cleaning runs first so a blank row
        // the author never filled in, or a duplicate of the correct answer, doesn't count against
        // their budget — only the answers we'd actually store do.
        private static List<string> NormalizeAcceptableAnswers(
            IEnumerable<string?>? answers, string? correctAnswer, bool isCaseSensitive)
        {
            var normalized = AcceptableAnswerRules.Normalize(answers, correctAnswer, isCaseSensitive);

            if (AcceptableAnswerRules.ExceedsCap(normalized))
                throw new AppValidationException(AcceptableAnswerRules.TooManyMessage);

            return normalized;
        }

        // ── Reads ─────────────────────────────────────────────────────────────────
        public async Task<List<QuestionBaseDTO>> GetAllQuestionsAsync(string visibility = null)
        {
            var query = _questions.Query();

            if (!string.IsNullOrEmpty(visibility)
                && Enum.TryParse(visibility, true, out QuestionVisibility visibilityEnum))
            {
                query = query.Where(q => q.Visibility == visibilityEnum);
            }

            return (await query.ToListAsync()).ToDtoList();
        }

        public async Task<PagedList<QuestionBaseDTO>> GetPaginatedQuestionsAsync(QuestionFilterParams filterParams)
        {
            var query = ApplyFilters(_questions.Query(), filterParams);
            var projected = query.Select(QuestionMappers.ProjectBase);

            return await PagedList<QuestionBaseDTO>.CreateAsync(
                projected, filterParams.PageNumber, filterParams.PageSize);
        }

        /// <summary>
        /// Reference implementation of the shared filtering framework. Applies the generic
        /// <see cref="FilterQuery"/> (filters + search + sort) against the whitelisted
        /// <see cref="QuestionFilterFields"/>, then projects + pages into the standard
        /// <see cref="PagedResponse{T}"/> body envelope.
        ///
        /// <paramref name="restrictToUserId"/> is a server-derived ownership clamp: when set
        /// (e.g. the "my questions" endpoint) it is applied as a hard Where BEFORE the
        /// client's filters, so a caller can never widen their scope via query params.
        /// </summary>
        public async Task<PagedResponse<QuestionBaseDTO>> SearchQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false)
        {
            IQueryable<QuestionBase> q = Clamp(_questions.Query(), restrictToUserId, ownOrPublicFor, publicOnly);

            q = FilterEngine.Apply(q, query, QuestionFilterFields.Fields);

            var projected = q.Select(QuestionMappers.ProjectBase);
            return await PagedResponse<QuestionBaseDTO>.CreateAsync(
                projected, query.Page, query.PageSize, ct);
        }

        // Typed variants of the search above — same framework, but they return the rich
        // per-type DTOs (answer options, correct answer, …) the type-tabbed UI renders.
        public Task<PagedResponse<MultipleChoiceQuestionDTO>> SearchMultipleChoiceQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false) =>
            SearchTypedAsync(
                _questions.QueryMultipleChoice(), QuestionMappers.ProjectMultipleChoice, query, restrictToUserId, ct, ownOrPublicFor, publicOnly);

        public Task<PagedResponse<WhatHappensNextQuestionDTO>> SearchWhatHappensNextQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false) =>
            SearchTypedAsync(
                _questions.QueryWhatHappensNext(), QuestionMappers.ProjectWhatHappensNext, query, restrictToUserId, ct, ownOrPublicFor, publicOnly);

        public Task<PagedResponse<TrueFalseQuestionDTO>> SearchTrueFalseQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false) =>
            SearchTypedAsync(
                _questions.QueryTrueFalse(), QuestionMappers.ProjectTrueFalse, query, restrictToUserId, ct, ownOrPublicFor, publicOnly);

        public Task<PagedResponse<TypeTheAnswerQuestionDTO>> SearchTypeTheAnswerQuestionsAsync(
            FilterQuery query, Guid? restrictToUserId = null, CancellationToken ct = default,
            Guid? ownOrPublicFor = null, bool publicOnly = false) =>
            SearchTypedAsync(
                _questions.QueryTypeTheAnswer(), QuestionMappers.ProjectTypeTheAnswer, query, restrictToUserId, ct, ownOrPublicFor, publicOnly);

        // Whether a question has an upheld report is moderation's business: an admin sees it on any
        // question, anyone else on their own only. So a non-admin asking for `needsFixing` gets their
        // own questions — never someone else's Public one (docs/quiz/question-bank.md, "Needs fixing").
        internal static IQueryable<T> ClampNeedsFixing<T>(
            IQueryable<T> source, FilterQuery query, Guid? ownOrPublicFor, bool publicOnly)
            where T : QuestionBase
        {
            if (!query.Filter.Any(f => f.StartsWith("needsFixing:", StringComparison.OrdinalIgnoreCase)))
                return source;
            if (publicOnly) return source.Where(_ => false);
            return ownOrPublicFor is { } viewer ? source.Where(x => x.UserId == viewer) : source;
        }

        // The server-side scope of a search (docs/quiz/question-bank.md, "Picking"). Explicit Wheres,
        // because the QuestionBase query filter is about reading, not reuse: it shows admins
        // everything and anyone a question inside a quiz they may play.
        private static IQueryable<T> Clamp<T>(
            IQueryable<T> source, Guid? ownerId, Guid? ownOrPublicFor, bool publicOnly)
            where T : QuestionBase
        {
            if (ownerId is { } uid)
                source = source.Where(x => x.UserId == uid);
            if (ownOrPublicFor is { } viewer)
                source = source.Where(x => x.UserId == viewer || x.Visibility == QuestionVisibility.Public);
            if (publicOnly)
                source = source.Where(x => x.Visibility == QuestionVisibility.Public);
            return source;
        }

        // Shared core for the typed searches: scope clamp → framework filter → project → page.
        // The repository supplies the type-specific base query (with its includes) and the caller
        // supplies the projection; everything else is identical, so the filtering/sorting/paging
        // logic lives in exactly one place.
        private async Task<PagedResponse<TDto>> SearchTypedAsync<TEntity, TDto>(
            IQueryable<TEntity> source, Expression<Func<TEntity, TDto>> projection,
            FilterQuery query, Guid? restrictToUserId, CancellationToken ct,
            Guid? ownOrPublicFor, bool publicOnly)
            where TEntity : QuestionBase
        {
            source = Clamp(source, restrictToUserId, ownOrPublicFor, publicOnly);
            source = ClampNeedsFixing(source, query, ownOrPublicFor, publicOnly);

            source = FilterEngine.Apply(source, query, QuestionFilterFields.For<TEntity>());

            var projected = source.Select(projection);
            return await PagedResponse<TDto>.CreateAsync(projected, query.Page, query.PageSize, ct);
        }

        public async Task<QuestionBaseDTO> GetQuestionByIdAsync(int id)
        {
            var question = await _questions.GetBaseByIdAsync(id);
            if (question == null)
                return null;

            return question.Type switch
            {
                QuestionType.MultipleChoice =>
                    (await _questions.GetMultipleChoiceByIdAsync(id))?.ToDto(),
                QuestionType.TrueFalse =>
                    (await _questions.GetTrueFalseByIdAsync(id))?.ToDto(),
                QuestionType.TypeTheAnswer =>
                    (await _questions.GetTypeTheAnswerByIdAsync(id))?.ToDto(),
                QuestionType.WhatHappensNext =>
                    (await _questions.GetWhatHappensNextByIdAsync(id))?.ToDto(),
                _ => question.ToDto(),
            };
        }

        public Task<Guid?> GetQuestionOwnerAsync(int questionId) =>
            _questions.GetOwnerIdAsync(questionId);

        public async Task<PagedList<MultipleChoiceQuestionDTO>> GetPaginatedMultipleChoiceQuestionsAsync(QuestionFilterParams filterParams)
        {
            var query = ApplyFilters(_questions.QueryMultipleChoice(), filterParams);
            var projected = query.Select(QuestionMappers.ProjectMultipleChoice);

            return await PagedList<MultipleChoiceQuestionDTO>.CreateAsync(
                projected, filterParams.PageNumber, filterParams.PageSize);
        }

        public async Task<PagedList<TrueFalseQuestionDTO>> GetPaginatedTrueFalseQuestionsAsync(QuestionFilterParams filterParams)
        {
            var query = ApplyFilters(_questions.QueryTrueFalse(), filterParams);
            var projected = query.Select(QuestionMappers.ProjectTrueFalse);

            return await PagedList<TrueFalseQuestionDTO>.CreateAsync(
                projected, filterParams.PageNumber, filterParams.PageSize);
        }

        public async Task<PagedList<TypeTheAnswerQuestionDTO>> GetPaginatedTypeTheAnswerQuestionsAsync(QuestionFilterParams filterParams)
        {
            var query = ApplyFilters(_questions.QueryTypeTheAnswer(), filterParams);
            var projected = query.Select(QuestionMappers.ProjectTypeTheAnswer);

            return await PagedList<TypeTheAnswerQuestionDTO>.CreateAsync(
                projected, filterParams.PageNumber, filterParams.PageSize);
        }

        // ── Creates ─────────────────────────────────────────────────────────────────
        public async Task<MultipleChoiceQuestionDTO> CreateMultipleChoiceQuestionAsync(MultipleChoiceQuestionCM questionCM, Guid userId, bool canShare = false)
        {
            await ValidateClassificationAsync(questionCM.CategoryId, questionCM.LanguageId);

            var question = questionCM.ToEntity();

            foreach (var answerOption in question.AnswerOptions)
                answerOption.Question = question;

            if (!question.AnswerOptions.Any(a => a.IsCorrect))
                throw new InvalidOperationException("At least one answer option must be marked as correct.");

            question.UserId = userId;
            question.CreatedAt = DateTime.UtcNow;
            question.Type = QuestionType.MultipleChoice;
            question.Visibility = ResolveNewVisibility(questionCM.Visibility, canShare);

            await _media.ApplyToQuestionAsync(question, questionCM.MediaAssetId, userId);

            await _questions.AddMultipleChoiceAsync(question);
            await _questions.SaveChangesAsync();

            var created = await _questions.GetMultipleChoiceByIdAsync(question.Id);
            return created?.ToDto();
        }

        public async Task<WhatHappensNextQuestionDTO> CreateWhatHappensNextQuestionAsync(WhatHappensNextQuestionCM questionCM, Guid userId, bool canShare = false)
        {
            await ValidateClassificationAsync(questionCM.CategoryId, questionCM.LanguageId);
            WhatHappensNextRules.ValidateOptions(questionCM.AnswerOptions.Select(a => (a.Text, a.IsCorrect)));

            var question = questionCM.ToEntity();
            foreach (var answerOption in question.AnswerOptions)
                answerOption.Question = question;

            question.UserId = userId;
            question.CreatedAt = DateTime.UtcNow;
            question.Visibility = ResolveNewVisibility(questionCM.Visibility, canShare);

            await _media.ApplyVideoCutAsync(question, questionCM.VideoCutId, userId);

            await _questions.AddWhatHappensNextAsync(question);
            await _questions.SaveChangesAsync();

            return (await _questions.GetWhatHappensNextByIdAsync(question.Id))!.ToDto();
        }

        public async Task<TrueFalseQuestionDTO> CreateTrueFalseQuestionAsync(TrueFalseQuestionCM questionCM, Guid userId, bool canShare = false)
        {
            await ValidateClassificationAsync(questionCM.CategoryId, questionCM.LanguageId);

            var question = questionCM.ToEntity();

            question.UserId = userId;
            question.CreatedAt = DateTime.UtcNow;
            question.Type = QuestionType.TrueFalse;
            question.Visibility = ResolveNewVisibility(questionCM.Visibility, canShare);

            await _media.ApplyToQuestionAsync(question, questionCM.MediaAssetId, userId);

            await _questions.AddTrueFalseAsync(question);
            await _questions.SaveChangesAsync();

            var created = await _questions.GetTrueFalseByIdAsync(question.Id);
            return created?.ToDto();
        }

        public async Task<TypeTheAnswerQuestionDTO> CreateTypeTheAnswerQuestionAsync(TypeTheAnswerQuestionCM questionCM, Guid userId, bool canShare = false)
        {
            await ValidateClassificationAsync(questionCM.CategoryId, questionCM.LanguageId);

            var question = questionCM.ToEntity();

            question.AcceptableAnswers = NormalizeAcceptableAnswers(
                question.AcceptableAnswers, question.CorrectAnswer, question.IsCaseSensitive);

            question.UserId = userId;
            question.CreatedAt = DateTime.UtcNow;
            question.Type = QuestionType.TypeTheAnswer;
            question.Visibility = ResolveNewVisibility(questionCM.Visibility, canShare);

            await _media.ApplyToQuestionAsync(question, questionCM.MediaAssetId, userId);

            await _questions.AddTypeTheAnswerAsync(question);
            await _questions.SaveChangesAsync();

            var created = await _questions.GetTypeTheAnswerByIdAsync(question.Id);
            return created?.ToDto();
        }

        // ── Updates ───────────────────────────────────────────────────────────────
        // canUpdateAny comes from the controller's permission check; when false the repository
        // clamps the lookup to the caller's own questions.
        public async Task<MultipleChoiceQuestionDTO> UpdateMultipleChoiceQuestionAsync(
            MultipleChoiceQuestionUM questionUM, Guid userId, bool canUpdateAny, bool canShare = false)
        {
            // Validated after the ownership lookup so a caller can't probe lookup ids through a
            // question they aren't allowed to touch.
            var existingQuestion = await _questions.GetMultipleChoiceForUpdateAsync(
                questionUM.Id, canUpdateAny ? null : userId);
            if (existingQuestion == null) return null;

            await ValidateClassificationAsync(questionUM.CategoryId, questionUM.LanguageId);

            questionUM.ApplyTo(existingQuestion);

            ApplyVisibilityChange(existingQuestion, questionUM.Visibility, canShare);

            await _answerOptionService.SyncAnswerOptionsAsync(existingQuestion, questionUM.AnswerOptions);

            await _media.ApplyToQuestionAsync(existingQuestion, questionUM.MediaAssetId, userId);

            await _questions.SaveChangesAsync();
            await AfterEditAsync(existingQuestion.Id, userId);

            var updated = await _questions.GetMultipleChoiceByIdAsync(existingQuestion.Id);
            return updated?.ToDto();
        }

        public async Task<WhatHappensNextQuestionDTO> UpdateWhatHappensNextQuestionAsync(
            WhatHappensNextQuestionUM questionUM, Guid userId, bool canUpdateAny, bool canShare = false)
        {
            var existingQuestion = await _questions.GetWhatHappensNextForUpdateAsync(
                questionUM.Id, canUpdateAny ? null : userId);
            if (existingQuestion == null) return null;

            await ValidateClassificationAsync(questionUM.CategoryId, questionUM.LanguageId);
            WhatHappensNextRules.ValidateOptions(questionUM.AnswerOptions.Select(a => (a.Text, a.IsCorrect)));

            questionUM.ApplyTo(existingQuestion);
            ApplyVisibilityChange(existingQuestion, questionUM.Visibility, canShare);
            await _answerOptionService.SyncAnswerOptionsAsync(existingQuestion, questionUM.AnswerOptions);
            await _media.ApplyVideoCutAsync(existingQuestion, questionUM.VideoCutId, userId);

            await _questions.SaveChangesAsync();
            await AfterEditAsync(existingQuestion.Id, userId);

            return (await _questions.GetWhatHappensNextByIdAsync(existingQuestion.Id))?.ToDto();
        }

        public async Task<TrueFalseQuestionDTO> UpdateTrueFalseQuestionAsync(
            TrueFalseQuestionUM questionUM, Guid userId, bool canUpdateAny, bool canShare = false)
        {
            var existingQuestion = await _questions.GetTrueFalseForUpdateAsync(
                questionUM.Id, canUpdateAny ? null : userId);
            if (existingQuestion == null) return null;

            await ValidateClassificationAsync(questionUM.CategoryId, questionUM.LanguageId);

            questionUM.ApplyTo(existingQuestion);

            ApplyVisibilityChange(existingQuestion, questionUM.Visibility, canShare);

            await _media.ApplyToQuestionAsync(existingQuestion, questionUM.MediaAssetId, userId);

            await _questions.SaveChangesAsync();
            await AfterEditAsync(existingQuestion.Id, userId);

            var updated = await _questions.GetTrueFalseByIdAsync(existingQuestion.Id);
            return updated?.ToDto();
        }

        public async Task<TypeTheAnswerQuestionDTO> UpdateTypeTheAnswerQuestionAsync(
            TypeTheAnswerQuestionUM questionUM, Guid userId, bool canUpdateAny, bool canShare = false)
        {
            var existingQuestion = await _questions.GetTypeTheAnswerForUpdateAsync(
                questionUM.Id, canUpdateAny ? null : userId);
            if (existingQuestion == null) return null;

            await ValidateClassificationAsync(questionUM.CategoryId, questionUM.LanguageId);

            questionUM.ApplyTo(existingQuestion);

            existingQuestion.AcceptableAnswers = NormalizeAcceptableAnswers(
                existingQuestion.AcceptableAnswers,
                existingQuestion.CorrectAnswer,
                existingQuestion.IsCaseSensitive);

            ApplyVisibilityChange(existingQuestion, questionUM.Visibility, canShare);

            await _media.ApplyToQuestionAsync(existingQuestion, questionUM.MediaAssetId, userId);

            await _questions.SaveChangesAsync();
            await AfterEditAsync(existingQuestion.Id, userId);

            var updated = await _questions.GetTypeTheAnswerByIdAsync(existingQuestion.Id);
            return updated?.ToDto();
        }

        /// <summary>
        /// A question is shared, so an edit changes every quiz it is live in: they all get a new
        /// <c>UpdatedAt</c>, and — when the editor can't auto-pick — leave the picked catalogue, as
        /// a quiz edit would (QuizHouse.UnpickForEdit; docs/media/moderation.md §5).
        /// </summary>
        private async Task AfterEditAsync(int questionId, Guid editorId)
        {
            await _questions.TouchQuizzesContainingAsync(questionId);
            if (!await QuizHouse.CanAutoPickAsync(_permissions, editorId, isStaff: false))
                await _questions.UnpickQuizzesContainingAsync(questionId);
        }

        // ── Delete ────────────────────────────────────────────────────────────────
        public async Task<(bool Success, string? ErrorMessage, bool IsCustomMessage)> DeleteQuestionAsync(int id, Guid userId, bool canDeleteAny)
        {
            var question = await _questions.GetTrackedByIdAsync(id);

            if (question == null)
                return (false, "Question not found.", true);

            if (!canDeleteAny && question.UserId != userId)
                return (false, "You're not authorized to delete this question.", true);

            // In a quiz now: it has to come out of the quiz first. Which quizzes: GET {id}/usage.
            var live = (await _questions.GetLiveUsageAsync(id)).Count;
            if (live > 0)
                return (false, live == 1
                    ? "This question is in a quiz. Remove it from the quiz first."
                    : $"This question is in {live} quizzes. Remove it from them first.", true);

            try
            {
                // Only in history — a deleted quiz, an older version, the answers played on it: deleted
                // from the bank but kept, or those results would go with it (QuestionBase.DeletedAt).
                // Otherwise removed. Its media isn't deleted here either way: another question may
                // point at the same file; MediaSweeper deletes it once nothing does.
                if (await _questions.HasHistoryAsync(id))
                    question.DeletedAt = DateTime.UtcNow;
                else
                    _questions.Remove(question);
                await _questions.SaveChangesAsync();

                return (true, null, false);
            }
            catch (Exception)
            {
                return (false, "An error occurred while deleting the question.", false);
            }
        }

        public async Task<QuestionUsageDTO> GetUsageAsync(int id, Guid viewerId, bool isAdmin)
        {
            var live = await _questions.GetLiveUsageAsync(id);
            var (deletedQuizzes, olderVersions) = await _questions.GetHistoryUsageAsync(id);
            // Someone else's Draft or Unlisted quiz is theirs: counted, never named (admins excepted).
            bool Named(QuestionUsageRow r) => isAdmin || r.OwnerId == viewerId || r.Status == QuizAPI.Models.Quiz.QuizStatus.Public;
            return new QuestionUsageDTO
            {
                Quizzes = live.Where(Named).OrderBy(r => r.Title).Select(r => new QuestionUsageQuizDTO
                {
                    Id = r.QuizId,
                    Title = r.Title,
                    Status = r.Status.ToString(),
                    IsYours = r.OwnerId == viewerId,
                    Author = r.OwnerId == viewerId ? null : r.OwnerName,
                }).ToList(),
                OtherQuizzes = live.Count(r => !Named(r)),
                DeletedQuizzes = deletedQuizzes,
                OlderVersions = olderVersions,
                CanDelete = live.Count == 0,
                KeptForHistory = live.Count == 0 && (deletedQuizzes > 0 || olderVersions > 0 || await _questions.HasHistoryAsync(id)),
            };
        }

        public async Task<List<QuestionBaseDTO>> GetQuestionsByCategoryAsync(int categoryId)
        {
            var questions = await _questions.Query().Where(q => q.CategoryId == categoryId).ToListAsync();
            return questions.ToDtoList();
        }

        public async Task<List<QuestionBaseDTO>> GetQuestionsByDifficultyAsync(int difficultyId)
        {
            var questions = await _questions.Query().Where(q => q.DifficultyId == difficultyId).ToListAsync();
            return questions.ToDtoList();
        }

        public async Task<List<QuestionBaseDTO>> GetQuestionsByUserAsync(Guid userId)
        {
            var questions = await _questions.Query().Where(q => q.UserId == userId).ToListAsync();
            return questions.ToDtoList();
        }

        // Legacy QuestionFilterParams filtering (predates the shared FilterEngine). Pure query
        // composition over IQueryable, so it stays in the service rather than the repository.
        private static IQueryable<T> ApplyFilters<T>(IQueryable<T> query, QuestionFilterParams filterParams) where T : QuestionBase
        {
            if (!string.IsNullOrEmpty(filterParams.SearchTerm))
            {
                var searchTerm = filterParams.SearchTerm.ToLower();
                query = query.Where(q => q.Text.ToLower().Contains(searchTerm));
            }

            if (filterParams.CategoryId.HasValue)
                query = query.Where(q => q.CategoryId == filterParams.CategoryId.Value);

            if (filterParams.DifficultyId.HasValue)
                query = query.Where(q => q.DifficultyId == filterParams.DifficultyId.Value);

            if (filterParams.LanguageId.HasValue)
                query = query.Where(q => q.LanguageId == filterParams.LanguageId.Value);

            if (!string.IsNullOrEmpty(filterParams.Visibility)
                && Enum.TryParse(filterParams.Visibility, true, out QuestionVisibility visibilityEnum))
            {
                query = query.Where(q => q.Visibility == visibilityEnum);
            }

            if (filterParams.Type.HasValue)
                query = query.Where(q => q.Type == filterParams.Type.Value);

            if (filterParams.UserId.HasValue)
                query = query.Where(q => q.UserId == filterParams.UserId.Value);

            return query;
        }
    }
}
