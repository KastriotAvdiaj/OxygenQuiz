using System.Linq.Expressions;
using Newtonsoft.Json;
using QuizAPI.Common;
using QuizAPI.DTOs.Question;
using QuizAPI.DTOs.Quiz;
using QuizAPI.DTOs.User;
using QuizAPI.ManyToManyTables;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;

namespace QuizAPI.Mapping
{
    // Manual replacements for the former AutoMapper profiles. Each mapping is a
    // static Expression<Func<TEntity, TDto>> so it can be used two ways with one
    // definition:
    //   • EF query projection  → query.Select(Mapper.Project)   (translated to SQL)
    //   • in-memory mapping     → entity.ToDto()                 (compiled delegate)
    // Navigation accesses are null-guarded so the compiled in-memory path matches
    // AutoMapper's null-propagation and EF's outer-join semantics.

    public static class SecondaryMappers
    {
        public static readonly Expression<Func<User, UserBasicDTO>> ProjectUserBasic =
            u => new UserBasicDTO { Id = u.Id, Username = u.Username, ProfileImageUrl = u.ProfileImageUrl };

        public static readonly Expression<Func<QuestionCategory, QuestionCategoryDTO>> ProjectCategory =
            c => new QuestionCategoryDTO
            {
                Id = c.Id,
                Name = c.Name,
                ColorPaletteJson = c.ColorPaletteJson,
                CreatedAt = c.CreatedAt,
                Gradient = c.Gradient,
                Icon = c.Icon
            };

        /// <summary>
        /// The admin projection: the public shape plus the creator's username. Kept beside
        /// <c>ProjectCategory</c> so the difference between "what everyone sees" and "what an
        /// admin sees" is one visible line rather than a field somebody has to remember to omit.
        /// </summary>
        public static readonly Expression<Func<QuestionCategory, QuestionCategoryAdminDTO>> ProjectCategoryAdmin =
            c => new QuestionCategoryAdminDTO
            {
                Id = c.Id,
                Name = c.Name,
                Username = c.User == null ? null : c.User.Username,
                ColorPaletteJson = c.ColorPaletteJson,
                CreatedAt = c.CreatedAt,
                Gradient = c.Gradient,
                Icon = c.Icon
            };

        public static readonly Expression<Func<QuestionLanguage, QuestionLanguageDTO>> ProjectLanguage =
            l => new QuestionLanguageDTO
            {
                ID = l.Id,
                Language = l.Language,
                CreatedAt = l.CreatedAt
            };

        public static readonly Expression<Func<QuestionDifficulty, QuestionDifficultyDTO>> ProjectDifficulty =
            d => new QuestionDifficultyDTO
            {
                ID = d.ID,
                Level = d.Level,
                Weight = d.Weight,
                CreatedAt = d.CreatedAt
            };

        /// <summary>Admin projections — the public shape plus the creator. Role-gated reads only.</summary>
        public static readonly Expression<Func<QuestionLanguage, QuestionLanguageAdminDTO>> ProjectLanguageAdmin =
            l => new QuestionLanguageAdminDTO
            {
                ID = l.Id,
                Language = l.Language,
                Username = l.User == null ? null : l.User.Username,
                CreatedAt = l.CreatedAt
            };

        /// <inheritdoc cref="ProjectLanguageAdmin"/>
        public static readonly Expression<Func<QuestionDifficulty, QuestionDifficultyAdminDTO>> ProjectDifficultyAdmin =
            d => new QuestionDifficultyAdminDTO
            {
                ID = d.ID,
                Level = d.Level,
                Weight = d.Weight,
                Username = d.User == null ? null : d.User.Username,
                CreatedAt = d.CreatedAt
            };

        private static readonly Func<User, UserBasicDTO> _userBasic = ProjectUserBasic.Compile();
        private static readonly Func<QuestionCategory, QuestionCategoryDTO> _category = ProjectCategory.Compile();
        private static readonly Func<QuestionLanguage, QuestionLanguageDTO> _language = ProjectLanguage.Compile();
        private static readonly Func<QuestionDifficulty, QuestionDifficultyDTO> _difficulty = ProjectDifficulty.Compile();

        public static UserBasicDTO ToBasicDto(this User u) => _userBasic(u);
        public static QuestionCategoryDTO ToDto(this QuestionCategory c) => _category(c);
        public static QuestionLanguageDTO ToDto(this QuestionLanguage l) => _language(l);
        public static QuestionDifficultyDTO ToDto(this QuestionDifficulty d) => _difficulty(d);

        // QuestionCategoryCM → QuestionCategory (Id/UserId/CreatedAt/Questions set by the caller).
        public static QuestionCategory ToEntity(this QuestionCategoryCM cm)
        {
            var entity = new QuestionCategory();
            cm.ApplyTo(entity);
            return entity;
        }

        // In-place update of an existing category from a create/edit model.
        public static void ApplyTo(this QuestionCategoryCM cm, QuestionCategory entity)
        {
            entity.Name = cm.Name;
            entity.Gradient = cm.Gradient;
            entity.Icon = cm.Icon;
            entity.ColorPaletteJson = cm.ColorPalette != null && cm.ColorPalette.Any()
                ? JsonConvert.SerializeObject(cm.ColorPalette)
                : null;
        }
    }

    public static class QuestionMappers
    {
        // Base-only projection (matches the former ProjectTo<QuestionBaseDTO>).
        public static readonly Expression<Func<QuestionBase, QuestionBaseDTO>> ProjectBase =
            q => new QuestionBaseDTO
            {
                Id = q.Id,
                Text = q.Text,
                CreatedAt = q.CreatedAt,
                MediaAssetId = q.MediaAssetId,
                MediaUrl = q.MediaUrl,
                MediaCredit = q.MediaCredit,
                MediaCreditUrl = q.MediaCreditUrl,
                MediaHidden = q.MediaHiddenAt != null,
                Explanation = q.Explanation,
                MediaType =
                    q.MediaType == QuestionMediaType.Image ? "Image" :
                    q.MediaType == QuestionMediaType.Audio ? "Audio" :
                    q.MediaType == QuestionMediaType.Video ? "Video" :
                    "None",
                Visibility = q.Visibility.ToString(),
                Type = q.Type.ToString(),
                Difficulty = q.Difficulty == null ? null : new QuestionDifficultyDTO
                {
                    ID = q.Difficulty.ID,
                    Level = q.Difficulty.Level,
                    Weight = q.Difficulty.Weight,
                    CreatedAt = q.Difficulty.CreatedAt
                },
                Category = q.Category == null ? null : new QuestionCategoryDTO
                {
                    Id = q.Category.Id,
                    Name = q.Category.Name,
                    ColorPaletteJson = q.Category.ColorPaletteJson,
                    CreatedAt = q.Category.CreatedAt,
                    Gradient = q.Category.Gradient,
                    Icon = q.Category.Icon
                },
                Language = q.Language == null ? null : new QuestionLanguageDTO
                {
                    ID = q.Language.Id,
                    Language = q.Language.Language,
                    CreatedAt = q.Language.CreatedAt
                },
                User = q.User == null ? null : new UserBasicDTO
                {
                    Id = q.User.Id,
                    Username = q.User.Username,
                    ProfileImageUrl = q.User.ProfileImageUrl
                }
            };

