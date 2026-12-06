using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.EntityFrameworkCore;
using QuizAPI.Controllers.Media;
using QuizAPI.Controllers.Questions;
using QuizAPI.Data;
using QuizAPI.Exceptions;
using QuizAPI.Mapping;
using QuizAPI.ManyToManyTables;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.Repositories;
using QuizAPI.Services.Roles;
using QuizAPI.Tests.TestSupport;
using Xunit;

namespace QuizAPI.Tests.Questions;

/// <summary>
/// A what-happens-next question as an author and the bank see it (ADR 0048): what makes one well
/// formed, who may make one, and that being a multiple-choice question in the model never makes
/// it one in the bank, the export or a lobby.
/// </summary>
public class WhatHappensNextQuestionTests
{
    private static ApplicationDbContext NewContext(string db) => new(
        new DbContextOptionsBuilder<ApplicationDbContext>().UseInMemoryDatabase(db).Options,
        new TestCurrentUserService());

    private static (string?, bool)[] Options(params (string? Text, bool Correct)[] o) => o;

    // ── Well formed ──────────────────────────────────────────────────────────

    [Fact]
    public void Four_options_with_one_correct_is_well_formed()
    {
        WhatHappensNextRules.ValidateOptions(Options(("He trips", true), ("He flies", false), ("He sits", false), ("He waves", false)));
    }

    [Theory]
    [InlineData(3, 1, "exactly 4 options")]
    [InlineData(5, 1, "exactly 4 options")]
    [InlineData(4, 0, "Exactly one option")]
    [InlineData(4, 2, "Exactly one option")]
    public void Anything_else_is_refused(int count, int correct, string message)
    {
        var options = Enumerable.Range(0, count).Select(i => ((string?)$"Option {i}", i < correct));

        var ex = Assert.Throws<AppValidationException>(() => WhatHappensNextRules.ValidateOptions(options));
        Assert.Contains(message, ex.Message);
    }

    [Fact]
    public void An_option_without_text_is_refused()
    {
        var ex = Assert.Throws<AppValidationException>(() =>
            WhatHappensNextRules.ValidateOptions(Options(("He trips", true), ("  ", false), ("He sits", false), ("He waves", false))));
        Assert.Contains("needs some text", ex.Message);
    }

    [Fact]
    public void It_is_never_multi_select()
    {
        Assert.False(new WhatHappensNextQuestion().AllowMultipleSelections);
        Assert.Equal(QuestionType.WhatHappensNext, new WhatHappensNextQuestion().Type);
    }

    // ── Who may make one ─────────────────────────────────────────────────────

    [Fact]
    public void Only_admins_superadmins_and_teachers_may_upload_or_cut_a_video()
    {
        var gate = typeof(VideoCutsController).GetCustomAttribute<AuthorizeAttribute>();
        Assert.Equal(RoleRules.VideoQuestionRoles, gate!.Roles);
        Assert.Equal(new[] { "Admin", "SuperAdmin", "Teacher" },
            RoleRules.VideoQuestionRoles.Split(',').OrderBy(r => r, StringComparer.Ordinal));
        Assert.DoesNotContain(typeof(VideoCutsController).GetMethods(),
            m => m.GetCustomAttribute<AllowAnonymousAttribute>() is not null);
    }

    [Fact]
    public void Only_the_same_roles_may_create_or_update_one()
    {
        var writes = typeof(QuestionsController).GetMethods()
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>().Any(a => a.Template?.StartsWith("whathappensnext") == true)
                        && m.GetCustomAttributes<HttpMethodAttribute>().Any(a => a.HttpMethods.Contains("POST") || a.HttpMethods.Contains("PUT")))
            .ToList();

        Assert.Equal(2, writes.Count);
        Assert.All(writes, m => Assert.Equal(RoleRules.VideoQuestionRoles, m.GetCustomAttribute<AuthorizeAttribute>()!.Roles));
    }

    // ── Its own type everywhere a type is listed ─────────────────────────────

    private static void SeedBoth(ApplicationDbContext ctx)
    {
        ctx.Add(new MultipleChoiceQuestion { Id = 1, Text = "Capital of Italy?", Type = QuestionType.MultipleChoice });
        ctx.Add(new WhatHappensNextQuestion { Id = 2, Text = "What happens next?" });
        ctx.SaveChanges();
    }

    [Fact]
    public async Task The_banks_multiple_choice_list_doesnt_include_it()
    {
        var db = Guid.NewGuid().ToString();
        await using (var seed = NewContext(db)) SeedBoth(seed);
        await using var ctx = NewContext(db);
        var repo = new QuestionRepository(ctx);

        Assert.Equal([1], await repo.QueryMultipleChoice().Select(q => q.Id).ToListAsync());
        Assert.Equal([2], await repo.QueryWhatHappensNext().Select(q => q.Id).ToListAsync());
        // The multiple-choice editor can't load it for update either.
        Assert.Null(await repo.GetMultipleChoiceForUpdateAsync(2, ownerId: null));
    }

    [Fact]
    public async Task Its_dto_says_what_it_is()
    {
        var db = Guid.NewGuid().ToString();
        await using (var seed = NewContext(db)) SeedBoth(seed);
        await using var ctx = NewContext(db);

        var dto = (await ctx.Questions.SingleAsync(q => q.Id == 2)).ToDto();

        var whn = Assert.IsType<QuizAPI.DTOs.Question.WhatHappensNextQuestionDTO>(dto);
        Assert.Equal("WhatHappensNext", whn.Type);
        // No cut attached and none loaded: it reads as still processing, never as ready.
        Assert.Equal("Processing", whn.VideoStatus);
    }

    [Fact]
    public async Task A_quiz_with_one_is_solo_only_and_a_video_still_being_cut_blocks_publishing()
    {
        var db = Guid.NewGuid().ToString();
        await using (var seed = NewContext(db))
        {
            SeedBoth(seed);
            var quiz = new Quiz { Id = 1, Title = "Fails", Version = 1, Format = QuizFormat.Classic };
            seed.Add(quiz);
            seed.Add(new QuizQuestion { Id = 1, QuizId = 1, QuestionId = 1, OrderInQuiz = 1, CreatedInVersion = 1 });
            seed.Add(new QuizQuestion { Id = 2, QuizId = 1, QuestionId = 2, OrderInQuiz = 2, CreatedInVersion = 1 });
            seed.SaveChanges();
        }
        await using var ctx = NewContext(db);
        var quizzes = new QuizRepository(ctx);

        Assert.True(await quizzes.HasWhatHappensNextAsync(1));
        Assert.True(await quizzes.AnyVideoNotReadyAsync([1, 2]));
        Assert.True(await quizzes.AnyVideoNotReadyInQuizAsync(1));
        Assert.False(await quizzes.AnyVideoNotReadyAsync([1]));
    }
}
