using Microsoft.EntityFrameworkCore;
using QuizAPI.Controllers.Questions.Services;
using QuizAPI.DTOs.Moderation;
using QuizAPI.Exceptions;
using QuizAPI.Filtering;
using QuizAPI.Models;
using QuizAPI.Services.Moderation;
using Xunit;

namespace QuizAPI.Tests.Moderation;

/// <summary>
/// "Needs fixing": an upheld report stays against its question or quiz until its author (or a
/// moderator) marks it fixed, and a quiz held for it comes back once nothing in it needs fixing.
/// docs/media/moderation.md §4.
/// </summary>
public class ReportFixTests
{
    private static readonly Guid Author = ModerationWorld.Author;
    private static readonly Guid Staff = ModerationWorld.Staff;

    private static Task Uphold(ModerationWorld w, int? questionId = null, int? quizId = null, bool hold = false, string? note = null) =>
        w.With(c => w.Moderation(c).ResolveAsync(Staff, new ResolveReportsCM
        {
            QuestionId = questionId, QuizId = quizId, Outcome = "Upheld", HoldQuiz = hold, Note = note,
        }));

    private static Task<List<NeedsFixingDTO>> List(ModerationWorld w, Guid caller, int? quizId = null, int[]? questionIds = null, bool moderator = false) =>
        w.With(c => w.Fixes(c).ListAsync(caller, moderator, quizId, questionIds ?? Array.Empty<int>()));

    private static Task<MarkFixedResultDTO> MarkFixed(ModerationWorld w, Guid caller, int? questionId = null, int? quizId = null, bool moderator = false) =>
        w.With(c => w.Fixes(c).MarkFixedAsync(caller, moderator, new MarkFixedCM { QuestionId = questionId, QuizId = quizId }));