        public static readonly Expression<Func<MultipleChoiceQuestion, MultipleChoiceQuestionDTO>> ProjectMultipleChoice =
            q => new MultipleChoiceQuestionDTO
            {
                Id = q.Id,
                Text = q.Text,
                CreatedAt = q.CreatedAt,
                MediaAssetId = q.MediaAssetId,
                MediaUrl = q.MediaUrl,
                MediaCredit = q.MediaCredit,
                MediaCreditUrl = q.MediaCreditUrl,
                MediaHidden = q.MediaHiddenAt != null,
                Explanation = q.Explanation,
                MediaType =
                    q.MediaType == QuestionMediaType.Image ? "Image" :
                    q.MediaType == QuestionMediaType.Audio ? "Audio" :
                    q.MediaType == QuestionMediaType.Video ? "Video" :
                    "None",
                Visibility = q.Visibility.ToString(),
                Type = q.Type.ToString(),
                Difficulty = q.Difficulty == null ? null : new QuestionDifficultyDTO
                {
                    ID = q.Difficulty.ID,
                    Level = q.Difficulty.Level,
                    Weight = q.Difficulty.Weight,
                    CreatedAt = q.Difficulty.CreatedAt
                },
                Category = q.Category == null ? null : new QuestionCategoryDTO
                {
                    Id = q.Category.Id,
                    Name = q.Category.Name,
                    ColorPaletteJson = q.Category.ColorPaletteJson,
                    CreatedAt = q.Category.CreatedAt,
                    Gradient = q.Category.Gradient,
                    Icon = q.Category.Icon
                },
                Language = q.Language == null ? null : new QuestionLanguageDTO
                {
                    ID = q.Language.Id,
                    Language = q.Language.Language,
                    CreatedAt = q.Language.CreatedAt
                },
                User = q.User == null ? null : new UserBasicDTO
                {
                    Id = q.User.Id,
                    Username = q.User.Username,
                    ProfileImageUrl = q.User.ProfileImageUrl
                },
                AllowMultipleSelections = q.AllowMultipleSelections,
                AnswerOptions = q.AnswerOptions
                    .Select(a => new AnswerOptionDTO { ID = a.Id, Text = a.Text, IsCorrect = a.IsCorrect })
                    .ToList()
            };

        /// <summary>A what-happens-next question for its editor: the multiple-choice shape plus its
        /// video cut. Load <see cref="WhatHappensNextQuestion.VideoCut"/> for the times and status.</summary>
        public static readonly Expression<Func<WhatHappensNextQuestion, WhatHappensNextQuestionDTO>> ProjectWhatHappensNext =
            q => new WhatHappensNextQuestionDTO
            {
                Id = q.Id,
                Text = q.Text,
                CreatedAt = q.CreatedAt,
                MediaAssetId = q.MediaAssetId,
                MediaUrl = q.MediaUrl,
                MediaCredit = q.MediaCredit,
                MediaCreditUrl = q.MediaCreditUrl,
                MediaHidden = q.MediaHiddenAt != null,
                Explanation = q.Explanation,
                MediaType =
                    q.MediaType == QuestionMediaType.Image ? "Image" :
                    q.MediaType == QuestionMediaType.Audio ? "Audio" :
                    q.MediaType == QuestionMediaType.Video ? "Video" :
                    "None",
                Visibility = q.Visibility.ToString(),
                Type = q.Type.ToString(),
                Difficulty = q.Difficulty == null ? null : new QuestionDifficultyDTO
                {
                    ID = q.Difficulty.ID,
                    Level = q.Difficulty.Level,
                    Weight = q.Difficulty.Weight,
                    CreatedAt = q.Difficulty.CreatedAt
                },
                Category = q.Category == null ? null : new QuestionCategoryDTO
                {
                    Id = q.Category.Id,
                    Name = q.Category.Name,
                    ColorPaletteJson = q.Category.ColorPaletteJson,
                    CreatedAt = q.Category.CreatedAt,
                    Gradient = q.Category.Gradient,
                    Icon = q.Category.Icon
                },
                Language = q.Language == null ? null : new QuestionLanguageDTO
                {
                    ID = q.Language.Id,
                    Language = q.Language.Language,
                    CreatedAt = q.Language.CreatedAt
                },
                User = q.User == null ? null : new UserBasicDTO
                {
                    Id = q.User.Id,
                    Username = q.User.Username,
                    ProfileImageUrl = q.User.ProfileImageUrl
                },
                AllowMultipleSelections = false,
                VideoCutId = q.VideoCutId,
                // Ready means attached: a cut can be Ready while a question waits for its parts
                // (an owner over quota when it finished), and that question can't be played.
                VideoStatus = q.MediaAssetId != null ? "Ready"
                    : q.VideoCut != null && q.VideoCut.Status == QuizAPI.Models.Media.VideoCutStatus.Failed ? "Failed"
                    : "Processing",
                VideoError = q.VideoCut == null ? null : q.VideoCut.Error,
                StartMs = q.VideoCut == null ? 0 : q.VideoCut.StartMs,
                StopMs = q.VideoCut == null ? 0 : q.VideoCut.StopMs,
                EndMs = q.VideoCut == null ? 0 : q.VideoCut.EndMs,
                RevealUrl = q.RevealUrl,
                StopFrameUrl = q.StopFrameUrl,
                LeadUpDurationMs = q.LeadUpDurationMs,
                AnswerOptions = q.AnswerOptions
                    .Select(a => new AnswerOptionDTO { ID = a.Id, Text = a.Text, IsCorrect = a.IsCorrect })
                    .ToList()
            };

