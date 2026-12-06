using System.Text.Json;
using Hangfire;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using QuizAPI.Controllers.Quizzes.Services.AnswerGradingServices;
using QuizAPI.Controllers.Quizzes.Services.QuizSessionServices;
using QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.AbandonmentService;
using QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.SubmitAnswerService;
using QuizAPI.Data;
using QuizAPI.DTOs.Quiz;
using QuizAPI.ManyToManyTables;
using QuizAPI.Mapping;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.Tests.TestSupport;
using Xunit;

namespace QuizAPI.Tests.Playing;

/// <summary>
/// Playing a what-happens-next question (docs/quiz/what-happens-next-questions.md, ADR 0048):
/// what the player is sent before they answer — never the reveal — when their clock starts, what
/// comes back with the answer, and when a quiz with one can't be started at all.
///
/// <para>The question's answer is in its video, so the test that matters most is the plain one:
/// nothing the player is served before answering contains the reveal's URL.</para>
/// </summary>
public class WhatHappensNextPlayTests
{
    private const string LeadUp = "https://media.test/videos/lead-up.mp4";
    private const string Reveal = "https://media.test/videos/reveal.mp4";
    private const string StopFrame = "https://media.test/images/frame.webp";
    private const int LeadUpMs = 8_000;

    private static ApplicationDbContext NewContext(string db) =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>()
                .UseInMemoryDatabase(db)
                .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
                .Options,
            new TestCurrentUserService());

    private static WhatHappensNextQuestion Question(bool ready = true) => new()
    {
        Id = 1, Text = "He carries the cake up the stairs. What happens next?", CategoryId = 1, Visibility = QuestionVisibility.Public,
        MediaAssetId = ready ? Guid.NewGuid() : null,
        MediaUrl = ready ? LeadUp : null,
        MediaType = ready ? QuestionMediaType.Video : QuestionMediaType.None,
        RevealUrl = ready ? Reveal : null,
        StopFrameUrl = ready ? StopFrame : null,
        LeadUpDurationMs = ready ? LeadUpMs : null,
        AnswerOptions =
        {
            new AnswerOption { Id = 10, Text = "He trips", IsCorrect = false },
            new AnswerOption { Id = 11, Text = "The dog takes the cake", IsCorrect = true },
            new AnswerOption { Id = 12, Text = "He drops it on purpose", IsCorrect = false },
            new AnswerOption { Id = 13, Text = "The cake slides off", IsCorrect = false },
        },
    };

    /// <summary>A one-question quiz and, unless <paramref name="servedSecondsAgo"/> is null, a
    /// session on it with the question served that long ago — its start stored past the lead-up,
    /// as serving does.</summary>
    private static Guid Seed(string db, bool instantFeedback = true, bool ready = true, double? servedSecondsAgo = 0,
        int timeLimit = 5, bool hidden = false)
    {
        using var ctx = NewContext(db);
        var category = new QuestionCategory { Id = 1, Name = "Funny" };
        var quiz = new Quiz
        {
            Id = 1, Title = "Fails", CategoryId = 1, Category = category, Version = 1,
            ShowFeedbackImmediately = instantFeedback, Format = QuizFormat.Classic, Status = QuizStatus.Public,
        };
        var question = Question(ready);
        if (hidden) question.MediaHiddenAt = DateTime.UtcNow;
        ctx.AddRange(category, quiz, question);
        ctx.Add(new QuizQuestion
        {
            Id = 1, QuizId = 1, Quiz = quiz, QuestionId = 1, Question = question, OrderInQuiz = 1,
            TimeLimitInSeconds = timeLimit, CreatedInVersion = 1,
        });
        if (servedSecondsAgo is not double ago) { ctx.SaveChanges(); return Guid.Empty; }

        var servedAt = DateTime.UtcNow.AddSeconds(-ago);
        var session = new QuizSession
        {
            Id = Guid.NewGuid(), QuizId = 1, Quiz = quiz, UserId = Guid.NewGuid(), StartTime = servedAt, QuizVersion = 1,
            CurrentQuizQuestionId = 1,
            CurrentQuestionStartTime = servedAt + WhatHappensNextRules.PromptLeadIn(question),
        };
        ctx.Add(session);
        ctx.SaveChanges();
        return session.Id;
    }

    private static SubmitAnswerService Submit(ApplicationDbContext ctx) =>
        new(ctx,
            new AnswerGradingService(ctx, new ServiceCollection().BuildServiceProvider().GetRequiredService<IServiceScopeFactory>(),
                NullLogger<AnswerGradingService>.Instance, Mock.Of<IBackgroundJobClient>()),
            NullLogger<SubmitAnswerService>.Instance,
            Options.Create(new QuizSessionOptions()));

    private static async Task<QuizQuestion> Loaded(ApplicationDbContext ctx) =>
        await ctx.QuizQuestions.Include(qq => qq.Question).ThenInclude(q => ((MultipleChoiceQuestion)q).AnswerOptions).SingleAsync();

    // ── Before the answer ────────────────────────────────────────────────────

    [Fact]
    public async Task The_player_is_sent_the_lead_up_and_the_stop_frame_but_never_the_reveal()
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db);
        await using var ctx = NewContext(db);

        var dto = (await Loaded(ctx)).ToCurrentQuestionDto(sessionId);

        Assert.Equal("WhatHappensNext", dto.QuestionType);
        Assert.Equal(LeadUp, dto.MediaUrl);
        Assert.Equal("Video", dto.MediaType);
        Assert.Equal(StopFrame, dto.StopFrameUrl);
        Assert.Equal(LeadUpMs, dto.LeadUpDurationMs);
        Assert.Equal(4, dto.Options.Count);
        Assert.False(dto.AllowMultipleSelections);
        // Not in any field: the whole payload, as the browser receives it.
        Assert.DoesNotContain("reveal", JsonSerializer.Serialize(dto), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Under_a_moderation_cover_neither_the_lead_up_nor_the_frame_is_sent()
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db, hidden: true);
        await using var ctx = NewContext(db);

        var dto = (await Loaded(ctx)).ToCurrentQuestionDto(sessionId);

        Assert.True(dto.MediaHidden);
        Assert.Null(dto.MediaUrl);
        Assert.Null(dto.StopFrameUrl);
    }

    [Fact]
    public void The_clock_waits_for_the_countdown_the_lead_up_and_the_options()
    {
        Assert.Equal(TimeSpan.FromMilliseconds(WhatHappensNextRules.CountdownMs + LeadUpMs + WhatHappensNextRules.SplitAnimationMs),
            WhatHappensNextRules.PromptLeadIn(Question()));
        Assert.Equal(TimeSpan.Zero, WhatHappensNextRules.PromptLeadIn(new MultipleChoiceQuestion()));
    }

    // ── The answer ───────────────────────────────────────────────────────────

    [Fact]
    public async Task Watching_the_lead_up_costs_the_player_none_of_their_time()
    {
        // Served 16 s ago on a 5-second question: a 3 s countdown, 8 s of lead-up and 4.2 s of the
        // options' entrance, so the options have been up for 0.8 s. Without the lead-in this
        // answer would have timed out.
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db, servedSecondsAgo: 16, timeLimit: 5);
        await using var ctx = NewContext(db);

        var result = (await Submit(ctx).SubmitAnswerAsync(new UserAnswerCM
        {
            SessionId = sessionId, QuizQuestionId = 1, SelectedOptionId = 11,
        })).Data!;

        Assert.Equal(AnswerStatus.Correct, result.Status);
        Assert.True(result.ScoreAwarded > 0);
    }

    [Fact]
    public async Task The_answer_brings_the_reveal()
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db, servedSecondsAgo: 10);
        await using var ctx = NewContext(db);

        var result = (await Submit(ctx).SubmitAnswerAsync(new UserAnswerCM
        {
            SessionId = sessionId, QuizQuestionId = 1, SelectedOptionId = 10,
        })).Data!;

        Assert.Equal(AnswerStatus.Incorrect, result.Status);
        Assert.Equal(11, result.CorrectOptionId);
        Assert.Equal(Reveal, result.RevealUrl);
    }

    [Fact]
    public async Task Without_instant_feedback_the_reveal_still_plays_but_the_verdict_is_held()
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db, instantFeedback: false, servedSecondsAgo: 10);
        await using var ctx = NewContext(db);

        var result = (await Submit(ctx).SubmitAnswerAsync(new UserAnswerCM
        {
            SessionId = sessionId, QuizQuestionId = 1, SelectedOptionId = 10,
        })).Data!;

        Assert.Equal(Reveal, result.RevealUrl);
        Assert.Null(result.CorrectOptionId);
    }

    [Fact]
    public async Task A_timeout_brings_the_reveal_too()
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db, servedSecondsAgo: 20);
        await using var ctx = NewContext(db);

        var result = (await Submit(ctx).SubmitAnswerAsync(new UserAnswerCM
        {
            SessionId = sessionId, QuizQuestionId = 1, IsTimedOut = true,
        })).Data!;

        Assert.Equal(AnswerStatus.TimedOut, result.Status);
        Assert.Equal(Reveal, result.RevealUrl);
    }

    [Fact]
    public async Task Under_a_moderation_cover_no_reveal_comes_back()
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db, servedSecondsAgo: 10, hidden: true);
        await using var ctx = NewContext(db);

        var result = (await Submit(ctx).SubmitAnswerAsync(new UserAnswerCM
        {
            SessionId = sessionId, QuizQuestionId = 1, SelectedOptionId = 11,
        })).Data!;

        Assert.Null(result.RevealUrl);
    }

    // ── The review ───────────────────────────────────────────────────────────

    [Theory]
    [InlineData(false, false, false)]
    [InlineData(false, true, true)]
    [InlineData(true, false, true)]
    public async Task The_review_shows_the_reveal_only_once_answers_are_revealed(bool completed, bool instantFeedback, bool revealShown)
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db, instantFeedback: instantFeedback, servedSecondsAgo: 10);
        await using (var ctx = NewContext(db))
            await Submit(ctx).SubmitAnswerAsync(new UserAnswerCM { SessionId = sessionId, QuizQuestionId = 1, SelectedOptionId = 11 });
        await using (var ctx = NewContext(db))
        {
            var s = await ctx.QuizSessions.SingleAsync();
            s.IsCompleted = completed;
            await ctx.SaveChangesAsync();
        }

        await using var read = NewContext(db);
        var answer = await read.UserAnswers.Select(QuizSessionMappers.ProjectUserAnswer).SingleAsync();

        Assert.Equal(StopFrame, answer.StopFrameUrl);
        Assert.Equal(revealShown ? Reveal : null, answer.RevealUrl);
    }

    // ── Starting a quiz ──────────────────────────────────────────────────────

    private static QuizSessionDto ProjectedSession(string db, Guid id)
    {
        using var ctx = NewContext(db);
        return ctx.QuizSessions.Where(s => s.Id == id).Select(QuizSessionMappers.ProjectSession).Single();
    }

    /// <summary>Adds a multiple-choice question to the seeded quiz, in <paramref name="version"/>
    /// and — when <paramref name="removedIn"/> is set — retired again in that one.</summary>
    private static void AddMultipleChoice(string db, int version = 1, int? removedIn = null)
    {
        using var ctx = NewContext(db);
        var question = new MultipleChoiceQuestion { Id = 2, Text = "Which year?", CategoryId = 1, Visibility = QuestionVisibility.Public };
        ctx.Add(question);
        ctx.Add(new QuizQuestion
        {
            Id = 2, QuizId = 1, QuestionId = 2, OrderInQuiz = 2, TimeLimitInSeconds = 10,
            CreatedInVersion = version, RemovedInVersion = removedIn,
        });
        ctx.SaveChanges();
    }

    [Fact]
    public void A_quiz_of_clips_only_is_played_full_screen()
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db);
        Assert.True(ProjectedSession(db, sessionId).AllWhatHappensNext);
    }

    [Fact]
    public void A_quiz_that_mixes_in_another_type_is_not()
    {
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db);
        AddMultipleChoice(db);
        Assert.False(ProjectedSession(db, sessionId).AllWhatHappensNext);
    }

    [Fact]
    public void Only_the_played_version_counts()
    {
        // A question added after the session started, or retired before it, isn't in what it plays.
        var db = Guid.NewGuid().ToString();
        var sessionId = Seed(db);
        AddMultipleChoice(db, version: 2);
        Assert.True(ProjectedSession(db, sessionId).AllWhatHappensNext);
    }

    private static QuizSessionService Sessions(ApplicationDbContext ctx) => new(
        ctx, NullLogger<QuizSessionService>.Instance, new Mock<ISessionAbandonmentService>().Object,
        new Mock<IAnswerGradingService>().Object, new Mock<ISubmitAnswerService>().Object,
        new QuizAPI.Repositories.AssociationGameRepository(ctx));

    [Fact]
    public async Task A_quiz_whose_video_is_still_being_cut_cant_be_started()
    {
        var db = Guid.NewGuid().ToString();
        Seed(db, ready: false, servedSecondsAgo: null);
        await using var ctx = NewContext(db);

        var result = await Sessions(ctx).CreateSessionAsync(new QuizSessionCM { QuizId = 1, UserId = Guid.NewGuid() });

        Assert.False(result.IsSuccess);
        Assert.Contains(WhatHappensNextRules.NotReadyMessage, result.ValidationErrors);
        Assert.Empty(ctx.QuizSessions);
    }

    [Fact]
    public async Task A_quiz_whose_video_is_ready_starts()
    {
        var db = Guid.NewGuid().ToString();
        Seed(db, servedSecondsAgo: null);
        await using var ctx = NewContext(db);

        var result = await Sessions(ctx).CreateSessionAsync(new QuizSessionCM { QuizId = 1, UserId = Guid.NewGuid() });

        Assert.True(result.IsSuccess);
    }

    [Fact]
    public void The_session_deadline_allows_for_the_videos()
    {
        var o = new QuizSessionOptions();
        var plain = SessionTimeouts.ExpectedSeconds([new TimedQuestion(10, false)], false, o);
        var video = SessionTimeouts.ExpectedSeconds([new TimedQuestion(10, false, PlaysVideo: true)], false, o);

        Assert.Equal(SessionTimeouts.VideoAllowanceSeconds, video - plain);
    }
}
