using Microsoft.EntityFrameworkCore;
using Moq;
using QuizAPI.Controllers.Questions.Services;
using QuizAPI.Controllers.Questions.Services.AnswerOptions;
using QuizAPI.Models;
using QuizAPI.Repositories;
using QuizAPI.Services.Media;
using QuizAPI.Tests.Moderation;
using Xunit;

namespace QuizAPI.Tests.Questions;

/// <summary>
/// Deleting a question from the bank (docs/quiz/question-bank.md, "Deleting"): refused while it is in
/// a quiz now — and its usage says which — kept for history when only a deleted quiz or an older
/// version points at it, removed when nothing does. Until 2026-12-03 any quiz row at all refused it,
/// deleted quizzes included, with "being used in a quiz".
/// </summary>
public class QuestionDeleteTests
{
    private static readonly Guid Author = ModerationWorld.Author;

    private static async Task<T> WithService<T>(ModerationWorld w, Func<QuestionService, Task<T>> f)
    {
        await using var ctx = w.Context();
        var service = new QuestionService(new QuestionRepository(ctx), Mock.Of<IAnswerOptionService>(), Mock.Of<IMediaAttachmentService>());
        return await f(service);
    }

    private static Task DeleteQuiz(ModerationWorld w, int quizId) => w.With(async c =>
    {
        (await c.Quizzes.IgnoreQueryFilters().SingleAsync(q => q.Id == quizId)).DeletedAt = DateTime.UtcNow;
        return await c.SaveChangesAsync();
    });

    [Fact]
    public async Task In_a_quiz_now_it_is_refused_and_its_usage_names_the_quizzes()
    {
        var w = new ModerationWorld();
        var (ok, message, _) = await WithService(w, s => s.DeleteQuestionAsync(w.QuestionId, Author, canDeleteAny: false));
        Assert.False(ok);
        Assert.Equal("This question is in 2 quizzes. Remove it from them first.", message);

        var usage = await WithService(w, s => s.GetUsageAsync(w.QuestionId, Author, isAdmin: false));
        Assert.Equal(new[] { "Colours", "More colours" }, usage.Quizzes.Select(q => q.Title));
        Assert.All(usage.Quizzes, q => Assert.True(q.IsYours));
        Assert.False(usage.CanDelete);
    }

    [Fact]
    public async Task Only_in_deleted_quizzes_it_is_deleted_from_the_bank_but_kept_for_their_history()
    {
        var w = new ModerationWorld();
        await DeleteQuiz(w, w.QuizId);
        await DeleteQuiz(w, w.OtherQuizId);

        var usage = await WithService(w, s => s.GetUsageAsync(w.QuestionId, Author, isAdmin: false));
        Assert.Empty(usage.Quizzes);
        Assert.Equal(2, usage.DeletedQuizzes);
        Assert.True(usage.CanDelete);
        Assert.True(usage.KeptForHistory);

        var (ok, _, _) = await WithService(w, s => s.DeleteQuestionAsync(w.QuestionId, Author, canDeleteAny: false));
        Assert.True(ok);
        var row = await w.With(c => c.Questions.IgnoreQueryFilters().AsNoTracking().SingleAsync(q => q.Id == w.QuestionId));
        Assert.NotNull(row.DeletedAt); // still there for the results that point at it
        Assert.Null(await WithService(w, s => s.GetQuestionOwnerAsync(w.QuestionId))); // gone from the bank
    }

    [Fact]
    public async Task Dropped_from_a_quiz_in_a_later_version_it_no_longer_counts_as_used()
    {
        var w = new ModerationWorld();
        await w.With(async c =>
        {
            foreach (var qq in c.QuizQuestions.Where(qq => qq.QuestionId == w.QuestionId)) qq.RemovedInVersion = 2;
            return await c.SaveChangesAsync();
        });
        var usage = await WithService(w, s => s.GetUsageAsync(w.QuestionId, Author, isAdmin: false));
        Assert.Equal(2, usage.OlderVersions);
        Assert.True(usage.CanDelete);
    }

    [Fact]
    public async Task Never_in_a_quiz_it_is_removed()
    {
        var w = new ModerationWorld();
        var (ok, _, _) = await WithService(w, s => s.DeleteQuestionAsync(w.StaffQuestionId, ModerationWorld.Staff, canDeleteAny: true));
        Assert.True(ok);
        Assert.False(await w.With(c => c.Questions.IgnoreQueryFilters().AnyAsync(q => q.Id == w.StaffQuestionId)));
    }

    [Fact]
    public async Task Someone_elses_private_quiz_is_counted_not_named()
    {
        var w = new ModerationWorld();
        var stranger = w.Reporters[0];
        await w.With(async c =>
        {
            var quiz = new QuizAPI.Models.Quiz.Quiz { Title = "Secret draft", UserId = stranger, Status = QuizAPI.Models.Quiz.QuizStatus.Draft };
            c.Quizzes.Add(quiz);
            await c.SaveChangesAsync();
            c.QuizQuestions.Add(new QuizAPI.ManyToManyTables.QuizQuestion { QuizId = quiz.Id, QuestionId = w.QuestionId, CreatedInVersion = 1 });
            return await c.SaveChangesAsync();
        });

        var usage = await WithService(w, s => s.GetUsageAsync(w.QuestionId, Author, isAdmin: false));
        Assert.DoesNotContain(usage.Quizzes, q => q.Title == "Secret draft");
        Assert.Equal(1, usage.OtherQuizzes);
        var asAdmin = await WithService(w, s => s.GetUsageAsync(w.QuestionId, ModerationWorld.Staff, isAdmin: true));
        Assert.Contains(asAdmin.Quizzes, q => q.Title == "Secret draft" && q.Author == "reporter0");
    }
}