        public static readonly Expression<Func<TrueFalseQuestion, TrueFalseQuestionDTO>> ProjectTrueFalse =
            q => new TrueFalseQuestionDTO
            {
                Id = q.Id,
                Text = q.Text,
                CreatedAt = q.CreatedAt,
                MediaAssetId = q.MediaAssetId,
                MediaUrl = q.MediaUrl,
                MediaCredit = q.MediaCredit,
                MediaCreditUrl = q.MediaCreditUrl,
                MediaHidden = q.MediaHiddenAt != null,
                Explanation = q.Explanation,
                MediaType =
                    q.MediaType == QuestionMediaType.Image ? "Image" :
                    q.MediaType == QuestionMediaType.Audio ? "Audio" :
                    q.MediaType == QuestionMediaType.Video ? "Video" :
                    "None",
                Visibility = q.Visibility.ToString(),
                Type = q.Type.ToString(),
                Difficulty = q.Difficulty == null ? null : new QuestionDifficultyDTO
                {
                    ID = q.Difficulty.ID,
                    Level = q.Difficulty.Level,
                    Weight = q.Difficulty.Weight,
                    CreatedAt = q.Difficulty.CreatedAt
                },
                Category = q.Category == null ? null : new QuestionCategoryDTO
                {
                    Id = q.Category.Id,
                    Name = q.Category.Name,
                    ColorPaletteJson = q.Category.ColorPaletteJson,
                    CreatedAt = q.Category.CreatedAt,
                    Gradient = q.Category.Gradient,
                    Icon = q.Category.Icon
                },
                Language = q.Language == null ? null : new QuestionLanguageDTO
                {
                    ID = q.Language.Id,
                    Language = q.Language.Language,
                    CreatedAt = q.Language.CreatedAt
                },
                User = q.User == null ? null : new UserBasicDTO
                {
                    Id = q.User.Id,
                    Username = q.User.Username,
                    ProfileImageUrl = q.User.ProfileImageUrl
                },
                CorrectAnswer = q.CorrectAnswer
            };

        public static readonly Expression<Func<TypeTheAnswerQuestion, TypeTheAnswerQuestionDTO>> ProjectTypeTheAnswer =
            q => new TypeTheAnswerQuestionDTO
            {
                Id = q.Id,
                Text = q.Text,
                CreatedAt = q.CreatedAt,
                MediaAssetId = q.MediaAssetId,
                MediaUrl = q.MediaUrl,
                MediaCredit = q.MediaCredit,
                MediaCreditUrl = q.MediaCreditUrl,
                MediaHidden = q.MediaHiddenAt != null,
                Explanation = q.Explanation,
                MediaType =
                    q.MediaType == QuestionMediaType.Image ? "Image" :
                    q.MediaType == QuestionMediaType.Audio ? "Audio" :
                    q.MediaType == QuestionMediaType.Video ? "Video" :
                    "None",
                Visibility = q.Visibility.ToString(),
                Type = q.Type.ToString(),
                Difficulty = q.Difficulty == null ? null : new QuestionDifficultyDTO
                {
                    ID = q.Difficulty.ID,
                    Level = q.Difficulty.Level,
                    Weight = q.Difficulty.Weight,
                    CreatedAt = q.Difficulty.CreatedAt
                },
                Category = q.Category == null ? null : new QuestionCategoryDTO
                {
                    Id = q.Category.Id,
                    Name = q.Category.Name,
                    ColorPaletteJson = q.Category.ColorPaletteJson,
                    CreatedAt = q.Category.CreatedAt,
                    Gradient = q.Category.Gradient,
                    Icon = q.Category.Icon
                },
                Language = q.Language == null ? null : new QuestionLanguageDTO
                {
                    ID = q.Language.Id,
                    Language = q.Language.Language,
                    CreatedAt = q.Language.CreatedAt
                },
                User = q.User == null ? null : new UserBasicDTO
                {
                    Id = q.User.Id,
                    Username = q.User.Username,
                    ProfileImageUrl = q.User.ProfileImageUrl
                },
                CorrectAnswer = q.CorrectAnswer,
                IsCaseSensitive = q.IsCaseSensitive,
                AllowPartialMatch = q.AllowPartialMatch,
                AcceptableAnswers = q.AcceptableAnswers
            };

        private static readonly Func<QuestionBase, QuestionBaseDTO> _base = ProjectBase.Compile();
        private static readonly Func<MultipleChoiceQuestion, MultipleChoiceQuestionDTO> _mcq = ProjectMultipleChoice.Compile();
        private static readonly Func<TrueFalseQuestion, TrueFalseQuestionDTO> _tf = ProjectTrueFalse.Compile();
        private static readonly Func<TypeTheAnswerQuestion, TypeTheAnswerQuestionDTO> _tta = ProjectTypeTheAnswer.Compile();
        private static readonly Func<WhatHappensNextQuestion, WhatHappensNextQuestionDTO> _whn = ProjectWhatHappensNext.Compile();

        public static MultipleChoiceQuestionDTO ToDto(this MultipleChoiceQuestion q) => _mcq(q);
        public static TrueFalseQuestionDTO ToDto(this TrueFalseQuestion q) => _tf(q);
        public static TypeTheAnswerQuestionDTO ToDto(this TypeTheAnswerQuestion q) => _tta(q);
        public static WhatHappensNextQuestionDTO ToDto(this WhatHappensNextQuestion q) => _whn(q);

        // Polymorphic in-memory mapping: returns the rich per-type DTO (matches the
        // former AutoMapper Include<>/IncludeBase<> behaviour for QuestionBaseDTO lists).
        public static QuestionBaseDTO ToDto(this QuestionBase q) => q switch
        {
            // Before multiple choice: it is one, in the model.
            WhatHappensNextQuestion w => _whn(w),
            MultipleChoiceQuestion m => _mcq(m),
            TrueFalseQuestion t => _tf(t),
            TypeTheAnswerQuestion ta => _tta(ta),
            _ => _base(q)
        };

        public static List<QuestionBaseDTO> ToDtoList(this IEnumerable<QuestionBase> questions) =>
            questions.Select(ToDto).ToList();

        // ── Creation models → entities (service sets UserId/CreatedAt/Type/Visibility) ──
        public static MultipleChoiceQuestion ToEntity(this MultipleChoiceQuestionCM cm) => new()
        {
            Text = cm.Text,
            Explanation = QuestionExplanation.Normalize(cm.Explanation),
            DifficultyId = cm.DifficultyId,
            CategoryId = cm.CategoryId,
            LanguageId = cm.LanguageId,
            AllowMultipleSelections = cm.AllowMultipleSelections,
            AnswerOptions = cm.AnswerOptions
                .Select(a => new AnswerOption { Text = a.Text, IsCorrect = a.IsCorrect })
                .ToList()
        };

        /// <summary>The video is attached by the service, from <c>cm.VideoCutId</c>.</summary>
        public static WhatHappensNextQuestion ToEntity(this WhatHappensNextQuestionCM cm) => new()
        {
            Text = cm.Text,
            Explanation = QuestionExplanation.Normalize(cm.Explanation),
            DifficultyId = cm.DifficultyId,
            CategoryId = cm.CategoryId,
            LanguageId = cm.LanguageId,
            AnswerOptions = cm.AnswerOptions
                .Select(a => new AnswerOption { Text = a.Text, IsCorrect = a.IsCorrect })
                .ToList()
        };

        public static TrueFalseQuestion ToEntity(this TrueFalseQuestionCM cm) => new()
        {
            Text = cm.Text,
            Explanation = QuestionExplanation.Normalize(cm.Explanation),
            DifficultyId = cm.DifficultyId,
            CategoryId = cm.CategoryId,
            LanguageId = cm.LanguageId,
            CorrectAnswer = cm.CorrectAnswer
        };

