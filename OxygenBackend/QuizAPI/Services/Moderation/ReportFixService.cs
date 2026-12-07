using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.DTOs.Moderation;
using QuizAPI.Exceptions;
using QuizAPI.Models.Moderation;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Audit;

namespace QuizAPI.Services.Moderation
{
    public interface IReportFixService
    {
        /// <summary>
        /// What needs fixing among these questions — and, with <paramref name="quizId"/>, among the
        /// questions in that quiz and on the quiz itself. A moderator sees all of it; the quiz's owner
        /// everything in their quiz; anyone else only their own questions.
        /// </summary>
        Task<List<NeedsFixingDTO>> ListAsync(Guid userId, bool isModerator, int? quizId,
            IReadOnlyCollection<int> questionIds, CancellationToken ct = default);

        /// <summary>Marks a question or quiz fixed — its author, or a moderator — and releases any
        /// quiz whose hold no longer has a reason.</summary>
        Task<MarkFixedResultDTO> MarkFixedAsync(Guid userId, bool isModerator, MarkFixedCM cm, CancellationToken ct = default);

        /// <summary>Undoes a <see cref="MarkFixedAsync"/> made by mistake — within
        /// <see cref="ReportFixService.UndoWindow"/>: the reports need fixing again and a quiz it
        /// released is held again, exactly as before.</summary>
        Task<int> UndoFixedAsync(Guid userId, bool isModerator, UndoFixedCM cm, CancellationToken ct = default);
    }