    [Fact]
    public async Task An_upheld_report_shows_on_the_owners_quiz_with_what_to_fix_but_not_who_said_it()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "WrongAnswer", w.QuestionId, details: "The sky is blue.");
        await w.Report(w.Reporters[1], "Offensive", w.QuestionId, details: "rude words");
        await Uphold(w, w.QuestionId, note: "Answer and wording both need changing.");

        var item = Assert.Single(await List(w, Author, quizId: w.QuizId));
        Assert.Equal(w.QuestionId, item.QuestionId);
        Assert.Null(item.QuizId);
        Assert.Equal(new[] { "WrongAnswer", "Offensive" }.OrderBy(x => x), item.Reasons.OrderBy(x => x));
        Assert.Equal(new[] { "The sky is blue." }, item.Details); // a harmful report's text stays with moderators
        Assert.Equal(new[] { "Answer and wording both need changing." }, item.ModeratorNotes);
        Assert.True(item.CanMarkFixed);
    }

    [Fact]
    public async Task Open_or_rejected_reports_dont_need_fixing()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Spam", w.QuestionId);
        Assert.Empty(await List(w, Author, quizId: w.QuizId)); // open: still a moderator's call
        await w.With(c => w.Moderation(c).ResolveAsync(Staff, new ResolveReportsCM { QuestionId = w.QuestionId, Outcome = "Rejected" }));
        Assert.Empty(await List(w, Author, quizId: w.QuizId));
    }

    [Fact]
    public async Task Someone_elses_quiz_is_a_404_and_their_questions_arent_listed()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Spam", w.QuestionId);
        await Uphold(w, w.QuestionId);

        await Assert.ThrowsAsync<NotFoundException>(() => List(w, w.Reporters[0], quizId: w.QuizId));
        Assert.Empty(await List(w, w.Reporters[0], questionIds: new[] { w.QuestionId }));
        Assert.Single(await List(w, Staff, questionIds: new[] { w.QuestionId }, moderator: true));
    }

    [Fact]
    public async Task Marking_it_fixed_clears_it_and_only_its_author_or_a_moderator_may()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Spam", w.QuestionId);
        await Uphold(w, w.QuestionId);

        await Assert.ThrowsAsync<NotFoundException>(() => MarkFixed(w, w.Reporters[0], w.QuestionId));
        var result = await MarkFixed(w, Author, w.QuestionId);

        Assert.Equal(1, result.Fixed);
        Assert.Empty(await List(w, Author, quizId: w.QuizId));
        var report = await w.With(c => c.ContentReports.AsNoTracking().SingleAsync());
        Assert.Equal(Author, report.FixedById);
        Assert.NotNull(report.FixedAt);
        await Assert.ThrowsAsync<ConflictException>(() => MarkFixed(w, Author, w.QuestionId)); // nothing left
    }

    [Fact]
    public async Task A_quiz_held_for_it_comes_back_once_fixed_and_its_owner_is_told()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Offensive", w.QuestionId);
        await Uphold(w, w.QuestionId, hold: true); // holds both quizzes the question is in
        Assert.NotNull((await w.Quiz(w.QuizId)).ModerationHeldAt);

        w.Clock.Advance(3600);
        var result = await MarkFixed(w, Author, w.QuestionId);

        Assert.Equal(new[] { w.QuizId, w.OtherQuizId }.OrderBy(x => x), result.ReleasedQuizIds.OrderBy(x => x));
        Assert.Null((await w.Quiz(w.QuizId)).ModerationHeldAt);
        Assert.Null((await w.Quiz(w.OtherQuizId)).ModerationHeldAt);
        Assert.Contains(w.Sent, s => s.UserId == Author && s.Title == "Your quiz is back");
    }

    [Fact]
    public async Task A_quiz_stays_held_while_anything_else_in_it_needs_fixing()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Offensive", w.QuestionId);
        await w.Report(w.Reporters[1], "Offensive", quizId: w.QuizId);
        await Uphold(w, w.QuestionId, hold: true);
        await Uphold(w, quizId: w.QuizId, hold: true);

        var result = await MarkFixed(w, Author, w.QuestionId);
        Assert.DoesNotContain(w.QuizId, result.ReleasedQuizIds); // its own report still stands
        Assert.Contains(w.OtherQuizId, result.ReleasedQuizIds);   // the other quiz had only the question

        result = await MarkFixed(w, Author, quizId: w.QuizId);
        Assert.Equal(new[] { w.QuizId }, result.ReleasedQuizIds);
    }

    [Fact]
    public async Task An_open_harmful_report_keeps_the_hold()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Spam", w.QuestionId);
        await Uphold(w, w.QuestionId, hold: true);
        await w.Report(w.Reporters[1], "Offensive", w.QuestionId); // reported again since

        var result = await MarkFixed(w, Author, w.QuestionId);
        Assert.Empty(result.ReleasedQuizIds);
        Assert.NotNull((await w.Quiz(w.QuizId)).ModerationHeldAt);
    }

    [Fact]
    public async Task A_hold_a_moderator_placed_after_the_uphold_is_theirs_to_lift()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Spam", w.QuestionId);
        await Uphold(w, w.QuestionId); // no hold
        w.Clock.Advance(3600);
        await w.With(async c => { await w.Moderation(c).SetQuizHeldAsync(Staff, w.QuizId, held: true); return 0; });

        var result = await MarkFixed(w, Author, w.QuestionId);
        Assert.Empty(result.ReleasedQuizIds);
        Assert.NotNull((await w.Quiz(w.QuizId)).ModerationHeldAt);
    }

    // ── Undo ───────────────────────────────────────────────────────────────────────────

    private static Task<int> Undo(ModerationWorld w, Guid caller, DateTime fixedAt, int? questionId = null, int? quizId = null, bool moderator = false) =>
        w.With(c => w.Fixes(c).UndoFixedAsync(caller, moderator, new UndoFixedCM { QuestionId = questionId, QuizId = quizId, FixedAt = fixedAt }));

    [Fact]
    public async Task Undo_puts_it_back_as_it_was_flag_and_hold_at_its_old_time()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Offensive", w.QuestionId);
        await Uphold(w, w.QuestionId, hold: true);
        var heldAt = (await w.Quiz(w.QuizId)).ModerationHeldAt;
        w.Clock.Advance(60);
        var fixedResult = await MarkFixed(w, Author, w.QuestionId);
        Assert.Contains(w.QuizId, fixedResult.ReleasedQuizIds);

        w.Clock.Advance(5);
        Assert.Equal(1, await Undo(w, Author, fixedResult.FixedAt, w.QuestionId));

        Assert.Single(await List(w, Author, quizId: w.QuizId));
        // The old hold time, not a new one — or the release rule would read it as a moderator's later hold.
        Assert.Equal(heldAt, (await w.Quiz(w.QuizId)).ModerationHeldAt);
        Assert.Equal(heldAt, (await w.Quiz(w.OtherQuizId)).ModerationHeldAt);

        // …and it can be marked fixed again, releasing them again.
        Assert.Equal(2, (await MarkFixed(w, Author, w.QuestionId)).ReleasedQuizIds.Count);
    }

    [Fact]
    public async Task Undo_is_the_fixers_and_only_for_a_few_minutes()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Spam", w.QuestionId);
        await Uphold(w, w.QuestionId);
        var fixedAt = (await MarkFixed(w, Author, w.QuestionId)).FixedAt;

        await Assert.ThrowsAsync<NotFoundException>(() => Undo(w, w.Reporters[0], fixedAt, w.QuestionId));
        await Assert.ThrowsAsync<ConflictException>(() => Undo(w, Author, fixedAt.AddSeconds(1), w.QuestionId)); // not that act

        w.Clock.Advance(ReportFixService.UndoWindow.TotalSeconds + 1);
        await Assert.ThrowsAsync<ConflictException>(() => Undo(w, Author, fixedAt, w.QuestionId));
        Assert.Empty(await List(w, Author, quizId: w.QuizId)); // still fixed
    }

    [Fact]
    public async Task The_author_cant_undo_a_moderators_fix()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Spam", w.QuestionId);
        await Uphold(w, w.QuestionId);
        var fixedAt = (await MarkFixed(w, Staff, w.QuestionId, moderator: true)).FixedAt;

        await Assert.ThrowsAsync<ConflictException>(() => Undo(w, Author, fixedAt, w.QuestionId));
        Assert.Equal(1, await Undo(w, Staff, fixedAt, w.QuestionId, moderator: true));
    }

    [Fact]
    public async Task Undo_doesnt_override_a_moderator_who_has_since_held_or_released_the_quiz()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Offensive", w.QuestionId);
        await Uphold(w, w.QuestionId, hold: true);
        var fixedAt = (await MarkFixed(w, Author, w.QuestionId)).FixedAt;
        // A moderator holds it and releases it again meanwhile — their call stands.
        await w.With(async c => { await w.Moderation(c).SetQuizHeldAsync(Staff, w.QuizId, held: true); return 0; });
        await w.With(async c => { await w.Moderation(c).SetQuizHeldAsync(Staff, w.QuizId, held: false); return 0; });

        await Undo(w, Author, fixedAt, w.QuestionId);
        Assert.Null((await w.Quiz(w.QuizId)).ModerationHeldAt);
        Assert.NotNull((await w.Quiz(w.OtherQuizId)).ModerationHeldAt); // untouched by the moderator: restored
    }

    // ── The question bank's filter ─────────────────────────────────────────────────────────

    // The search's own two steps, on the database: the clamp a non-admin gets, then the filter.
    // (QuestionService.SearchTypedAsync runs exactly these; its projection needs the relational
    // provider, so the in-memory one stops short of it.)
    private static async Task<List<int>> SearchNeedsFixing(ModerationWorld w, Guid? ownOrPublicFor, bool publicOnly = false)
    {
        await using var ctx = w.Context();
        var query = new FilterQuery { Filter = { "needsFixing:eq:true" } };
        var source = QuestionService.ClampNeedsFixing(
            ctx.Set<TrueFalseQuestion>().IgnoreQueryFilters().AsQueryable(), query, ownOrPublicFor, publicOnly);
        source = FilterEngine.Apply(source, query, QuizAPI.Controllers.Questions.QuestionFilterFields.For<TrueFalseQuestion>());
        return await source.Select(q => q.Id).ToListAsync();
    }

    [Fact]
    public async Task The_filter_finds_questions_that_need_fixing_and_nobody_learns_it_about_anyone_elses()
    {
        var w = new ModerationWorld();
        await w.Report(w.Reporters[0], "Spam", w.QuestionId);
        await w.Report(w.Reporters[0], "Spam", w.StaffQuestionId);
        await Uphold(w, w.QuestionId);
        await Uphold(w, w.StaffQuestionId);
        await w.With(async c =>
        {
            (await c.Questions.IgnoreQueryFilters().SingleAsync(q => q.Id == w.StaffQuestionId)).Visibility = QuestionVisibility.Public;
            return await c.SaveChangesAsync();
        });

        Assert.Equal(new[] { w.QuestionId, w.StaffQuestionId }.OrderBy(x => x), (await SearchNeedsFixing(w, ownOrPublicFor: null)).OrderBy(x => x)); // admin
        Assert.Equal(new[] { w.QuestionId }, await SearchNeedsFixing(w, ownOrPublicFor: Author)); // not the staff's Public one
        Assert.Empty(await SearchNeedsFixing(w, ownOrPublicFor: null, publicOnly: true));

        await MarkFixed(w, Author, w.QuestionId);
        Assert.Empty(await SearchNeedsFixing(w, ownOrPublicFor: Author));
    }
}