        public static TypeTheAnswerQuestion ToEntity(this TypeTheAnswerQuestionCM cm) => new()
        {
            Text = cm.Text,
            Explanation = QuestionExplanation.Normalize(cm.Explanation),
            DifficultyId = cm.DifficultyId,
            CategoryId = cm.CategoryId,
            LanguageId = cm.LanguageId,
            CorrectAnswer = cm.CorrectAnswer,
            IsCaseSensitive = cm.IsCaseSensitive,
            AllowPartialMatch = cm.AllowPartialMatch,
            AcceptableAnswers = cm.AcceptableAnswers
        };

        // ── Update models → existing entities (scalar fields only) ──
        // AnswerOptions are intentionally left to SyncAnswerOptionsAsync; Visibility is
        // set by the service after this call.
        private static void ApplyBase(QuestionBaseUM um, QuestionBase q)
        {
            q.Text = um.Text;
            // Media is not applied here: MediaAttachmentService resolves um.MediaAssetId, checks the
            // quota and writes the asset's URL — a client never sets a URL directly.
            q.Explanation = QuestionExplanation.Normalize(um.Explanation);
            q.DifficultyId = um.DifficultyId;
            q.CategoryId = um.CategoryId;
            q.LanguageId = um.LanguageId;
        }

        public static void ApplyTo(this MultipleChoiceQuestionUM um, MultipleChoiceQuestion q)
        {
            ApplyBase(um, q);
            q.AllowMultipleSelections = um.AllowMultipleSelections;
        }

        public static void ApplyTo(this WhatHappensNextQuestionUM um, WhatHappensNextQuestion q) => ApplyBase(um, q);

        public static void ApplyTo(this TrueFalseQuestionUM um, TrueFalseQuestion q)
        {
            ApplyBase(um, q);
            q.CorrectAnswer = um.CorrectAnswer;
        }

        public static void ApplyTo(this TypeTheAnswerQuestionUM um, TypeTheAnswerQuestion q)
        {
            ApplyBase(um, q);
            q.CorrectAnswer = um.CorrectAnswer;
            q.IsCaseSensitive = um.IsCaseSensitive;
            q.AllowPartialMatch = um.AllowPartialMatch;
            q.AcceptableAnswers = um.AcceptableAnswers;
        }
    }

    public static class QuizMappers
    {
        /// <summary>
        /// Wire names for <see cref="QuizFormat"/>. Projections use a ternary over these rather than
        /// <c>Format.ToString()</c>, which EF cannot translate inside a nested projection
        /// (CLAUDE.md, "Read projections are translated to SQL"). A new format adds a name here and a
        /// branch to both ternaries.
        /// </summary>
        public static class FormatNames
        {
            public const string Classic = nameof(QuizFormat.Classic);
            public const string Associations = nameof(QuizFormat.Associations);
        }

        public static readonly Expression<Func<Quiz, QuizSummaryDTO>> ProjectSummary =
            q => new QuizSummaryDTO
            {
                Id = q.Id,
                Title = q.Title,
                Description = q.Description,
                ImageUrl = q.ImageUrl,
                TimeLimitInSeconds = q.TimeLimitInSeconds ?? 0,
                CreatedAt = q.CreatedAt,
                Category = q.Category == null ? string.Empty : q.Category.Name,
                ColorPaletteJson = q.Category == null ? null : q.Category.ColorPaletteJson,
                Gradient = q.Category != null && q.Category.Gradient,
                CategoryIcon = q.Category == null ? null : q.Category.Icon,
                Difficulty = q.Difficulty == null ? string.Empty : q.Difficulty.Level,
                Language = q.Language == null ? string.Empty : q.Language.Language,
                // Live rows only — retired rows belong to past versions (docs/quiz/quiz-editing.md).
                QuestionCount = q.QuizQuestions.Count(qq => qq.RemovedInVersion == null),
                // Solo-only for now (ADR 0048): the catalogue badges it and greys out playing together.
                HasWhatHappensNext = q.QuizQuestions.Any(qq => qq.RemovedInVersion == null
                    && qq.Question != null && qq.Question.Type == QuestionType.WhatHappensNext),
                User = q.User == null ? string.Empty : q.User.Username,
                UserProfileImageUrl = q.User == null ? null : q.User.ProfileImageUrl,
                Status = q.Status.ToString(),
                Format = q.Format == QuizFormat.Associations ? FormatNames.Associations : FormatNames.Classic,
                DeletedAt = q.DeletedAt,
                IsPicked = q.IsPicked,
                IsHouse = q.IsHouse,
                ModerationHeld = q.ModerationHeldAt != null,
            };

        /// <summary>
        /// The quiz listing's page (docs/quiz/quiz-listing.md). Only what the page shows: no status,
        /// share token, owner id or email, and no questions — the DTO has no field for them.
        /// </summary>
        public static readonly Expression<Func<Quiz, QuizListingDTO>> ProjectListing =
            q => new QuizListingDTO
            {
                Id = q.Id,
                Title = q.Title,
                Description = q.Description,
                Category = q.Category == null ? string.Empty : q.Category.Name,
                ColorPaletteJson = q.Category == null ? null : q.Category.ColorPaletteJson,
                Gradient = q.Category != null && q.Category.Gradient,
                CategoryIcon = q.Category == null ? null : q.Category.Icon,
                Difficulty = q.Difficulty == null ? string.Empty : q.Difficulty.Level,
                Language = q.Language == null ? string.Empty : q.Language.Language,
                QuestionCount = q.QuizQuestions.Count(qq => qq.RemovedInVersion == null),
                // Solo-only for now (ADR 0048): the catalogue badges it and greys out playing together.
                HasWhatHappensNext = q.QuizQuestions.Any(qq => qq.RemovedInVersion == null
                    && qq.Question != null && qq.Question.Type == QuestionType.WhatHappensNext),
                TimeLimitInSeconds = q.TimeLimitInSeconds ?? 0,
                Author = q.User == null ? string.Empty : q.User.Username,
                ImageUrl = q.ImageUrl,
                CoverCredit = q.CoverCredit,
                CoverCreditUrl = q.CoverCreditUrl,
                Format = q.Format == QuizFormat.Associations ? FormatNames.Associations : FormatNames.Classic,
                CreatedAt = q.CreatedAt,
                UpdatedAt = q.UpdatedAt,
                IsPicked = q.IsPicked,
                IsHouse = q.IsHouse,
            };

        /// <summary>One sitemap row: enough for the URL (id + slugged title) and its lastmod.</summary>
        public static readonly Expression<Func<Quiz, QuizListingEntryDTO>> ProjectListingEntry =
            q => new QuizListingEntryDTO { Id = q.Id, Title = q.Title, UpdatedAt = q.UpdatedAt };