    /// <summary>
    /// The step after a moderator upholds a report: the content still has the problem until someone
    /// changes it. An upheld report <b>needs fixing</b> until its author (or a moderator) edits the
    /// question or quiz and marks it fixed — and a quiz held for it comes back by itself once nothing
    /// in it needs fixing. docs/media/moderation.md §4, "Needs fixing".
    ///
    /// Its own service, apart from <see cref="ModerationService"/> (moderators only) and
    /// <see cref="ContentReportService"/> (reporting): authors and moderators both use it.
    /// </summary>
    public sealed class ReportFixService(
        IModerationRepository repo,
        INotificationService notifications,
        IAuditService audit,
        TimeProvider clock) : IReportFixService
    {
        /// <summary>How long a mistaken <i>Mark as fixed</i> can be taken back — the toast's Undo,
        /// with room for a slow click. After that, a new report starts it again.</summary>
        public static readonly TimeSpan UndoWindow = TimeSpan.FromMinutes(10);

        // Whole milliseconds: the database keeps microseconds and .NET 100 ns ticks, and the undo
        // finds its reports by this exact time.
        private DateTime Now()
        {
            var now = clock.GetUtcNow().UtcDateTime;
            return new DateTime(now.Ticks - now.Ticks % TimeSpan.TicksPerMillisecond, DateTimeKind.Utc);
        }
        public async Task<List<NeedsFixingDTO>> ListAsync(Guid userId, bool isModerator, int? quizId,
            IReadOnlyCollection<int> questionIds, CancellationToken ct = default)
        {
            var ids = questionIds.ToHashSet();
            var ownsQuiz = false;
            if (quizId is int zid)
            {
                var quiz = await repo.GetQuizAsync(zid, ct);
                // Someone else's quiz is the same 404 as one that doesn't exist.
                if (quiz is null || (!isModerator && quiz.UserId != userId)) throw new NotFoundException("Quiz not found.");
                ownsQuiz = true;
                ids.UnionWith(await repo.GetLiveQuestionIdsAsync(zid, ct));
            }

            var reports = await repo.ListNeedsFixingAsync(ids, quizId, ct);
            // Outside their own quiz, an author sees flags on their own questions only.
            if (!isModerator && !ownsQuiz)
                reports = reports.Where(r => r.Question?.UserId == userId).ToList();

            return reports
                .GroupBy(r => (r.QuestionId, QuizId: r.QuestionId is null ? r.QuizId : null))
                .Select(g =>
                {
                    var first = g.First();
                    var authorId = first.Question?.UserId ?? first.Quiz?.UserId;
                    return new NeedsFixingDTO
                    {
                        QuestionId = g.Key.QuestionId,
                        QuizId = g.Key.QuizId,
                        Title = first.Question?.Text ?? first.Quiz?.Title ?? string.Empty,
                        Reasons = g.GroupBy(r => r.Reason).OrderByDescending(x => x.Count()).Select(x => x.Key.ToString()).ToList(),
                        // A wrong answer's correction, an "other" explanation — never a harmful report's text.
                        Details = g.Where(r => r.Reason is ReportReason.WrongAnswer or ReportReason.Other && r.Details is not null)
                            .Select(r => r.Details!).Distinct().ToList(),
                        ModeratorNotes = g.Select(r => r.ResolutionNote).OfType<string>().Distinct().ToList(),
                        UpheldAt = g.Max(r => r.ResolvedAt) ?? g.Max(r => r.CreatedAt),
                        CanMarkFixed = isModerator || authorId == userId,
                    };
                })
                .OrderByDescending(d => d.QuizId is not null) // the quiz itself first
                .ThenByDescending(d => d.UpheldAt)
                .ToList();
        }

        public async Task<MarkFixedResultDTO> MarkFixedAsync(Guid userId, bool isModerator, MarkFixedCM cm, CancellationToken ct = default)
        {
            List<Models.Quiz.Quiz> affected;
            string targetType, targetId;
            if (cm.QuestionId is int qid)
            {
                var q = await repo.GetQuestionAsync(qid, ct);
                if (q is null || (!isModerator && q.UserId != userId)) throw new NotFoundException("Question not found.");
                affected = await repo.GetQuizzesWithLiveQuestionAsync(qid, ct);
                (targetType, targetId) = ("Question", qid.ToString());
            }
            else if (cm.QuizId is int zid)
            {
                var z = await repo.GetQuizAsync(zid, ct);
                if (z is null || (!isModerator && z.UserId != userId)) throw new NotFoundException("Quiz not found.");
                affected = new() { z };
                (targetType, targetId) = ("Quiz", zid.ToString());
            }
            else throw new AppValidationException("Say which question or quiz you fixed.");

            var reports = await repo.GetNeedsFixingAsync(cm.QuestionId, cm.QuestionId is null ? cm.QuizId : null, ct);
            if (reports.Count == 0) throw new ConflictException("There's nothing upheld on it to mark fixed.");

            var now = Now();
            foreach (var r in reports)
            {
                r.FixedAt = now;
                r.FixedById = userId;
            }
            await repo.SaveChangesAsync(ct);
            await audit.LogAsync("moderation.reports.fixed", targetType, targetId,
                newValue: new { reports = reports.Count }, userId: userId, ct: ct);

            // A quiz held for these reports comes back once nothing against it is left — unless it was
            // held again after the last uphold, which is a moderator's own decision to keep it held.
            var released = new List<int>();
            foreach (var quiz in affected.Where(z => z.ModerationHeldAt is not null))
            {
                if (await repo.HasOutstandingAsync(quiz.Id, ct)) continue;
                var lastUpheld = await repo.LastUpheldAtAsync(quiz.Id, ct);
                if (lastUpheld is null || quiz.ModerationHeldAt > lastUpheld) continue;

                quiz.FixReleasedHoldAt = quiz.ModerationHeldAt; // for an undo
                quiz.ModerationHeldAt = null;
                released.Add(quiz.Id);
            }
            if (released.Count > 0)
            {
                await repo.SaveChangesAsync(ct);
                foreach (var quiz in affected.Where(z => released.Contains(z.Id)))
                {
                    await audit.LogAsync("moderation.quiz.release-fixed", "Quiz", quiz.Id.ToString(), userId: userId, ct: ct);
                    await notifications.CreateAsync(quiz.UserId, "report", "Your quiz is back",
                        $"Everything reported in \"{ContentReportService.Shorten(quiz.Title)}\" is fixed, so it's no longer under review.", ct);
                }
            }

            return new MarkFixedResultDTO { Fixed = reports.Count, ReleasedQuizIds = released, FixedAt = now };
        }

        public async Task<int> UndoFixedAsync(Guid userId, bool isModerator, UndoFixedCM cm, CancellationToken ct = default)
        {
            var fixedAt = DateTime.SpecifyKind(cm.FixedAt, DateTimeKind.Utc);
            if (clock.GetUtcNow().UtcDateTime - fixedAt > UndoWindow)
                throw new ConflictException("That was too long ago to undo — if it isn't fixed, it can be reported again.");

            List<Models.Quiz.Quiz> affected;
            if (cm.QuestionId is int qid)
            {
                var q = await repo.GetQuestionAsync(qid, ct);
                if (q is null || (!isModerator && q.UserId != userId)) throw new NotFoundException("Question not found.");
                affected = await repo.GetQuizzesWithLiveQuestionAsync(qid, ct);
            }
            else if (cm.QuizId is int zid)
            {
                var z = await repo.GetQuizAsync(zid, ct);
                if (z is null || (!isModerator && z.UserId != userId)) throw new NotFoundException("Quiz not found.");
                affected = new() { z };
            }
            else throw new AppValidationException("Say which question or quiz to undo.");

            // Only that act's reports — the same moment, and the caller's own unless a moderator.
            var reports = (await repo.GetFixedAtAsync(cm.QuestionId, cm.QuestionId is null ? cm.QuizId : null, fixedAt, ct))
                .Where(r => isModerator || r.FixedById == userId).ToList();
            if (reports.Count == 0) throw new ConflictException("There's nothing to undo.");
            foreach (var r in reports)
            {
                r.FixedAt = null;
                r.FixedById = null;
            }

            // A quiz that fix released goes back on hold, at the time it was held — unless a
            // moderator has held or released it since (which clears FixReleasedHoldAt).
            foreach (var quiz in affected.Where(z => z.ModerationHeldAt is null && z.FixReleasedHoldAt is not null))
            {
                quiz.ModerationHeldAt = quiz.FixReleasedHoldAt;
                quiz.FixReleasedHoldAt = null;
            }
            await repo.SaveChangesAsync(ct);
            await audit.LogAsync("moderation.reports.unfixed", cm.QuestionId is not null ? "Question" : "Quiz",
                (cm.QuestionId ?? cm.QuizId)!.Value.ToString(), newValue: new { reports = reports.Count }, userId: userId, ct: ct);
            return reports.Count;
        }
    }
}
