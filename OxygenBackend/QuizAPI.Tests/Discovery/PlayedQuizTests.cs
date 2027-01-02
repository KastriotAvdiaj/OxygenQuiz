using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using QuizAPI.Controllers.Quizzes.Services.QuizServices;
using QuizAPI.Data;
using QuizAPI.Filtering;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.Repositories;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Media;
using QuizAPI.Tests.TestSupport;
using Xunit;

namespace QuizAPI.Tests.Discovery;

/// <summary>The catalogue's "Played" badge (docs/quiz/quiz-card.md, "Played and New").</summary>
public class PlayedQuizTests
{
    private static readonly Guid Me = Guid.NewGuid(), Other = Guid.NewGuid();

    private static async Task<List<string>> PlayedTitles(Guid? caller)
    {
        await using var ctx = new ApplicationDbContext(
            new DbContextOptionsBuilder<ApplicationDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options,
            new TestCurrentUserService());
        ctx.Users.Add(new User { Id = Me, Username = "me", ImmutableName = "me", Email = "me@example.com", PasswordHash = "x", ProfileImageUrl = "" });
        var category = new QuestionCategory { Name = "Geography", UserId = Me };
        var language = new QuestionLanguage { Language = "English", UserId = Me };
        var difficulty = new QuestionDifficulty { Level = "Easy", UserId = Me };
        ctx.AddRange(category, language, difficulty);
        await ctx.SaveChangesAsync();

        Quiz Q(string title, params QuizSession[] sessions)
        {
            var quiz = new Quiz
            {
                Title = title, Status = QuizStatus.Public, UserId = Me, Version = 1,
                CategoryId = category.Id, LanguageId = language.Id, DifficultyId = difficulty.ID,
            };
            ctx.Quizzes.Add(quiz);
            ctx.SaveChanges();
            foreach (var s in sessions) { s.QuizId = quiz.Id; ctx.QuizSessions.Add(s); }
            return quiz;
        }
        Q("finished", new QuizSession { UserId = Me, IsCompleted = true });
        Q("finished in a match", new QuizSession { UserId = Me, IsCompleted = true, Mode = QuizSessionMode.Multiplayer });
        Q("left halfway", new QuizSession { UserId = Me, IsCompleted = true, AbandonedAt = DateTime.UtcNow });
        Q("still playing", new QuizSession { UserId = Me });
        Q("finished by someone else", new QuizSession { UserId = Other, IsCompleted = true });
        await ctx.SaveChangesAsync();

        var service = new QuizService(new QuizRepository(ctx), Mock.Of<IQuestionRepository>(),
            NullLogger<QuizService>.Instance, Mock.Of<IMediaAttachmentService>(),
            new TestCurrentUserService { UserId = caller, IsAuthenticated = caller is not null, IsAdmin = false });
        var page = await service.SearchQuizzesAsync(new FilterQuery(), publicOnly: true);
        Assert.Equal(5, page.Items.Count);
        return page.Items.Where(q => q.Played).Select(q => q.Title).OrderBy(t => t).ToList();
    }

    [Fact]
    public async Task Only_quizzes_the_caller_finished_are_played() =>
        Assert.Equal(new[] { "finished", "finished in a match" }, await PlayedTitles(Me));

    [Fact]
    public async Task A_guest_has_played_nothing() => Assert.Empty(await PlayedTitles(null));
}