        public static readonly Expression<Func<Quiz, QuizDTO>> ProjectDetail =
            q => new QuizDTO
            {
                Id = q.Id,
                Title = q.Title,
                Description = q.Description,
                TimeLimitInSeconds = q.TimeLimitInSeconds ?? 0,
                ShowFeedbackImmediately = q.ShowFeedbackImmediately,
                ShuffleQuestions = q.ShuffleQuestions,
                CreatedAt = q.CreatedAt,
                Version = q.Version,
                ImageUrl = q.ImageUrl,
                CoverCredit = q.CoverCredit,
                CoverCreditUrl = q.CoverCreditUrl,
                CoverAssetId = q.CoverAssetId,
                IsPicked = q.IsPicked,
                IsHouse = q.IsHouse,
                ModerationHeld = q.ModerationHeldAt != null,
                // Live rows only — retired rows belong to past versions (docs/quiz/quiz-editing.md).
                QuestionCount = q.QuizQuestions.Count(qq => qq.RemovedInVersion == null),
                // Solo-only for now (ADR 0048): the catalogue badges it and greys out playing together.
                HasWhatHappensNext = q.QuizQuestions.Any(qq => qq.RemovedInVersion == null
                    && qq.Question != null && qq.Question.Type == QuestionType.WhatHappensNext),
                Status = q.Status.ToString(),
                Format = q.Format == QuizFormat.Associations ? FormatNames.Associations : FormatNames.Classic,
                // ShareToken is deliberately left null here — the service populates it only on the
                // owner's own read so the link never leaks to other callers.
                User = q.User == null ? null : new UserBasicDTO
                {
                    Id = q.User.Id,
                    Username = q.User.Username,
                    ProfileImageUrl = q.User.ProfileImageUrl
                },
                Category = q.Category == null ? new QuestionCategoryDTO() : new QuestionCategoryDTO
                {
                    Id = q.Category.Id,
                    Name = q.Category.Name,
                    ColorPaletteJson = q.Category.ColorPaletteJson,
                    CreatedAt = q.Category.CreatedAt,
                    Gradient = q.Category.Gradient,
                    Icon = q.Category.Icon
                },
                Language = q.Language == null ? new QuestionLanguageDTO() : new QuestionLanguageDTO
                {
                    ID = q.Language.Id,
                    Language = q.Language.Language,
                    CreatedAt = q.Language.CreatedAt
                },
                Difficulty = q.Difficulty == null ? new QuestionDifficultyDTO() : new QuestionDifficultyDTO
                {
                    ID = q.Difficulty.ID,
                    Level = q.Difficulty.Level,
                    Weight = q.Difficulty.Weight,
                    CreatedAt = q.Difficulty.CreatedAt
                }
            };

        private static readonly Func<Quiz, QuizSummaryDTO> _summary = ProjectSummary.Compile();
        private static readonly Func<Quiz, QuizDTO> _detail = ProjectDetail.Compile();

        public static QuizSummaryDTO ToSummaryDto(this Quiz q) => _summary(q);
        public static QuizDTO ToDto(this Quiz q) => _detail(q);
        public static List<QuizSummaryDTO> ToSummaryDtoList(this IEnumerable<Quiz> quizzes) =>
            quizzes.Select(_summary).ToList();

        // QuizQuestion → QuizQuestionDTO (in-memory; nested question mapped polymorphically).
        public static QuizQuestionDTO ToDto(this QuizQuestion qq) => new()
        {
            QuizId = qq.QuizId,
            QuestionId = qq.QuestionId,
            TimeLimitInSeconds = qq.TimeLimitInSeconds,
            PointSystem = qq.PointSystem.ToString(),
            OrderInQuiz = qq.OrderInQuiz,
            Question = qq.Question == null ? new QuestionBaseDTO() : qq.Question.ToDto()
        };

        public static List<QuizQuestionDTO> ToDtoList(this IEnumerable<QuizQuestion> quizQuestions) =>
            quizQuestions.Select(ToDto).ToList();

        // ── Create models → entities (service sets ownership/timestamps/relations) ──
        public static Quiz ToEntity(this QuizCM cm) => new()
        {
            Title = cm.Title,
            Description = cm.Description,
            CategoryId = cm.CategoryId,
            LanguageId = cm.LanguageId,
            DifficultyId = cm.DifficultyId,
            TimeLimitInSeconds = cm.TimeLimitInSeconds,
            ShowFeedbackImmediately = cm.ShowFeedbackImmediately,
            ShuffleQuestions = cm.ShuffleQuestions,
            // The cover is attached by MediaAttachmentService from cm.CoverAssetId.
            Status = ParseStatus(cm.Status)
        };

        /// <summary>
        /// Parses a client-supplied status string, defaulting to <see cref="QuizStatus.Draft"/> on
        /// anything unrecognised so a quiz is never accidentally published.
        /// </summary>
        public static QuizStatus ParseStatus(string? raw) =>
            Enum.TryParse<QuizStatus>(raw, ignoreCase: true, out var status) ? status : QuizStatus.Draft;

        public static QuizQuestion ToEntity(this QuizQuestionCM cm) => new()
        {
            QuestionId = cm.QuestionId,
            TimeLimitInSeconds = cm.TimeLimitInSeconds,
            OrderInQuiz = cm.OrderInQuiz,
            PointSystem = Enum.Parse<PointSystem>(cm.PointSystem, true)
        };

        public static QuizQuestion ToEntity(this QuizQuestionUM um) => new()
        {
            QuestionId = um.QuestionId,
            TimeLimitInSeconds = um.TimeLimitInSeconds,
            OrderInQuiz = um.OrderInQuiz,
            PointSystem = Enum.Parse<PointSystem>(um.PointSystem, true)
        };
    }

