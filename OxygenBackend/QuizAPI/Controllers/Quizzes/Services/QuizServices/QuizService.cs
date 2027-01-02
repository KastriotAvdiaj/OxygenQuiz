using Microsoft.EntityFrameworkCore;
using QuizAPI.Common;
using QuizAPI.DTOs.Quiz;
using QuizAPI.Exceptions;
using QuizAPI.Filtering;
using QuizAPI.Mapping;
using QuizAPI.ManyToManyTables;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Controllers.Quizzes.Services.QuizServices
{
    /// <summary>
    /// Quiz business logic: filtering, validation, transactional create/update/delete, mapping and
    /// image association. All database access is delegated to <see cref="IQuizRepository"/>; the
    /// service keeps the transaction orchestration and logging. Public surface (IQuizService) is
    /// unchanged.
    /// </summary>
    public class QuizService : IQuizService
    {
        private readonly IQuizRepository _quizzes;
        private readonly IQuestionRepository _questions;
        private readonly ILogger<QuizService> _logger;
        private readonly QuizAPI.Services.Media.IMediaAttachmentService _media;
        private readonly QuizAPI.Services.CurrentUserService.ICurrentUserService _current;
        private readonly QuizAPI.Services.Permissions.IPermissionService? _permissions;

        public QuizService(
            IQuizRepository quizzes,
            IQuestionRepository questions,
            ILogger<QuizService> logger,
            QuizAPI.Services.Media.IMediaAttachmentService media,
            QuizAPI.Services.CurrentUserService.ICurrentUserService currentUser,
            QuizAPI.Services.Permissions.IPermissionService? permissions = null)
        {
            // Optional so unit tests that don't care about picking needn't build one; DI always
            // supplies it. Without it only staff auto-pick (QuizHouse.CanAutoPickAsync).
            _permissions = permissions;
            // Who is asking decides which quiz *formats* exist for them (QuizFormatAccess):
            // a format still in preview is admin-only, in every read below.
            _current = currentUser ?? throw new ArgumentNullException(nameof(currentUser));
            _quizzes = quizzes ?? throw new ArgumentNullException(nameof(quizzes));
            _questions = questions ?? throw new ArgumentNullException(nameof(questions));
            _logger = logger ?? throw new ArgumentNullException(nameof(logger));
            _media = media ?? throw new ArgumentNullException(nameof(media));
        }

        /// <summary>
        /// A quiz staff create is a house quiz, and picked; so is one by a <c>quiz:autopick</c>
        /// holder, without being house (docs/media/moderation.md, "Picked and community quizzes").
        /// Read from the creating request; stamped once, so a later role change rewrites nothing.
        /// </summary>
        private async Task StampHouseAsync(Quiz quiz) =>
            QuizHouse.Stamp(quiz, _current.IsAdmin, DateTime.UtcNow, await CanAutoPickAsync());

        private Task<bool> CanAutoPickAsync() =>
            QuizHouse.CanAutoPickAsync(_permissions, _current.UserId, _current.IsAdmin);

        // The name and the match live in QuizAPI.Common.LookupDefaults — one definition for the
        // three services that need it, rather than this copy and QuestionService's being "kept in
        // sync" by hand.
        private static bool IsUnspecifiedLookup(string name) => LookupDefaults.IsUnspecified(name);

        /// <summary>
        /// The publication gate: a quiz may not be <c>Public</c> while any of its category,
        /// language or difficulty is the seeded "Unspecified" row.
        ///
        /// <para><b>Why a gate and not a ban.</b> Unspecified is a drafting state. Forbidding it
        /// outright would block the legitimate case — parking a half-built quiz, or importing one
        /// you intend to classify later — while allowing it everywhere lets an unclassifiable quiz
        /// into the catalogue. Tying it to <c>Public</c> puts the rule exactly where the harm is.
        /// Draft and Unlisted stay open, so nothing the user is still working on is blocked.</para>
        ///
        /// <para><b>Why difficulty counts here</b>, when a *question* may stay Unspecified forever.
        /// A question's difficulty is metadata for finding it in the bank and nothing reads it at
        /// play time. A quiz's difficulty is a discovery facet: the catalogue's default "variety"
        /// sort interleaves by category and the filter panel facets on all three
        /// (docs/quiz/quiz-discovery.md, docs/quiz/filtering.md). A public quiz filed under
        /// Unspecified either can't be found by any real facet, or surfaces an internal placeholder
        /// as something end users can browse. Both are bad; neither applies to a draft.</para>
        ///
        /// <para>Enforced on every path that can set a status: create, AI import, update, and the
        /// status-only PATCH. The client greys the option out first — this is the gate.</para>
        /// </summary>
        public async Task EnsurePublishableAsync(
            int categoryId, int languageId, int difficultyId, QuizStatus status,
            CancellationToken ct = default)
        {
            if (status != QuizStatus.Public) return;

            var (category, language, difficulty) = await _quizzes.GetClassificationNamesAsync(
                categoryId, languageId, difficultyId, ct);

            var missing = new List<string>();
            if (category is not null && IsUnspecifiedLookup(category)) missing.Add("category");
            if (language is not null && IsUnspecifiedLookup(language)) missing.Add("language");
            if (difficulty is not null && IsUnspecifiedLookup(difficulty)) missing.Add("difficulty");

            if (missing.Count == 0) return;

            var fields = missing.Count switch
            {
                1 => missing[0],
                2 => $"{missing[0]} and {missing[1]}",
                _ => $"{missing[0]}, {missing[1]} and {missing[2]}",
            };

            throw new AppValidationException(
                $"Set a real {fields} before making this quiz public — \"Unspecified\" is an "
                + "internal placeholder, so nobody would find the quiz in the catalogue. "
                + "Save it as Draft or Unlisted instead.");
        }

        // ── Reads ─────────────────────────────────────────────────────────────────
        public async Task<PagedList<QuizSummaryDTO>> GetAllQuizzesAsync(QuizFilterParams filterParams)
        {
            try
            {
                var quizQuery = ApplyQuizFilters(_quizzes.Query().VisibleTo(_current.CanSeePreviewFormats), filterParams);
                return await ToSummaryPageAsync(quizQuery, filterParams);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving all quizzes");
                throw;
            }
        }

        /// <summary>
        /// Shared filtering framework for quizzes (filters + search + sort + body-envelope
        /// pagination). See docs/quiz/filtering.md. Quizzes are mapped to summary DTOs after
        /// materialising, so this uses the "map" overload of
        /// <see cref="PagedResponse{T}.CreateAsync"/>.
        ///
        /// The flags are server-enforced scope clamps applied BEFORE the client's filters:
        ///   - <paramref name="restrictToUserId"/>: only this user's quizzes ("my quizzes").
        ///   - <paramref name="publicOnly"/>: only active + published quizzes (public catalogue).
        ///   - <paramref name="includeDeleted"/>: admin-only; also returns soft-deleted quizzes.
        /// </summary>
        public async Task<PagedResponse<QuizSummaryDTO>> SearchQuizzesAsync(
            FilterQuery query,
            Guid? restrictToUserId = null,
            bool publicOnly = false,
            bool includeDeleted = false,
            CancellationToken ct = default,
            string? scope = null)
        {
            IQueryable<Quiz> q = _quizzes.Query(includeDeleted).VisibleTo(_current.CanSeePreviewFormats);

            if (restrictToUserId is { } uid)
                q = q.Where(x => x.UserId == uid);

            if (publicOnly)
                q = q.Where(x => x.Status == QuizStatus.Public && x.ModerationHeldAt == null)
                    .InCatalogueScope(scope);

            q = FilterEngine.Apply(q, query, QuizFilterFields.Fields);

            // "variety" is a pseudo sort field (not in the whitelist, so FilterEngine ignored
            // it and applied the default sort — which this overrides). It interleaves
            // categories so the catalogue's first page shows the app's breadth; see
            // docs/quiz/quiz-discovery.md.
            if (QuizVarietyOrdering.IsRequested(query.Sort))
                q = QuizVarietyOrdering.Apply(q);

            var page = await PagedResponse<QuizSummaryDTO>.CreateAsync(
                q, query.Page, query.PageSize,
                rows => rows.ToSummaryDtoList(),
                ct);

            if (publicOnly && _current.UserId is { } callerId && page.Items.Count > 0)
            {
                var finished = await _quizzes.GetFinishedQuizIdsAsync(callerId, page.Items.Select(x => x.Id).ToList(), ct);
                foreach (var item in page.Items) item.Played = finished.Contains(item.Id);
            }

            return page;
        }

        public async Task<PagedList<QuizSummaryDTO>> GetPublicQuizzesAsync(QuizFilterParams filterParams)
        {
            try
            {
                var quizQuery = _quizzes.Query().VisibleTo(_current.CanSeePreviewFormats)
                    .Where(q => q.Status == QuizStatus.Public && q.ModerationHeldAt == null)
                    .InCatalogueScope(filterParams.Scope);
                quizQuery = ApplyQuizFilters(quizQuery, filterParams);
                return await ToSummaryPageAsync(quizQuery, filterParams);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving public quizzes");
                throw;
            }
        }

        public async Task<PagedList<QuizSummaryDTO>> GetQuizzesByUserAsync(Guid userId, QuizFilterParams filterParams)
        {
            try
            {
                var quizQuery = _quizzes.Query().VisibleTo(_current.CanSeePreviewFormats).Where(q => q.UserId == userId);
                quizQuery = ApplyQuizFilters(quizQuery, filterParams);
                return await ToSummaryPageAsync(quizQuery, filterParams);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving quizzes for user {UserId}", userId);
                throw;
            }
        }

        public async Task<QuizDTO?> GetQuizByIdAsync(int id, Guid? currentUserId = null)
        {
            try
            {
                var quiz = await _quizzes.GetByIdAsync(id);
                if (quiz == null || !QuizFormatAccess.IsAvailableTo(quiz.Format, _current.CanSeePreviewFormats))
                    return null;
                // Held: only the owner (to see the banner) and admins (to review it) can open it.
                if (quiz.ModerationHeldAt != null && !_current.IsAdmin && currentUserId != quiz.UserId)
                    return null;

                var dto = quiz.ToDto();

                // The share-link token is the owner's secret — only ever surface it on the owner's
                // own read so it can't leak to other callers.
                if (currentUserId is { } uid && quiz.UserId == uid)
                    dto.ShareToken = quiz.ShareToken;

                return dto;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving quiz {QuizId}", id);
                throw;
            }
        }

        public async Task<QuizDTO?> GetQuizByShareTokenAsync(string shareToken)
        {
            if (string.IsNullOrWhiteSpace(shareToken))
                return null;

            try
            {
                // Bypasses the global query filter on purpose: an Unlisted quiz is invisible to
                // discovery, and the token IS the access grant. A Draft quiz is never reachable by
                // link even if a token somehow exists.
                var quiz = await _quizzes.GetByShareTokenAsync(shareToken);
                if (quiz == null || quiz.Status == QuizStatus.Draft || quiz.ModerationHeldAt != null
                    || !QuizFormatAccess.IsAvailableTo(quiz.Format, _current.CanSeePreviewFormats))
                    return null;

                return quiz.ToDto();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving quiz by share token");
                throw;
            }
        }

        // ── The quiz listing (docs/quiz/quiz-listing.md) ───────────────────────────
        // Eligibility is the catalogue's rule for a guest — canSeePreview: false — never the
        // caller's: the page is one cached document for everyone, so an admin or a Teacher must get
        // the same answer as anyone else. Soft delete is the query filter's job.
        private IQueryable<Quiz> Listable() =>
            _quizzes.Query().VisibleTo(canSeePreview: false)
                .Where(q => q.Status == QuizStatus.Public && q.ModerationHeldAt == null);

        // Every Public quiz has a listing page — a community one is served `noindex` by the Worker
        // (it reads IsPicked) — but only picked quizzes are in the sitemap: search engines judge a
        // site by what it submits. docs/media/moderation.md, "Picked and community quizzes".
        public async Task<QuizListingDTO?> GetQuizListingAsync(int id) =>
            await Listable().Where(q => q.Id == id).Select(QuizMappers.ProjectListing).FirstOrDefaultAsync();

        public async Task<List<QuizListingEntryDTO>> GetQuizListingsAsync() =>
            await Listable().Where(q => q.IsPicked).OrderBy(q => q.Id).Select(QuizMappers.ProjectListingEntry).ToListAsync();

        public async Task<List<QuizQuestionDTO>?> GetQuizQuestionsAsync(int id)
        {
            try
            {
                var format = await GetFormatAsync(id);
                if (format is null || !QuizFormatAccess.IsAvailableTo(format.Value, _current.CanSeePreviewFormats))
                    return null;

                var quizQuestions = await _quizzes.GetQuizQuestionsAsync(id);
                return quizQuestions.ToDtoList();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving questions for quiz {QuizId}", id);
                throw;
            }
        }

        // ── Writes ────────────────────────────────────────────────────────────────
        internal const string NotAttachableMessage =
            "You can add your own questions or public ones — not someone else's private question.";

        // Picking (docs/quiz/question-bank.md): a quiz may take the caller's own questions and
        // Public ones, whoever the caller is. Checked after existence, so a stranger's id reads
        // the same as any other refusal of it.
        private async Task EnsureAttachableAsync(IReadOnlyCollection<int> questionIds, Guid userId)
        {
            if (!await _quizzes.AllQuestionsAttachableAsync(questionIds, userId))
                throw new ForbiddenException(NotAttachableMessage);
        }

        /// <summary>
        /// A quiz leaves Draft only once every what-happens-next video in it is attached — a player
        /// must never reach a question with nothing to play (docs/quiz/what-happens-next-questions.md,
        /// "Processing doesn't block"). A Draft saves regardless: the author can save while a video
        /// is still being cut and publish when it's ready.
        /// </summary>
        private async Task EnsureVideosReadyAsync(QuizStatus status, IReadOnlyCollection<int>? questionIds, int? quizId)
        {
            if (status == QuizStatus.Draft) return;
            var notReady = questionIds is not null
                ? await _quizzes.AnyVideoNotReadyAsync(questionIds)
                : await _quizzes.AnyVideoNotReadyInQuizAsync(quizId!.Value);
            if (notReady) throw new AppValidationException(WhatHappensNextRules.NotReadyMessage);
        }

        public async Task<QuizDTO> CreateQuizAsync(Guid userId, QuizCM quizCM)
        {
            using var transaction = await _quizzes.BeginTransactionAsync();

            try
            {
                var referencesExist = await _quizzes.ReferencedEntitiesExistAsync(
                    quizCM.CategoryId, quizCM.LanguageId, quizCM.DifficultyId, userId);
                if (!referencesExist)
                    throw new InvalidOperationException("Category, Language, Difficulty, or User does not exist.");

                await EnsurePublishableAsync(
                    quizCM.CategoryId, quizCM.LanguageId, quizCM.DifficultyId,
                    QuizMappers.ParseStatus(quizCM.Status));

                var questionIds = quizCM.Questions.Select(q => q.QuestionId).ToList();
                if (!await _quizzes.AllQuestionsExistAsync(questionIds))
                    throw new InvalidOperationException("One or more questions do not exist.");
                await EnsureAttachableAsync(questionIds, userId);
                await EnsureVideosReadyAsync(QuizMappers.ParseStatus(quizCM.Status), questionIds, null);

                var quiz = quizCM.ToEntity();
                quiz.UserId = userId;
                quiz.CreatedAt = DateTime.UtcNow;
                quiz.Version = 1;
                quiz.TimeLimitInSeconds = quizCM.Questions.Sum(q => q.TimeLimitInSeconds);
                await StampHouseAsync(quiz);
                await _media.ApplyToQuizCoverAsync(quiz, quizCM.CoverAssetId, userId);

                await _quizzes.AddAsync(quiz);

                var order = 1;
                var quizQuestions = quizCM.Questions.Select(questionCM =>
                {
                    var quizQuestion = questionCM.ToEntity();
                    quizQuestion.Quiz = quiz;
                    quizQuestion.OrderInQuiz = order++;
                    return quizQuestion;
                });

                await _quizzes.AddQuizQuestionsAsync(quizQuestions);
                await _quizzes.SaveChangesAsync();
                await transaction.CommitAsync();

                return quiz.ToDto();
            }
            catch (Exception)
            {
                // Roll back the entire transaction, then bubble up to higher-level handling.
                await transaction.RollbackAsync();
                throw;
            }
        }

        public async Task<QuizDTO> CreateAiQuizAsync(Guid userId, AiQuizImportCM importCM)
        {
            using var transaction = await _quizzes.BeginTransactionAsync();

            try
            {
                // Quiz-level references must exist (and no entity is ever created here).
                var referencesExist = await _quizzes.ReferencedEntitiesExistAsync(
                    importCM.CategoryId, importCM.LanguageId, importCM.DifficultyId, userId);
                if (!referencesExist)
                    throw new InvalidOperationException("Category, Language, Difficulty, or User does not exist.");

                // Any existing questions being linked (picked from the bank during review) must exist.
                var existingIds = importCM.Questions
                    .Where(q => q.ExistingQuestionId is not null)
                    .Select(q => q.ExistingQuestionId!.Value)
                    .ToList();
                if (existingIds.Count > 0 && !await _quizzes.AllQuestionsExistAsync(existingIds))
                    throw new InvalidOperationException("One or more selected questions do not exist.");
                await EnsureAttachableAsync(existingIds, userId);

                // The generated questions inherit the quiz's category + language, and a question may
                // never be stored as the seeded "Unspecified" row — so refuse here rather than
                // minting a whole quiz's worth of unclassifiable questions.
                // Matched by name, like QuestionService.ValidateClassificationAsync and the
                // frontend's isUnspecifiedLookup; seeded ids aren't stable across environments.
                var (categoryName, languageName, _) = await _quizzes.GetClassificationNamesAsync(
                    importCM.CategoryId, importCM.LanguageId, importCM.DifficultyId);
                if (categoryName is not null && IsUnspecifiedLookup(categoryName))
                    throw new InvalidOperationException(
                        "Pick a category for this quiz — its questions inherit it, and \"Unspecified\" isn't allowed on a question.");
                if (languageName is not null && IsUnspecifiedLookup(languageName))
                    throw new InvalidOperationException(
                        "Pick a language for this quiz — its questions inherit it, and \"Unspecified\" isn't allowed on a question.");

                // Separate rule from the two above: those protect the *questions* this import
                // creates, this one protects the catalogue. A quiz can clear both guards above and
                // still be unpublishable on difficulty alone.
                await EnsurePublishableAsync(
                    importCM.CategoryId, importCM.LanguageId, importCM.DifficultyId,
                    QuizMappers.ParseStatus(importCM.Status));

                // New questions inherit the quiz's category + language; only difficulty may vary.
                // Validate every distinct new-question difficulty against existing rows so a bad id
                // fails with a clear message rather than an opaque FK error mid-transaction.
                var difficultyIds = importCM.Questions
                    .Where(q => q.ExistingQuestionId is null)
                    .Select(q => q.DifficultyId)
                    .Distinct();
                foreach (var difficultyId in difficultyIds)
                {
                    var ok = await _quizzes.ReferencedEntitiesExistAsync(
                        importCM.CategoryId, importCM.LanguageId, difficultyId);
                    if (!ok)
                        throw new InvalidOperationException($"Question difficulty {difficultyId} does not exist.");
                }

                var quiz = new Models.Quiz.Quiz
                {
                    Title = importCM.Title,
                    Description = importCM.Description,
                    CategoryId = importCM.CategoryId,
                    LanguageId = importCM.LanguageId,
                    DifficultyId = importCM.DifficultyId,
                    ShowFeedbackImmediately = importCM.ShowFeedbackImmediately,
                    ShuffleQuestions = importCM.ShuffleQuestions,
                    Status = QuizMappers.ParseStatus(importCM.Status),
                    UserId = userId,
                    CreatedAt = DateTime.UtcNow,
                    Version = 1,
                    // The overall quiz limit is the sum of the per-question limits, matching CreateQuizAsync.
                    TimeLimitInSeconds = importCM.Questions.Sum(q => q.TimeLimitInSeconds),
                };

                await StampHouseAsync(quiz);
                await _media.ApplyToQuizCoverAsync(quiz, importCM.CoverAssetId, userId);
                await _quizzes.AddAsync(quiz);

                var order = 1;
                var quizQuestions = new List<QuizQuestion>();
                foreach (var q in importCM.Questions)
                {
                    var quizQuestion = new QuizQuestion
                    {
                        Quiz = quiz,
                        OrderInQuiz = order++,
                        TimeLimitInSeconds = q.TimeLimitInSeconds,
                        PointSystem = Enum.TryParse<PointSystem>(q.PointSystem, true, out var ps)
                            ? ps : PointSystem.Standard,
                        CreatedInVersion = 1,
                    };

                    if (q.ExistingQuestionId is int existingId)
                    {
                        // Link an existing question by id — nothing is created for it.
                        quizQuestion.QuestionId = existingId;
                    }
                    else
                    {
                        // Build the question entity (Private, inheriting the quiz's category/language),
                        // add it via its typed set so EF stamps the correct TPH type, then link it to
                        // the quiz through the navigation property — EF assigns the FK on save.
                        var question = BuildAiQuestionEntity(q, importCM, userId);
                        await _media.ApplyToQuestionAsync(question, q.MediaAssetId, userId);
                        await AddAiQuestionAsync(question);
                        quizQuestion.Question = question;
                    }

                    quizQuestions.Add(quizQuestion);
                }

                await _quizzes.AddQuizQuestionsAsync(quizQuestions);
                await _quizzes.SaveChangesAsync();
                await transaction.CommitAsync();

                return quiz.ToDto();
            }
            catch (Exception)
            {
                await transaction.RollbackAsync();
                throw;
            }
        }

        /// <summary>
        /// Maps one inline AI-import question to a question entity. Category and Language are taken
        /// from the quiz (never the question payload); visibility is always Private.
        /// </summary>
        private static QuestionBase BuildAiQuestionEntity(
            AiImportQuestionCM q, AiQuizImportCM quiz, Guid userId)
        {
            if (string.IsNullOrWhiteSpace(q.Type))
                throw new InvalidOperationException("A new question must have a type.");
            if (string.IsNullOrWhiteSpace(q.Text))
                throw new InvalidOperationException("A new question must have text.");

            QuestionBase question = q.Type switch
            {
                nameof(QuestionType.MultipleChoice) => new MultipleChoiceQuestion
                {
                    AllowMultipleSelections = q.AllowMultipleSelections,
                    AnswerOptions = (q.AnswerOptions ?? new List<DTOs.Question.AnswerOptionCM>())
                        .Select(a => new QuizAPI.Models.AnswerOption { Text = a.Text, IsCorrect = a.IsCorrect })
                        .ToList(),
                },
                nameof(QuestionType.TrueFalse) => new TrueFalseQuestion
                {
                    CorrectAnswer = q.CorrectAnswerBoolean ?? false,
                },
                nameof(QuestionType.TypeTheAnswer) => new TypeTheAnswerQuestion
                {
                    CorrectAnswer = q.CorrectAnswerText ?? string.Empty,
                    IsCaseSensitive = q.IsCaseSensitive,
                    AllowPartialMatch = q.AllowPartialMatch,
                    // Truncated rather than rejected: the model, not the author, wrote this list.
                    AcceptableAnswers = AcceptableAnswerRules.NormalizeAndTruncate(
                        q.AcceptableAnswers, q.CorrectAnswerText, q.IsCaseSensitive),
                },
                _ => throw new InvalidOperationException($"Unknown question type '{q.Type}'."),
            };

            question.Text = q.Text!;
            question.Explanation = QuestionExplanation.NormalizeAndTruncate(q.Explanation);
            question.DifficultyId = q.DifficultyId;
            question.CategoryId = quiz.CategoryId;   // inherited
            question.LanguageId = quiz.LanguageId;   // inherited
            question.Visibility = QuestionVisibility.Private;
            question.UserId = userId;
            question.CreatedAt = DateTime.UtcNow;
            question.Type = Enum.Parse<QuestionType>(q.Type!, true);

            if (question is MultipleChoiceQuestion mc && !mc.AnswerOptions.Any(a => a.IsCorrect))
                throw new InvalidOperationException("At least one answer option must be marked as correct.");

            return question;
        }

        private async Task AddAiQuestionAsync(QuestionBase question)
        {
            switch (question)
            {
                case MultipleChoiceQuestion mc:
                    await _questions.AddMultipleChoiceAsync(mc);
                    break;
                case TrueFalseQuestion tf:
                    await _questions.AddTrueFalseAsync(tf);
                    break;
                case TypeTheAnswerQuestion tta:
                    await _questions.AddTypeTheAnswerAsync(tta);
                    break;
            }
        }

        public async Task<QuizDTO?> UpdateQuizAsync(Guid userId, QuizUM quizUM, bool canUpdateAny = false)
        {
            using var transaction = await _quizzes.BeginTransactionAsync();

            try
            {
                var quiz = await _quizzes.GetWithQuestionsForUpdateAsync(quizUM.Id);
                if (quiz == null)
                    return null;

                // Owners edit their own quizzes; a caller with quiz:update:any (SuperAdmin always,
                // Admin as seeded) can edit any quiz. The caller's identity is still what gets audited.
                if (!canUpdateAny && quiz.UserId != userId)
                {
                    _logger.LogWarning("User {UserId} attempted to update quiz {QuizId} owned by {OwnerId}",
                        userId, quizUM.Id, quiz.UserId);
                    return null;
                }

                // This update is Classic-shaped: it recomputes TimeLimitInSeconds as the sum of the
                // incoming questions, which for a board (no questions) would silently zero its time.
                // Other formats have their own update endpoint (QuizFormatGuard). After the ownership
                // check, so a stranger learns nothing about the quiz from the refusal.
                QuizFormatGuard.EnsureClassic(quiz.Format);

                // Optimistic concurrency: reject a stale edit.
                if (quiz.Version != quizUM.Version)
                    throw new DbUpdateConcurrencyException("Quiz has been modified by another user");

                var referencesExist = await _quizzes.ReferencedEntitiesExistAsync(
                    quizUM.CategoryId, quizUM.LanguageId, quizUM.DifficultyId);
                if (!referencesExist)
                    throw new InvalidOperationException("One or more required entities do not exist");

                await EnsurePublishableAsync(
                    quizUM.CategoryId, quizUM.LanguageId, quizUM.DifficultyId,
                    QuizMappers.ParseStatus(quizUM.Status));

                var questionIds = quizUM.Questions.Select(q => q.QuestionId).ToList();
                if (!await _quizzes.AllQuestionsExistAsync(questionIds))
                    throw new InvalidOperationException("One or more questions do not exist");
                await EnsureVideosReadyAsync(QuizMappers.ParseStatus(quizUM.Status), questionIds, null);
                // Only questions this save adds are checked: a quiz an admin edits keeps its
                // owner's private questions, which the admin could never have added themselves.
                var liveIds = quiz.QuizQuestions.Where(qq => qq.IsLive).Select(qq => qq.QuestionId).ToHashSet();
                await EnsureAttachableAsync(questionIds.Where(id => !liveIds.Contains(id)).ToList(), userId);

                var newStatus = QuizMappers.ParseStatus(quizUM.Status);
                var newVersion = quiz.Version + 1;

                // Copy-on-write question diff (docs/quiz/quiz-editing.md): join rows are never updated
                // in place or hard-deleted, so in-flight sessions and historical UserAnswers keep
                // valid references. Removed/changed rows are retired via RemovedInVersion; changed
                // and added questions get fresh rows stamped with the new version.
                var diff = QuizQuestionVersioning.Diff(
                    quiz.QuizQuestions, quizUM.Questions.ToList(), quiz.Id, newVersion);

                // A save that changes nothing is not a new version. Removing questions and putting
                // them back with Undo, then saving, used to bump the version on every save — the
                // number then overstated how often the quiz had changed. Blank and null
                // descriptions are the same thing (the form sends "", the column may hold null).
                var contentChanged =
                    quiz.Title != quizUM.Title
                    || (quiz.Description ?? "") != (quizUM.Description ?? "")
                    || quiz.CategoryId != quizUM.CategoryId
                    || quiz.LanguageId != quizUM.LanguageId
                    || quiz.DifficultyId != quizUM.DifficultyId
                    || quiz.ShowFeedbackImmediately != quizUM.ShowFeedbackImmediately
                    || quiz.ShuffleQuestions != quizUM.ShuffleQuestions
                    || quiz.CoverAssetId != quizUM.CoverAssetId
                    || diff.HasQuestionChanges;
                if (!contentChanged && quiz.Status == newStatus)
                {
                    await transaction.CommitAsync();
                    return await GetQuizByIdAsync(quiz.Id, userId);
                }

                quiz.Title = quizUM.Title;
                quiz.Description = quizUM.Description;
                quiz.CategoryId = quizUM.CategoryId;
                quiz.LanguageId = quizUM.LanguageId;
                quiz.DifficultyId = quizUM.DifficultyId;
                quiz.ShowFeedbackImmediately = quizUM.ShowFeedbackImmediately;
                quiz.ShuffleQuestions = quizUM.ShuffleQuestions;
                quiz.Status = newStatus;
                // A content edit by someone who can't auto-pick takes a picked quiz out of the
                // catalogue; publishing or unpublishing alone doesn't (QuizHouse.UnpickForEdit).
                if (contentChanged)
                    QuizHouse.UnpickForEdit(quiz, await CanAutoPickAsync());
                // The edit form sends the cover like every other field; until 2026-10-22 this
                // update ignored it, so changing a quiz's image while editing was silently lost.
                await _media.ApplyToQuizCoverAsync(quiz, quizUM.CoverAssetId, userId);

                foreach (var row in diff.ToRetire)
                    row.RemovedInVersion = newVersion;

                await _quizzes.AddQuizQuestionsAsync(diff.ToAdd);

                quiz.Version = newVersion;
                quiz.UpdatedAt = DateTime.UtcNow;
                quiz.TimeLimitInSeconds = quizUM.Questions.Sum(q => q.TimeLimitInSeconds);

                await _quizzes.SaveChangesAsync();
                await transaction.CommitAsync();

                return await GetQuizByIdAsync(quiz.Id, userId);
            }
            catch (Exception ex)
            {
                await transaction.RollbackAsync();
                _logger.LogError(ex, "Error updating quiz {QuizId} for user {UserId}", quizUM.Id, userId);
                throw;
            }
        }

        public async Task<QuizDTO?> SetQuizStatusAsync(Guid userId, int quizId, QuizStatus status, bool canUpdateAny = false)
        {
            try
            {
                var quiz = await _quizzes.GetTrackedAsync(quizId);
                if (quiz == null)
                    return null;

                if (!canUpdateAny && quiz.UserId != userId)
                {
                    _logger.LogWarning("User {UserId} attempted to change status of quiz {QuizId} owned by {OwnerId}",
                        userId, quizId, quiz.UserId);
                    return null;
                }

                // The status-only path still goes through the gate: it is the one way to publish
                // without touching the classification, so skipping it here would leave a door open
                // that the create/update paths close.
                await EnsurePublishableAsync(
                    quiz.CategoryId, quiz.LanguageId, quiz.DifficultyId, status);
                await EnsureVideosReadyAsync(status, null, quiz.Id);

                quiz.Status = status;
                quiz.Version += 1;
                quiz.UpdatedAt = DateTime.UtcNow;

                await _quizzes.SaveChangesAsync();

                return await GetQuizByIdAsync(quizId, userId);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error setting status for quiz {QuizId}", quizId);
                throw;
            }
        }

        public async Task<string?> GenerateShareTokenAsync(Guid userId, int quizId)
        {
            try
            {
                var quiz = await _quizzes.GetTrackedAsync(quizId);
                if (quiz == null)
                    return null;

                if (quiz.UserId != userId)
                {
                    _logger.LogWarning("User {UserId} attempted to generate a share link for quiz {QuizId} owned by {OwnerId}",
                        userId, quizId, quiz.UserId);
                    return null;
                }

                // Generate lazily and reuse the existing token so the owner's link stays stable.
                if (string.IsNullOrEmpty(quiz.ShareToken))
                {
                    quiz.ShareToken = GenerateToken();
                    await _quizzes.SaveChangesAsync();
                }

                return quiz.ShareToken;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error generating share token for quiz {QuizId}", quizId);
                throw;
            }
        }

        public async Task<bool> CanHostQuizAsync(int quizId, Guid hostUserId)
        {
            var quiz = await _quizzes.GetByIdUnfilteredAsync(quizId);
            if (quiz == null)
                return false;

            // A host may run a Public quiz or any quiz they own (Draft/Unlisted included — the lobby
            // membership becomes the access grant for invited participants).
            // A held quiz is the owner's alone (docs/media/moderation.md, "Hiding").
            return quiz.UserId == hostUserId || (quiz.Status == QuizStatus.Public && quiz.ModerationHeldAt == null);
        }

        public async Task<bool> CanSuggestQuizAsync(int quizId, Guid userId)
        {
            var quiz = await _quizzes.GetByIdUnfilteredAsync(quizId);
            return quiz is { ModerationHeldAt: null }
                && (quiz.UserId == userId || quiz.Status == QuizStatus.Public);
        }

        public Task<QuizSummaryDTO?> GetSummaryAsync(int quizId) => _quizzes.GetSummaryAsync(quizId);

        public Task<bool> IsSoloOnlyAsync(int quizId) => _quizzes.HasWhatHappensNextAsync(quizId);

        public async Task<QuizFormat?> GetFormatAsync(int quizId)
        {
            var quiz = await _quizzes.GetByIdUnfilteredAsync(quizId);
            return quiz?.Format;
        }

        // 16 random bytes → 32 hex chars: unguessable and URL-safe.
        private static string GenerateToken() =>
            Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();

        public async Task<bool> DeleteQuizAsync(Guid userId, int quizId, bool isAdmin = false)
        {
            try
            {
                // GetTrackedAsync honours the global query filter, so an already soft-deleted quiz
                // reads back as null and we return false (treated as 404) — idempotent delete.
                var quiz = await _quizzes.GetTrackedAsync(quizId);
                if (quiz == null)
                    return false;

                // Owners can delete their own quizzes; admins / super-admins can delete any quiz.
                if (!isAdmin && quiz.UserId != userId)
                {
                    _logger.LogWarning("User {UserId} attempted to delete quiz {QuizId} owned by {OwnerId}",
                        userId, quizId, quiz.UserId);
                    return false;
                }

                // Soft delete: stamp DeletedAt instead of removing the row. The quiz disappears from
                // every list (global query filter) while its QuizSessions / UserAnswers — i.e. the
                // played matches — stay valid. No FK juggling, so quizzes that have been played
                // delete cleanly instead of throwing on the QuizSession Restrict constraint.
                quiz.DeletedAt = DateTime.UtcNow;
                await _quizzes.SaveChangesAsync();

                _logger.LogInformation("Quiz {QuizId} soft-deleted by user {UserId}", quizId, userId);
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting quiz {QuizId} for user {UserId}", quizId, userId);
                throw;
            }
        }

        // Materialise a filtered quiz query into a page of summary DTOs (map after paging).
        private async Task<PagedList<QuizSummaryDTO>> ToSummaryPageAsync(
            IQueryable<Quiz> quizQuery, QuizFilterParams filterParams)
        {
            var pagedQuizzes = await PagedList<Quiz>.CreateAsync(
                quizQuery, filterParams.PageNumber, filterParams.PageSize);

            var quizDtos = pagedQuizzes.Items.ToSummaryDtoList();

            return new PagedList<QuizSummaryDTO>(
                quizDtos,
                pagedQuizzes.TotalCount,
                pagedQuizzes.PageNumber,
                pagedQuizzes.PageSize);
        }

        // Legacy QuizFilterParams filtering (predates the shared FilterEngine). Pure query
        // composition over IQueryable, so it stays in the service rather than the repository.
        private static IQueryable<Quiz> ApplyQuizFilters(IQueryable<Quiz> query, QuizFilterParams filterParams)
        {
            if (!string.IsNullOrEmpty(filterParams.SearchTerm))
            {
                var searchTerm = filterParams.SearchTerm.ToLower();
                query = query.Where(q => q.Title.ToLower().Contains(searchTerm) ||
                                         q.Description.ToLower().Contains(searchTerm));
            }

            if (filterParams.CategoryId.HasValue)
                query = query.Where(q => q.CategoryId == filterParams.CategoryId.Value);

            if (filterParams.DifficultyId.HasValue)
                query = query.Where(q => q.DifficultyId == filterParams.DifficultyId.Value);

            if (filterParams.LanguageId.HasValue)
                query = query.Where(q => q.LanguageId == filterParams.LanguageId.Value);

            if (!string.IsNullOrEmpty(filterParams.Status)
                && Enum.TryParse<QuizStatus>(filterParams.Status, ignoreCase: true, out var status))
                query = query.Where(q => q.Status == status);

            if (filterParams.UserId.HasValue)
                query = query.Where(q => q.UserId == filterParams.UserId.Value);

            return query;
        }
    }
}