    public static class QuizSessionMappers
    {
        // ── Answer keys are withheld until the player is allowed to see them ────────────────
        //
        // Both projections below carry the answer key (IsCorrect, CorrectAnswerBoolean,
        // CorrectAnswerText, AcceptableAnswers) and the verdict (Status, Score). They are served
        // for UNFINISHED sessions too — the resume screen and the "you already have a session"
        // path fetch them mid-quiz — so a quiz with ShowFeedbackImmediately = false used to hand
        // the player, in the network tab, the key and the verdict for every question they had
        // answered, undoing "results at the end".
        //
        // The rule, the same in both: a session reveals when it is completed (which includes
        // abandoned) or when its quiz gives instant feedback — in which case the player has already
        // been shown each verdict as they answered. Until then the DTO says what the player DID,
        // not how it was judged: keys are null, Correct/Incorrect read as Pending, scores read 0.
        // TimedOut is not masked; the player watched the clock run out.
        //
        // The condition is spelled out in every field rather than shared, because this is an
        // expression translated to SQL and EF cannot inline a helper. The two projections must
        // stay in step — ProjectSession inlines a copy of this one for the same reason.
        // See docs/quiz/quiz-grading.md, "What the session response reveals, and when".
        public static readonly Expression<Func<UserAnswer, UserAnswerDto>> ProjectUserAnswer =
            ua => new UserAnswerDto
            {
                Id = ua.Id,
                Status = ua.QuizSession.IsCompleted || ua.QuizSession.Quiz.ShowFeedbackImmediately
                         || (ua.Status != AnswerStatus.Correct && ua.Status != AnswerStatus.Incorrect)
                    ? ua.Status
                    : AnswerStatus.Pending,
                Score = ua.QuizSession.IsCompleted || ua.QuizSession.Quiz.ShowFeedbackImmediately ? ua.Score : 0,
                SelectedOptionId = ua.SelectedOptionId,
                SubmittedAnswer = ua.SubmittedAnswer,
                QuestionText = ua.QuizQuestion.Question.Text,
                // A hidden file's URL never goes to a player (docs/media/moderation.md, "Hiding").
                MediaUrl = ua.QuizQuestion.Question.MediaHiddenAt == null ? ua.QuizQuestion.Question.MediaUrl : null,
                MediaCredit = ua.QuizQuestion.Question.MediaHiddenAt == null ? ua.QuizQuestion.Question.MediaCredit : null,
                MediaCreditUrl = ua.QuizQuestion.Question.MediaHiddenAt == null ? ua.QuizQuestion.Question.MediaCreditUrl : null,
                MediaHidden = ua.QuizQuestion.Question.MediaHiddenAt != null,
                QuestionId = ua.QuizQuestion.QuestionId,
                MediaType =
                    ua.QuizQuestion.Question.MediaType == QuestionMediaType.Image ? "Image" :
                    ua.QuizQuestion.Question.MediaType == QuestionMediaType.Audio ? "Audio" :
                    ua.QuizQuestion.Question.MediaType == QuestionMediaType.Video ? "Video" :
                    "None",
                QuestionType = ua.QuizQuestion.Question.Type,
                TimeLimitInSeconds = ua.QuizQuestion.TimeLimitInSeconds,
                TimeSpentInSeconds = ua.SubmittedTime.HasValue
                    ? (double?)(ua.SubmittedTime.Value - ua.QuestionStartTime).TotalSeconds
                    : null,
                AnswerOptions = (ua.QuizSession.IsCompleted || ua.QuizSession.Quiz.ShowFeedbackImmediately) && ua.QuizQuestion.Question is MultipleChoiceQuestion
                    ? ((MultipleChoiceQuestion)ua.QuizQuestion.Question).AnswerOptions
                        .Select(a => new AnswerOptionDTO { ID = a.Id, Text = a.Text, IsCorrect = a.IsCorrect })
                        .ToList()
                    : null,
                CorrectAnswerBoolean = (ua.QuizSession.IsCompleted || ua.QuizSession.Quiz.ShowFeedbackImmediately) && ua.QuizQuestion.Question is TrueFalseQuestion
                    ? (bool?)((TrueFalseQuestion)ua.QuizQuestion.Question).CorrectAnswer
                    : null,
                CorrectAnswerText = (ua.QuizSession.IsCompleted || ua.QuizSession.Quiz.ShowFeedbackImmediately) && ua.QuizQuestion.Question is TypeTheAnswerQuestion
                    ? ((TypeTheAnswerQuestion)ua.QuizQuestion.Question).CorrectAnswer
                    : null,
                AcceptableAnswers = (ua.QuizSession.IsCompleted || ua.QuizSession.Quiz.ShowFeedbackImmediately) && ua.QuizQuestion.Question is TypeTheAnswerQuestion
                    ? ((TypeTheAnswerQuestion)ua.QuizQuestion.Question).AcceptableAnswers
                    : null,
                // Gives the answer away, so it follows the key.
                Explanation = ua.QuizSession.IsCompleted || ua.QuizSession.Quiz.ShowFeedbackImmediately
                    ? ua.QuizQuestion.Question.Explanation
                    : null,
                // Video question: the frame is the prompt and always shown; the reveal shows the
                // answer, so it follows the key — and neither goes out under a moderation cover.
                StopFrameUrl = ua.QuizQuestion.Question.MediaHiddenAt == null && ua.QuizQuestion.Question is WhatHappensNextQuestion
                    ? ((WhatHappensNextQuestion)ua.QuizQuestion.Question).StopFrameUrl
                    : null,
                RevealUrl = (ua.QuizSession.IsCompleted || ua.QuizSession.Quiz.ShowFeedbackImmediately)
                            && ua.QuizQuestion.Question.MediaHiddenAt == null
                            && ua.QuizQuestion.Question is WhatHappensNextQuestion
                    ? ((WhatHappensNextQuestion)ua.QuizQuestion.Question).RevealUrl
                    : null,
            };

        public static readonly Expression<Func<QuizSession, QuizSessionDto>> ProjectSession =
            s => new QuizSessionDto
            {
                Id = s.Id,
                QuizId = s.QuizId,
                UserId = s.UserId,
                StartTime = s.StartTime,
                EndTime = s.EndTime,
                TotalScore = s.IsCompleted || s.Quiz.ShowFeedbackImmediately ? s.TotalScore : 0,
                // Tells the client whether the fields below are the real verdict or withheld —
                // see the note above ProjectUserAnswer.
                ResultsRevealed = s.IsCompleted || s.Quiz.ShowFeedbackImmediately,
                IsCompleted = s.IsCompleted,
                AbandonmentReason = s.AbandonmentReason,
                AbandonedAt = s.AbandonedAt,
                QuizTitle = s.Quiz.Title,
                // The Classic results page sends a Board play to its own page (docs/quiz/associations.md).
                Format = s.Quiz.Format == QuizFormat.Associations ? QuizMappers.FormatNames.Associations : QuizMappers.FormatNames.Classic,
                HasInstantFeedback = s.Quiz.ShowFeedbackImmediately,
                QuizDescription = s.Quiz.Description,
                Category = s.Quiz.Category.Name,
                // Count only the rows visible to the session's pinned quiz version, so results and
                // progress display the question set the player actually got (docs/quiz/quiz-editing.md).
                TotalQuestions = s.Quiz.QuizQuestions.Count(qq =>
                    qq.CreatedInVersion <= s.QuizVersion
                    && (qq.RemovedInVersion == null || qq.RemovedInVersion > s.QuizVersion)),
                // The same version's rows, every one a clip — and at least one (All of nothing is true).
                AllWhatHappensNext = s.Quiz.QuizQuestions.Any(qq =>
                        qq.CreatedInVersion <= s.QuizVersion
                        && (qq.RemovedInVersion == null || qq.RemovedInVersion > s.QuizVersion))
                    && s.Quiz.QuizQuestions
                        .Where(qq =>
                            qq.CreatedInVersion <= s.QuizVersion
                            && (qq.RemovedInVersion == null || qq.RemovedInVersion > s.QuizVersion))
                        .All(qq => qq.Question != null && qq.Question.Type == QuestionType.WhatHappensNext),
                // The live clock, for the "Session In Progress" screen's local replay of the
                // resume catch-up (docs/quiz/session-resume-screen.md). Only an unfinished session
                // has one; a completed session's remaining set is empty by definition, so the
                // whole block collapses to null rather than shipping an empty object everywhere
                // results are fetched.
                //
                // The version predicate is inlined rather than calling QuizQuestion
                // .IsVisibleToVersion: this expression is translated to SQL, and a helper method
                // is not (same reason TotalQuestions above spells it out).
                ResumeState = s.IsCompleted
                    ? null
                    : new SessionResumeStateDto
                    {
                        CurrentQuizQuestionId = s.CurrentQuizQuestionId,
                        CurrentQuestionStartTime = s.CurrentQuestionStartTime,
                        PendingQuestions = s.Quiz.QuizQuestions
                            .Where(qq =>
                                qq.CreatedInVersion <= s.QuizVersion
                                && (qq.RemovedInVersion == null || qq.RemovedInVersion > s.QuizVersion)
                                && !s.UserAnswers.Any(ua => ua.QuizQuestionId == qq.Id))
                            .OrderBy(qq => qq.OrderInQuiz)
                            .Select(qq => new PendingQuestionDto
                            {
                                QuizQuestionId = qq.Id,
                                TimeLimitInSeconds = qq.TimeLimitInSeconds,
                            })
                            .ToList(),
                    },
                UserAnswers = s.UserAnswers
                    .OrderBy(ua => ua.QuizQuestion.OrderInQuiz)
                    .Select(ua => new UserAnswerDto
                    {
                        Id = ua.Id,
                        // Withheld until the session reveals — see the note above ProjectUserAnswer.
                        Status = s.IsCompleted || s.Quiz.ShowFeedbackImmediately
                                 || (ua.Status != AnswerStatus.Correct && ua.Status != AnswerStatus.Incorrect)
                            ? ua.Status
                            : AnswerStatus.Pending,
                        Score = s.IsCompleted || s.Quiz.ShowFeedbackImmediately ? ua.Score : 0,
                        SelectedOptionId = ua.SelectedOptionId,
                        SubmittedAnswer = ua.SubmittedAnswer,
                        QuestionText = ua.QuizQuestion.Question.Text,
                        // A hidden file's URL never goes to a player (docs/media/moderation.md, "Hiding").
                MediaUrl = ua.QuizQuestion.Question.MediaHiddenAt == null ? ua.QuizQuestion.Question.MediaUrl : null,
                MediaCredit = ua.QuizQuestion.Question.MediaHiddenAt == null ? ua.QuizQuestion.Question.MediaCredit : null,
                MediaCreditUrl = ua.QuizQuestion.Question.MediaHiddenAt == null ? ua.QuizQuestion.Question.MediaCreditUrl : null,
                MediaHidden = ua.QuizQuestion.Question.MediaHiddenAt != null,
                QuestionId = ua.QuizQuestion.QuestionId,
                        MediaType =
                            ua.QuizQuestion.Question.MediaType == QuestionMediaType.Image ? "Image" :
                            ua.QuizQuestion.Question.MediaType == QuestionMediaType.Audio ? "Audio" :
                            ua.QuizQuestion.Question.MediaType == QuestionMediaType.Video ? "Video" :
                            "None",
                        QuestionType = ua.QuizQuestion.Question.Type,
                        TimeLimitInSeconds = ua.QuizQuestion.TimeLimitInSeconds,
                        TimeSpentInSeconds = ua.SubmittedTime.HasValue
                            ? (double?)(ua.SubmittedTime.Value - ua.QuestionStartTime).TotalSeconds
                            : null,
                        AnswerOptions = (s.IsCompleted || s.Quiz.ShowFeedbackImmediately) && ua.QuizQuestion.Question is MultipleChoiceQuestion
                            ? ((MultipleChoiceQuestion)ua.QuizQuestion.Question).AnswerOptions
                                .Select(a => new AnswerOptionDTO { ID = a.Id, Text = a.Text, IsCorrect = a.IsCorrect })
                                .ToList()
                            : null,
                        CorrectAnswerBoolean = (s.IsCompleted || s.Quiz.ShowFeedbackImmediately) && ua.QuizQuestion.Question is TrueFalseQuestion
                            ? (bool?)((TrueFalseQuestion)ua.QuizQuestion.Question).CorrectAnswer
                            : null,
                        CorrectAnswerText = (s.IsCompleted || s.Quiz.ShowFeedbackImmediately) && ua.QuizQuestion.Question is TypeTheAnswerQuestion
                            ? ((TypeTheAnswerQuestion)ua.QuizQuestion.Question).CorrectAnswer
                            : null,
                        AcceptableAnswers = (s.IsCompleted || s.Quiz.ShowFeedbackImmediately) && ua.QuizQuestion.Question is TypeTheAnswerQuestion
                            ? ((TypeTheAnswerQuestion)ua.QuizQuestion.Question).AcceptableAnswers
                            : null,
                        // Gives the answer away, so it follows the key.
                        Explanation = s.IsCompleted || s.Quiz.ShowFeedbackImmediately
                            ? ua.QuizQuestion.Question.Explanation
                            : null,
                        StopFrameUrl = ua.QuizQuestion.Question.MediaHiddenAt == null && ua.QuizQuestion.Question is WhatHappensNextQuestion
                            ? ((WhatHappensNextQuestion)ua.QuizQuestion.Question).StopFrameUrl
                            : null,
                        RevealUrl = (s.IsCompleted || s.Quiz.ShowFeedbackImmediately)
                                    && ua.QuizQuestion.Question.MediaHiddenAt == null
                                    && ua.QuizQuestion.Question is WhatHappensNextQuestion
                            ? ((WhatHappensNextQuestion)ua.QuizQuestion.Question).RevealUrl
                            : null,
                    })
                    .ToList()
            };

        public static readonly Expression<Func<QuizSession, QuizSessionSummaryDto>> ProjectSummary =
            s => new QuizSessionSummaryDto
            {
                Id = s.Id,
                QuizId = s.QuizId,
                QuizTitle = s.Quiz.Title,
                // The history list routes a Board play to its own results page and badges it.
                Format = s.Quiz.Format == QuizFormat.Associations ? QuizMappers.FormatNames.Associations : QuizMappers.FormatNames.Classic,
                Category = s.Quiz.Category == null ? string.Empty : s.Quiz.Category.Name,
                ColorPaletteJson = s.Quiz.Category == null ? null : s.Quiz.Category.ColorPaletteJson,
                CategoryIcon = s.Quiz.Category == null ? null : s.Quiz.Category.Icon,
                StartTime = s.StartTime,
                EndTime = s.EndTime,
                TotalScore = s.TotalScore,
                // Pinned-version count — see ProjectSession above / docs/quiz/quiz-editing.md.
                TotalQuestions = s.Quiz.QuizQuestions.Count(qq =>
                    qq.CreatedInVersion <= s.QuizVersion
                    && (qq.RemovedInVersion == null || qq.RemovedInVersion > s.QuizVersion)),
                CorrectAnswers = s.UserAnswers.Count(ua => ua.Status == AnswerStatus.Correct),
                IsCompleted = s.IsCompleted,
                Duration = s.EndTime.HasValue ? (TimeSpan?)(s.EndTime.Value - s.StartTime) : null,
                AbandonmentReason = s.AbandonmentReason,
                AbandonedAt = s.AbandonedAt
            };

        // ── No in-memory twin for ProjectSession, deliberately ───────────────────────────────
        //
        // Compiling one of these expressions turns every navigation it walks from a SQL join into
        // a plain dereference, so an entity loaded without the matching Include chain does not
        // return partial data — it throws NullReferenceException from inside the mapper, several
        // frames away from the query that was actually wrong.
        //
        // ProjectSession is the worst offender: it reaches Quiz.Category.Name and, through every
        // UserAnswer, QuizQuestion.Question and its subtype collections. A `ToDto(this QuizSession)`
        // existed here and had exactly one caller — the two early exits of ResolveAndResumeAsync,
        // whose query includes Quiz and UserAnswers but not Quiz.Category or UserAnswer.QuizQuestion.
        // Pressing "Resume Quiz" on an abandoned session threw there every time, and the same
        // method's third exit was already doing it correctly through the SQL projection.
        // See docs/quiz/quiz-playing-architecture.md and known-issues.md.
        //
        // So: ProjectSession is for `.Select(...)` against IQueryable and nothing else. Anything
        // holding a QuizSession entity and wanting a DTO should re-query by id.
        //
        // ProjectSummary keeps its compiled twin because it reads only Quiz.Title and two counts,
        // and its callers page rows in memory. The lesson is not "never compile one" — it is that
        // the compiled form silently inherits an Include contract nothing checks.
        //
        // ProjectUserAnswer lost its compiled twin on 2026-09-26 for the same reason: its only caller
        // loaded answers without the MultipleChoice options, so every multiple-choice answer came
        // back with `AnswerOptions: []` instead of throwing. It now walks QuizSession → Quiz as well,
        // which a compiled twin would need yet another Include for. Project it in SQL.
        private static readonly Func<QuizSession, QuizSessionSummaryDto> _summary = ProjectSummary.Compile();

        public static List<QuizSessionSummaryDto> ToSummaryDtoList(this IEnumerable<QuizSession> sessions) =>
            sessions.Select(_summary).ToList();

        // QuizQuestion → CurrentQuestionDto (live play). TimeRemainingInSeconds is set by the service.
        /// <param name="sessionId">
        /// Seeds the answer-option shuffle. Options used to be served in insertion order, which is
        /// the order the author (usually a model) wrote them in — and models write the correct
        /// answer first, so 68% of stored questions had it at position 1 and a player could score
        /// by always pressing the top button. Nothing between generation and display reordered
        /// anything.
        ///
        /// <para>Shuffling here rather than at import fixes every question already in the
        /// database, not just the next one. This method is called on every state poll and every
        /// resume, so the order must be a function of the session rather than of the moment: see
        /// <see cref="DeterministicShuffle"/> for why that rules out both Random and
        /// string.GetHashCode.</para>
        /// </param>
        public static CurrentQuestionDto ToCurrentQuestionDto(this QuizQuestion qq, Guid sessionId)
        {
            List<AnswerOptionForQuizPlaying> options = qq.Question switch
            {
                // Per question, not per session: two questions in one session must not share a
                // permutation, or the second one's order is guessable from the first.
                MultipleChoiceQuestion mcq => DeterministicShuffle.By(
                    mcq.AnswerOptions.Select(a => new AnswerOptionForQuizPlaying { ID = a.Id, Text = a.Text }),
                    $"{sessionId}:{qq.Id}",
                    o => o.ID),
                // Deliberately NOT shuffled. True/False is a two-item scale, not a list of
                // candidates: "True" reading second is disorienting rather than fair, and there is
                // no positional advantage to remove — a coin-flip guess is right half the time
                // whichever way round they sit.
                TrueFalseQuestion => new List<AnswerOptionForQuizPlaying>
                {
                    new() { ID = TrueFalseOption.TrueId, Text = TrueFalseOption.TrueText },
                    new() { ID = TrueFalseOption.FalseId, Text = TrueFalseOption.FalseText }
                },
                _ => new List<AnswerOptionForQuizPlaying>()
            };

            return new CurrentQuestionDto
            {
                QuizQuestionId = qq.Id,
                QuestionText = qq.Question.Text,
                // A hidden file's URL never goes to a player; "Show anyway" asks for it signed in
                // (GET /api/media/hidden/question/{id}). docs/media/moderation.md, "Hiding".
                MediaUrl = qq.Question.MediaHiddenAt == null ? qq.Question.MediaUrl : null,
                MediaCredit = qq.Question.MediaHiddenAt == null ? qq.Question.MediaCredit : null,
                MediaCreditUrl = qq.Question.MediaHiddenAt == null ? qq.Question.MediaCreditUrl : null,
                MediaType = qq.Question.MediaType.ToString(),
                MediaHidden = qq.Question.MediaHiddenAt != null,
                QuestionId = qq.QuestionId,
                TimeLimitInSeconds = qq.TimeLimitInSeconds,
                QuestionType = qq.Question.Type.ToString(),
                Options = options,
                AllowMultipleSelections =
                    qq.Question is MultipleChoiceQuestion mcQuestion && mcQuestion.AllowMultipleSelections,
                // The reveal is never here: it shows the answer, and comes with the submitted one.
                StopFrameUrl = qq.Question is WhatHappensNextQuestion w && w.MediaHiddenAt == null ? w.StopFrameUrl : null,
                LeadUpDurationMs = (qq.Question as WhatHappensNextQuestion)?.LeadUpDurationMs,
            };
        }

        // QuizSessionCM → QuizSession (service sets StartTime/state).
        public static QuizSession ToEntity(this QuizSessionCM cm) => new()
        {
            QuizId = cm.QuizId,
            UserId = cm.UserId
        };

        // UserAnswerCM → UserAnswer (service sets Status/Score/timing).
        public static UserAnswer ToEntity(this UserAnswerCM cm) => new()
        {
            SessionId = cm.SessionId,
            QuizQuestionId = cm.QuizQuestionId,
            SelectedOptionId = cm.SelectedOptionId,
            SubmittedAnswer = cm.SubmittedAnswer
        };
    }
}
