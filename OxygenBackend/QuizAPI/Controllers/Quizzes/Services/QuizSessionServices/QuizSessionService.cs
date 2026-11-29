using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using QuizAPI.Common;
using QuizAPI.Data;
using QuizAPI.DTOs.Quiz;
using QuizAPI.Mapping;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.ManyToManyTables;
using QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.AbandonmentService;
using QuizAPI.Controllers.Quizzes.Services.AnswerGradingServices;
using QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.SubmitAnswerService;
using QuizAPI.Filtering;

namespace QuizAPI.Controllers.Quizzes.Services.QuizSessionServices
{
    public class QuizSessionService : IQuizSessionService
    {
        /// <summary>Page-size bounds for the history endpoint (mirrors <c>PaginationParams</c>).</summary>
        public const int DefaultHistoryPageSize = 20;
        public const int MaxHistoryPageSize = 50;

        private readonly ApplicationDbContext _context;
        private readonly ILogger<QuizSessionService> _logger;
        private readonly ISessionAbandonmentService _abandonmentService;
        private readonly IAnswerGradingService _gradingService;
        private readonly ISubmitAnswerService _submitAnswerService;
        private readonly QuizAPI.Repositories.Interfaces.IAssociationGameRepository _associationGames;

        public QuizSessionService(
            ApplicationDbContext context,
            ILogger<QuizSessionService> logger,
            ISessionAbandonmentService abandonmentService,
            IAnswerGradingService gradingService,
            ISubmitAnswerService submitAnswerService,
            QuizAPI.Repositories.Interfaces.IAssociationGameRepository associationGames
            )
        {
            _associationGames = associationGames;
            _context = context;
            _logger = logger;
            _abandonmentService = abandonmentService;
            _gradingService = gradingService;
            _submitAnswerService = submitAnswerService;
        }

        #region Live Quiz Flow

        public async Task<Result<QuizStateDto>> GetCurrentStateAsync(Guid sessionId)
        {
            try
            {
                var session = await _context.QuizSessions
                    .AsNoTracking()
                    .Include(s => s.CurrentQuizQuestion)
                        .ThenInclude(qq => qq!.Question)
                    .FirstOrDefaultAsync(s => s.Id == sessionId);

                if (session == null)
                {
                    return Result<QuizStateDto>.ValidationFailure("Session not found.");
                }

                // Check for abandonment first
                if (await _abandonmentService.IsSessionAbandonedAsync(session))
                {
                    // Mark as abandoned and return completed state.
                    // App-clock timestamp (see GetNextQuestionAsync) so EndTime/AbandonedAt stay
                    // consistent with the app-clock StartTime when durations are computed.
                    var abandonedAt = DateTime.UtcNow;
                    await _context.QuizSessions
                    .Where(s => s.Id == sessionId)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(x => x.IsCompleted, true)
                        .SetProperty(x => x.EndTime, abandonedAt)
                        .SetProperty(x => x.CurrentQuizQuestionId, (int?)null)
                        .SetProperty(x => x.CurrentQuestionStartTime, (DateTime?)null)
                        .SetProperty(x => x.AbandonmentReason, AbandonmentReason.Timeout) // NEW
                        .SetProperty(x => x.AbandonedAt, abandonedAt));

                    return Result<QuizStateDto>.Success(new QuizStateDto { Status = LiveQuizStatus.Completed });
                }

                // Load additional data for current question if needed
                if (session.CurrentQuizQuestion?.Question is MultipleChoiceQuestion)
                {
                    await _context.Entry(session.CurrentQuizQuestion.Question)
                        .Collection(q => ((MultipleChoiceQuestion)q).AnswerOptions)
                        .LoadAsync();
                }

                var stateDto = new QuizStateDto();

                if (session.IsCompleted)
                {
                    stateDto.Status = LiveQuizStatus.Completed;
                    return Result<QuizStateDto>.Success(stateDto);
                }

                if (session.CurrentQuizQuestionId != null && session.CurrentQuestionStartTime.HasValue)
                {
                    stateDto.Status = LiveQuizStatus.InProgress;
                    var activeQuestionDto = session.CurrentQuizQuestion?.ToCurrentQuestionDto(sessionId);

                    // Clamped below the limit: a what-happens-next question's start lies in the
                    // future while its lead-up plays.
                    var timeTaken = DateTime.UtcNow - session.CurrentQuestionStartTime.Value;
                    var timeRemaining = activeQuestionDto.TimeLimitInSeconds - (int)timeTaken.TotalSeconds;
                    activeQuestionDto.TimeRemainingInSeconds = Math.Clamp(timeRemaining, 0, activeQuestionDto.TimeLimitInSeconds);

                    stateDto.ActiveQuestion = activeQuestionDto;
                    return Result<QuizStateDto>.Success(stateDto);
                }

                stateDto.Status = LiveQuizStatus.BetweenQuestions;
                return Result<QuizStateDto>.Success(stateDto);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting current state for session {SessionId}", sessionId);
                return Result<QuizStateDto>.Failure("An error occurred while fetching the session state.");
            }
        }

        // Re-name to StartNextQuestionAsync, or AdvanceToNextQuestionAsync, since the name GetNextQuestionAsync is misleading
        // Using transaction = not wrong in this method, but a bit redundant.
        public async Task<Result<CurrentQuestionDto>> GetNextQuestionAsync(Guid sessionId)
        {
            if (sessionId == Guid.Empty)
                return Result<CurrentQuestionDto>.ValidationFailure("Invalid session ID.");
            try
            {
                _logger.LogInformation("Getting next question for session {SessionId}", sessionId);

                var session = await _context.QuizSessions
                    .Include(s => s.Quiz)
                        .ThenInclude(q => q.QuizQuestions)
                    .Include(s => s.UserAnswers)
                    .FirstOrDefaultAsync(s => s.Id == sessionId);

                if (session == null)
                {
                    return Result<CurrentQuestionDto>.ValidationFailure("Session not found.");
                }

                if (session.IsCompleted)
                {
                    return Result<CurrentQuestionDto>.ValidationFailure("This quiz session is already completed.");
                }

                // Only a Classic quiz has questions to serve (QuizFormatGuard).
                if (session.Quiz.Format != QuizFormat.Classic)
                    return Result<CurrentQuestionDto>.ValidationFailure(QuizFormatGuard.NotClassicMessage(session.Quiz.Format));

                var answeredQuestionIds = session.UserAnswers.Select(ua => ua.QuizQuestionId).ToHashSet();
                // Only rows visible to the session's pinned quiz version: an edit made after this
                // session started must not add, remove or reconfigure the player's questions.
                var remaining = session.Quiz.QuizQuestions
                    .Where(qq => qq.IsVisibleToVersion(session.QuizVersion))
                    .Where(qq => !answeredQuestionIds.Contains(qq.Id));

                // Quiz.ShuffleQuestions had been a column, a DTO field, a mapped property and a
                // checkbox in the create-quiz form since the initial migration, and nothing had
                // ever read it — ticking it did nothing at all. It reorders here.
                //
                // Seeded by session, so the permutation is the same on every call: this method
                // re-derives the sequence each time rather than storing it, and a player who
                // refreshes between questions must not get a reshuffled remainder (which could
                // hand them the same question twice, or skip one entirely, depending on what was
                // already answered).
                var nextQuizQuestion = session.Quiz.ShuffleQuestions
                    ? DeterministicShuffle.By(remaining, session.Id.ToString(), qq => qq.Id).FirstOrDefault()
                    : remaining.OrderBy(qq => qq.OrderInQuiz).FirstOrDefault();

                if (nextQuizQuestion == null)
                {
                    return Result<CurrentQuestionDto>.ValidationFailure("No more questions available.");
                }

                // Atomic update with race condition protection.
                // Capture the start time in C# first: a bare `DateTime.UtcNow` inside ExecuteUpdate
                // is translated to the DATABASE clock (SQL now()), whereas SubmittedTime is stamped
                // with the APP clock. Any drift between the two (e.g. a containerised DB whose clock
                // runs ahead) then makes a fast answer record a NEGATIVE elapsed time. Using one
                // captured app-clock value keeps both timestamps on the same clock.
                //
                // A what-happens-next question's clock starts after its lead-up has played and the
                // screen has split (WhatHappensNextRules.PromptLeadIn), so its start is stored that
                // far ahead and every elapsed-time sum below stays as it is.
                var questionStartedAt = DateTime.UtcNow + await PromptLeadInAsync(nextQuizQuestion.QuestionId);
                var updatedRows = await _context.QuizSessions
                    .Where(s => s.Id == sessionId && s.CurrentQuizQuestionId == null && !s.IsCompleted)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(x => x.CurrentQuizQuestionId, nextQuizQuestion.Id)
                        .SetProperty(x => x.CurrentQuestionStartTime, questionStartedAt));

                if (updatedRows == 0)
                {
                    return Result<CurrentQuestionDto>.ValidationFailure("An answer for the current question is still pending.");
                }

                var fullQuestionForMapping = await _context.QuizQuestions
                    .Include(qq => qq.Question)
                    .FirstAsync(qq => qq.Id == nextQuizQuestion.Id);

                if (fullQuestionForMapping.Question is MultipleChoiceQuestion)
                {
                    await _context.Entry(fullQuestionForMapping.Question)
                        .Collection(q => ((MultipleChoiceQuestion)q).AnswerOptions)
                        .LoadAsync();
                }

                var questionDto = fullQuestionForMapping.ToCurrentQuestionDto(sessionId);
                questionDto.TimeRemainingInSeconds = questionDto.TimeLimitInSeconds;

                return Result<CurrentQuestionDto>.Success(questionDto);
            }
            catch (Exception ex)
            {
                // Log the exception TYPE as structured data, not just the message. The flat
                // version of this line cost days on the "AI quizzes are unplayable for guests"
                // bug: the real fault was a NullReferenceException from a query-filtered
                // navigation (see the QuestionBase filter in ApplicationDbContext), and the log
                // said only "Error getting next question". A NullReferenceException here almost
                // always means `Question` came back null because the caller can't see it — check
                // visibility before you check the data.
                _logger.LogError(ex,
                    "Error getting next question for session {SessionId} ({ExceptionType}): {ExceptionMessage}",
                    sessionId, ex.GetType().Name, ex.Message);
                return Result<CurrentQuestionDto>.Failure("An error occurred while fetching the next question.");
            }
        }

        public async Task<Result<InstantFeedbackAnswerResultDto>> SubmitAnswerAsync(UserAnswerCM model)
        {
            // Delegated to the dedicated SubmitAnswerService — the single source of truth for the
            // submit / grade / persist flow. An inline copy used to live (and actually run) here in
            // parallel with the service; the two were reconciled (True/False normalisation on every
            // path, the client IsTimedOut flag honoured, multi-select correct-option ids surfaced)
            // and the inline version removed so there is only one implementation to maintain.
            return await _submitAnswerService.SubmitAnswerAsync(model);
        }


        #endregion

        #region Session Management

        /// <summary>
        /// Whether <paramref name="userId"/> may start a session for <paramref name="quiz"/>. The rule
        /// lives in <see cref="QuizPlayAccess"/>, shared with Associations play.
        /// </summary>
        private static bool IsPlayAuthorized(Quiz quiz, Guid userId, string? shareToken) =>
            QuizPlayAccess.IsPlayAuthorized(quiz, userId, shareToken);

        public async Task<Result<QuizSessionDto>> CreateSessionAsync(QuizSessionCM model)
        {
            try
            {
                using var transaction = await _context.Database.BeginTransactionAsync();

                // Status is authorized explicitly below (Quiz has no visibility query filter — ADR
                // 0019); soft-deleted quizzes are excluded explicitly because IgnoreQueryFilters()
                // also switches off the soft-delete filter. Same failure message whether the quiz is
                // missing or simply not accessible, so ids/tokens can't be probed for existence.
                var quiz = await _context.Quizzes
                    .AsNoTracking()
                    .IgnoreQueryFilters()
                    .FirstOrDefaultAsync(q => q.Id == model.QuizId && q.DeletedAt == null);

                if (quiz == null || !IsPlayAuthorized(quiz, model.UserId, model.ShareToken))
                    return Result<QuizSessionDto>.ValidationFailure("Quiz not found or not available.");

                // After authorization, so the format of a quiz the caller may not see isn't revealed.
                if (quiz.Format != QuizFormat.Classic)
                    return Result<QuizSessionDto>.ValidationFailure(QuizFormatGuard.NotClassicMessage(quiz.Format));

                if (await VideosNotReadyMessageAsync(quiz.Id, quiz.Version) is { } notReady)
                    return Result<QuizSessionDto>.ValidationFailure(notReady);

                // Use the existing method (now with fixed logic)
                var existingActiveSession = await _abandonmentService.GetActiveSessionForUserAsync(model.UserId, model.QuizId);

                if (existingActiveSession != null)
                {
                    await transaction.CommitAsync();

                    var timeSinceLastActivity = existingActiveSession.CurrentQuestionStartTime.HasValue
                        ? DateTime.UtcNow - existingActiveSession.CurrentQuestionStartTime.Value
                        : DateTime.UtcNow - existingActiveSession.StartTime;

                    var existingSessionDto = await GetSessionDtoAsync(existingActiveSession.Id);

                    return Result<QuizSessionDto>.ValidationFailure(
                        $"You have an active session for this quiz (started {timeSinceLastActivity.TotalMinutes:F1} minutes ago). " +
                        "Please either continue your existing session or abandon it to start fresh.",
                        existingSessionDto);
                }

                // No existing session, create new one
                var session = model.ToEntity();
                session.Id = Guid.NewGuid();
                // Pin the session to the quiz version it starts on (docs/quiz/quiz-editing.md): the
                // session is only ever served QuizQuestion rows visible to this version, so a
                // concurrent edit by the owner can't change the game mid-flight.
                session.QuizVersion = quiz.Version;
                session.StartTime = DateTime.UtcNow;
                session.TotalScore = 0;
                session.IsCompleted = false;
                session.CurrentQuizQuestionId = null;
                session.CurrentQuestionStartTime = null;

                _context.QuizSessions.Add(session);
                await _context.SaveChangesAsync();
                await transaction.CommitAsync();

                var sessionDto = await GetSessionDtoAsync(session.Id);
                return Result<QuizSessionDto>.Success(sessionDto!);
            }
            catch (DbUpdateException ex) when (ex.InnerException?.Message.Contains("IX_QuizSessions_ActiveUserQuiz") == true)
            {
                return Result<QuizSessionDto>.ValidationFailure("A session for this quiz is already in progress.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating quiz session for user {UserId} and quiz {QuizId}", model.UserId, model.QuizId);
                return Result<QuizSessionDto>.Failure("Failed to create quiz session.");
            }
        }



        /// <summary>
        /// Creates a session for the shared guest account (see docs/auth/guest-play.md). Deliberately
        /// skips the "you already have an active session" check that real accounts get — every
        /// guest shares the same UserId, so that check would (wrongly) treat one guest's in-progress
        /// quiz as blocking a completely different guest from starting one.
        /// </summary>
        public async Task<Result<QuizSessionDto>> CreateGuestSessionAsync(int quizId)
        {
            try
            {
                // Guests can only play fully public quizzes — there's no account or token to
                // authorize Unlisted/Draft access.
                var quiz = await _context.Quizzes
                    .AsNoTracking()
                    .FirstOrDefaultAsync(q => q.Id == quizId && q.Status == QuizStatus.Public
                        && q.ModerationHeldAt == null); // a held quiz can't be played (moderation.md)

                if (quiz == null)
                    return Result<QuizSessionDto>.ValidationFailure("Quiz not found or not available.");

                if (quiz.Format != QuizFormat.Classic)
                    return Result<QuizSessionDto>.ValidationFailure(QuizFormatGuard.NotClassicMessage(quiz.Format));

                if (await VideosNotReadyMessageAsync(quiz.Id, quiz.Version) is { } notReady)
                    return Result<QuizSessionDto>.ValidationFailure(notReady);

                var session = new QuizSession
                {
                    Id = Guid.NewGuid(),
                    QuizId = quizId,
                    UserId = QuizAPI.Services.GuestAccount.Id,
                    StartTime = DateTime.UtcNow,
                    TotalScore = 0,
                    IsCompleted = false,
                    IsGuestSession = true,
                    // Same version pinning as regular sessions (docs/quiz/quiz-editing.md).
                    QuizVersion = quiz.Version,
                };

                _context.QuizSessions.Add(session);
                await _context.SaveChangesAsync();

                var sessionDto = await GetSessionDtoAsync(session.Id);
                return Result<QuizSessionDto>.Success(sessionDto!);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating guest quiz session for quiz {QuizId}", quizId);
                return Result<QuizSessionDto>.Failure("Failed to create quiz session.");
            }
        }

        public async Task<bool> IsGuestSessionAsync(Guid sessionId)
        {
            return await _context.QuizSessions
                .AsNoTracking()
                .Where(s => s.Id == sessionId)
                .Select(s => s.IsGuestSession)
                .FirstOrDefaultAsync();
        }

        /// <summary>
        /// Permanently deletes a guest session and its answers right after the guest has viewed
        /// their results — nothing about a guest attempt is meant to outlive that page view.
        /// Refuses to touch a session that isn't flagged as a guest session.
        /// </summary>
        public async Task<Result> DiscardGuestSessionAsync(Guid sessionId)
        {
            try
            {
                var session = await _context.QuizSessions
                    .FirstOrDefaultAsync(s => s.Id == sessionId && s.IsGuestSession);

                if (session == null)
                    return Result.ValidationFailure("Guest session not found.");

                // An Associations game first — its player row restricts the session's deletion so
                // that the game and its moves can't outlive a guest (docs/quiz/associations.md, "Guests").
                await _associationGames.DeleteGamesOfSessionsAsync(new[] { sessionId });

                var answers = _context.UserAnswers.Where(a => a.SessionId == sessionId);
                _context.UserAnswers.RemoveRange(answers);
                _context.QuizSessions.Remove(session);
                await _context.SaveChangesAsync();

                return Result.Success();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error discarding guest session {SessionId}", sessionId);
                return Result.Failure("Failed to discard guest session.");
            }
        }

        public async Task<Result<QuizSessionDto>> AbandonAndCreateNewSessionAsync(Guid existingSessionId, QuizSessionCM model)
        {
            try
            {
                using var transaction = await _context.Database.BeginTransactionAsync();

                // First, abandon the existing session
                var existingSession = await _context.QuizSessions
                    .FirstOrDefaultAsync(s => s.Id == existingSessionId && s.UserId == model.UserId);

                if (existingSession == null)
                    return Result<QuizSessionDto>.ValidationFailure("Existing session not found or doesn't belong to you.");

                // An already-finished session is not an obstacle to starting a new one — it is the
                // normal state of the thing being replaced.
                //
                // This used to return a validation failure, which made "Start Fresh" fail for
                // exactly the person who needed it most: someone coming back to a quiz they had
                // left long enough for it to be abandoned. The old session was already in the
                // state this method was trying to put it in, and the request was refused on that
                // basis. Abandoning is now a no-op when it has already happened, and the method
                // gets on with its actual job — creating the new session.
                if (!existingSession.IsCompleted)
                {
                    existingSession.IsCompleted = true;
                    existingSession.EndTime = DateTime.UtcNow;
                    existingSession.CurrentQuizQuestionId = null;
                    existingSession.CurrentQuestionStartTime = null;
                    existingSession.AbandonmentReason = AbandonmentReason.UserInitiated;
                    existingSession.AbandonedAt = DateTime.UtcNow;
                }

                // Create new session (re-authorize the same way CreateSessionAsync does).
                var quiz = await _context.Quizzes
                    .AsNoTracking()
                    .IgnoreQueryFilters()
                    .FirstOrDefaultAsync(q => q.Id == model.QuizId && q.DeletedAt == null);

                if (quiz == null || !IsPlayAuthorized(quiz, model.UserId, model.ShareToken))
                    return Result<QuizSessionDto>.ValidationFailure("Quiz not found or not available.");

                if (quiz.Format != QuizFormat.Classic)
                    return Result<QuizSessionDto>.ValidationFailure(QuizFormatGuard.NotClassicMessage(quiz.Format));

                if (await VideosNotReadyMessageAsync(quiz.Id, quiz.Version) is { } notReady)
                    return Result<QuizSessionDto>.ValidationFailure(notReady);

                var newSession = model.ToEntity();
                newSession.Id = Guid.NewGuid();
                newSession.StartTime = DateTime.UtcNow;
                newSession.TotalScore = 0;
                newSession.IsCompleted = false;
                newSession.CurrentQuizQuestionId = null;
                newSession.CurrentQuestionStartTime = null;
                newSession.AbandonmentReason = null; // NEW - ensure new session is clean
                newSession.AbandonedAt = null; // NEW

                _context.QuizSessions.Add(newSession);
                await _context.SaveChangesAsync();
                await transaction.CommitAsync();

                var sessionDto = await GetSessionDtoAsync(newSession.Id);
                return Result<QuizSessionDto>.Success(sessionDto!);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error abandoning session {ExistingSessionId} and creating new session for user {UserId}",
                    existingSessionId, model.UserId);
                return Result<QuizSessionDto>.Failure("Failed to abandon existing session and create new one.");
            }
        }

        public async Task<Result<QuizSessionDto>> ResumeSessionAsync(Guid sessionId, Guid userId)
        {
            try
            {
                var session = await _context.QuizSessions
                    .FirstOrDefaultAsync(s => s.Id == sessionId && s.UserId == userId && !s.IsCompleted);

                if (session == null)
                    return Result<QuizSessionDto>.ValidationFailure("Session not found or already completed.");

                // Check if session was abandoned due to inactivity
                if (await _abandonmentService.IsSessionAbandonedAsync(session))
                {
                    return Result<QuizSessionDto>.ValidationFailure("This session has been abandoned due to inactivity.");
                }

                var sessionDto = await GetSessionDtoAsync(sessionId);
                return Result<QuizSessionDto>.Success(sessionDto!);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error resuming session {SessionId} for user {UserId}", sessionId, userId);
                return Result<QuizSessionDto>.Failure("Failed to resume session.");
            }
        }

        /// <summary>
        /// Resolves a session's state by auto-timing-out any expired questions,
        /// then returns the correct question for the user to resume on.
        /// This is the "mathematical catch-up" — no background timers needed.
        /// </summary>
        public Task<Result<ResumeResultDto>> ResolveAndResumeAsync(Guid sessionId, Guid userId) =>
            ResolveAndResumeCoreAsync(sessionId, userId);

        /// <summary>
        /// The same catch-up for a guest session, which has no user to match on: the session must be
        /// flagged <c>IsGuestSession</c> instead. This is what lets a guest who refreshed or lost their
        /// connection carry on with the one session their free try was spent on at its start
        /// (docs/auth/guest-play.md).
        /// </summary>
        public Task<Result<ResumeResultDto>> ResolveAndResumeGuestAsync(Guid sessionId) =>
            ResolveAndResumeCoreAsync(sessionId, userId: null);

        /// <param name="userId">The owner to match, or null for a guest session.</param>
        private async Task<Result<ResumeResultDto>> ResolveAndResumeCoreAsync(Guid sessionId, Guid? userId)
        {
            try
            {
                var session = await _context.QuizSessions
                    .Include(s => s.Quiz)
                        .ThenInclude(q => q.QuizQuestions)
                            .ThenInclude(qq => qq.Question)
                    .Include(s => s.UserAnswers)
                    .FirstOrDefaultAsync(s => s.Id == sessionId
                        && (userId == null ? s.IsGuestSession : s.UserId == userId));

                if (session == null)
                    return Result<ResumeResultDto>.ValidationFailure("Session not found.");

                // The catch-up walk below is Classic arithmetic over QuizQuestion rows (QuizFormatGuard).
                if (session.Quiz.Format != QuizFormat.Classic)
                    return Result<ResumeResultDto>.ValidationFailure(QuizFormatGuard.NotClassicMessage(session.Quiz.Format));

                // A match cannot be resumed, and everything below this line assumes otherwise.
                //
                // "Where was I?" has no answer for a game that ran on a shared clock with other
                // people in the room: the catch-up walk would mark every question the player did
                // not answer as expired and hand them the next one — resuming them into a match
                // that has ended, alone, against questions nobody else is still playing.
                //
                // A FINISHED match session is still a fair question, and gets the answer any
                // finished session gets: their results. The per-player session is exactly what
                // /quiz/results/:sessionId renders, which is why multiplayer needed no results page
                // of its own (docs/quiz/multiplayer.md §7).
                if (session.Mode == QuizSessionMode.Multiplayer)
                {
                    return session.IsCompleted
                        ? Result<ResumeResultDto>.Success(
                            await BuildCompletedResultAsync(session, sessionId))
                        : Result<ResumeResultDto>.ValidationFailure(
                            "A multiplayer match can't be resumed.");
                }

                // An already-finished session is an ANSWER, not a failure.
                //
                // This filtered on `!s.IsCompleted` in the query, so a session that had already
                // been marked abandoned came back null and resume returned a validation failure —
                // the caller had asked "where am I in this quiz?" and got told the quiz did not
                // exist. Returning the completed result instead lets the client do the one useful
                // thing: send the player to their results.
                //
                // This is now the common case rather than a rarity: the abandonment sweep marks
                // stale sessions on a timer, so a player who leaves and comes back later hits a
                // session that is already completed rather than one this call gets to abandon
                // itself on the next line.
                if (session.IsCompleted)
                    return Result<ResumeResultDto>.Success(await BuildCompletedResultAsync(session, sessionId));

                if (await _abandonmentService.IsSessionAbandonedAsync(session))
                {
                    await MarkSessionAbandoned(session, AbandonmentReason.Timeout);
                    return Result<ResumeResultDto>.Success(
                        await BuildCompletedResultAsync(session, sessionId));
                }

                var answeredIds = session.UserAnswers.Select(ua => ua.QuizQuestionId).ToHashSet();
                // Pinned-version view of the quiz — see GetNextQuestionAsync / docs/quiz/quiz-editing.md.
                var unansweredQuestions = session.Quiz.QuizQuestions
                    .Where(qq => qq.IsVisibleToVersion(session.QuizVersion))
                    .Where(qq => !answeredIds.Contains(qq.Id))
                    .OrderBy(qq => qq.OrderInQuiz)
                    .ToList();

                // If no unanswered questions remain, the quiz is already done
                if (!unansweredQuestions.Any())
                {
                    await CompleteSession(session);
                    return Result<ResumeResultDto>.Success(
                        await BuildCompletedResultAsync(session, sessionId));
                }

                var skippedCount = 0;

                // --- Step 1: Handle the currently active question (if any) ---
                double overflowSeconds = 0;

                if (session.CurrentQuizQuestionId != null && session.CurrentQuestionStartTime.HasValue)
                {
                    var currentQuestion = unansweredQuestions
                        .FirstOrDefault(qq => qq.Id == session.CurrentQuizQuestionId);

                    if (currentQuestion != null)
                    {
                        var elapsed = (DateTime.UtcNow - session.CurrentQuestionStartTime.Value).TotalSeconds;
                        var timeLimit = currentQuestion.TimeLimitInSeconds;

                        if (elapsed <= timeLimit)
                        {
                            // User came back in time — resume this question
                            return await BuildResumeOnCurrentQuestion(
                                session, sessionId, currentQuestion, answeredIds.Count, elapsed);
                        }

                        // Time expired — auto-mark as timed out
                        CreateTimedOutAnswer(session, currentQuestion);
                        skippedCount++;
                        overflowSeconds = elapsed - timeLimit;

                        // Remove from unanswered list since we just handled it
                        unansweredQuestions = unansweredQuestions
                            .Where(qq => qq.Id != currentQuestion.Id)
                            .ToList();
                    }

                    // Clear the active question tracking
                    session.CurrentQuizQuestionId = null;
                    session.CurrentQuestionStartTime = null;
                }

                // --- Step 2: Walk through remaining questions, timing out any that would have expired ---
                foreach (var question in unansweredQuestions.ToList())
                {
                    if (overflowSeconds >= question.TimeLimitInSeconds)
                    {
                        // This question's entire time window has passed
                        CreateTimedOutAnswer(session, question);
                        skippedCount++;
                        overflowSeconds -= question.TimeLimitInSeconds;
                        unansweredQuestions.Remove(question);
                    }
                    else
                    {
                        // This is the question the user should resume on
                        var timeRemaining = question.TimeLimitInSeconds - (int)overflowSeconds;

                        await _context.SaveChangesAsync();

                        return await BuildResumeOnNewQuestion(
                            session, sessionId, question, answeredIds.Count + skippedCount, timeRemaining, skippedCount);
                    }
                }

                // --- Step 3: All questions timed out — complete the quiz ---
                await _context.SaveChangesAsync();
                await CompleteSession(session);

                var completedSessionDto = await GetSessionDtoAsync(sessionId);
                return Result<ResumeResultDto>.Success(new ResumeResultDto
                {
                    Session = completedSessionDto!,
                    IsQuizComplete = true,
                    SkippedCount = skippedCount,
                    QuestionNumber = answeredIds.Count + skippedCount,
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error resolving and resuming session {SessionId} for user {UserId}",
                    sessionId, userId);
                return Result<ResumeResultDto>.Failure("Failed to resume session.");
            }
        }

        /// <summary>
        /// Why the quiz can't be played yet, or null: one of its what-happens-next questions has no
        /// video attached — still being cut, or failed. Checked when a session starts, so a player
        /// never reaches a question with nothing to play (docs/quiz/what-happens-next-questions.md).
        /// </summary>
        private async Task<string?> VideosNotReadyMessageAsync(int quizId, int quizVersion)
        {
            var waiting = await _context.QuizQuestions
                .IgnoreQueryFilters()
                .Where(qq => qq.QuizId == quizId
                    && qq.CreatedInVersion <= quizVersion
                    && (qq.RemovedInVersion == null || qq.RemovedInVersion > quizVersion)
                    && qq.Question.Type == QuestionType.WhatHappensNext
                    && qq.Question.MediaAssetId == null)
                .AnyAsync();
            return waiting ? WhatHappensNextRules.NotReadyMessage : null;
        }

        /// <summary>How far ahead of now a question's clock starts — zero but for a
        /// what-happens-next question, whose lead-up and split are not the player's time.</summary>
        private async Task<TimeSpan> PromptLeadInAsync(int questionId)
        {
            var leadUpMs = await _context.WhatHappensNextQuestions
                .IgnoreQueryFilters()
                .Where(q => q.Id == questionId)
                .Select(q => q.LeadUpDurationMs)
                .FirstOrDefaultAsync();
            return WhatHappensNextRules.PromptLeadIn(leadUpMs);
        }

                #region Resume Helpers

        /// <summary>
        /// Creates a UserAnswer record with TimedOut status for a question that expired while the user was away.
        /// </summary>
        private void CreateTimedOutAnswer(QuizSession session, QuizQuestion question)
        {
            var timedOutAnswer = new UserAnswer
            {
                SessionId = session.Id,
                QuizQuestionId = question.Id,
                Status = AnswerStatus.TimedOut,
                Score = 0,
                QuestionStartTime = session.CurrentQuestionStartTime ?? DateTime.UtcNow,
                SubmittedTime = null,
                SelectedOptionId = null,
                SubmittedAnswer = null,
            };

            _context.UserAnswers.Add(timedOutAnswer);

            _logger.LogInformation(
                "Auto-timed-out question {QuestionId} for session {SessionId}",
                question.Id, session.Id);
        }

        /// <summary>
        /// User came back while the current question is still active — resume it with reduced time.
        /// </summary>
        private async Task<Result<ResumeResultDto>> BuildResumeOnCurrentQuestion(
            QuizSession session, Guid sessionId, QuizQuestion question, int answeredCount, double elapsed)
        {
            await LoadQuestionDetails(question);
            var questionDto = question.ToCurrentQuestionDto(sessionId);
            questionDto.TimeRemainingInSeconds = Math.Clamp(question.TimeLimitInSeconds - (int)elapsed, 0, question.TimeLimitInSeconds);

            var sessionDto = await GetSessionDtoAsync(sessionId);
            return Result<ResumeResultDto>.Success(new ResumeResultDto
            {
                Session = sessionDto!,
                ActiveQuestion = questionDto,
                QuestionNumber = answeredCount + 1,
                IsQuizComplete = false,
                SkippedCount = 0,
            });
        }

        /// <summary>
        /// The current question timed out and we've landed on a new one — set it as active with adjusted time.
        /// </summary>
        private async Task<Result<ResumeResultDto>> BuildResumeOnNewQuestion(
            QuizSession session, Guid sessionId, QuizQuestion question, int answeredCount, int timeRemaining, int skippedCount)
        {
            // Set this question as the current active question
            session.CurrentQuizQuestionId = question.Id;
            session.CurrentQuestionStartTime = DateTime.UtcNow + await PromptLeadInAsync(question.QuestionId);
            await _context.SaveChangesAsync();

            await LoadQuestionDetails(question);
            var questionDto = question.ToCurrentQuestionDto(sessionId);
            questionDto.TimeRemainingInSeconds = timeRemaining;

            var sessionDto = await GetSessionDtoAsync(sessionId);
            return Result<ResumeResultDto>.Success(new ResumeResultDto
            {
                Session = sessionDto!,
                ActiveQuestion = questionDto,
                QuestionNumber = answeredCount + 1,
                IsQuizComplete = false,
                SkippedCount = skippedCount,
            });
        }

        /// <summary>
        /// Loads answer options for multiple-choice questions (needed for mapping to DTOs).
        /// </summary>
        private async Task LoadQuestionDetails(QuizQuestion quizQuestion)
        {
            if (quizQuestion.Question is MultipleChoiceQuestion)
            {
                await _context.Entry(quizQuestion.Question)
                    .Collection(q => ((MultipleChoiceQuestion)q).AnswerOptions)
                    .LoadAsync();
            }
        }

        private async Task CompleteSession(QuizSession session)
        {
            session.IsCompleted = true;
            session.EndTime = DateTime.UtcNow;
            session.CurrentQuizQuestionId = null;
            session.CurrentQuestionStartTime = null;
            await _context.SaveChangesAsync();
        }

        private async Task MarkSessionAbandoned(QuizSession session, AbandonmentReason reason)
        {
            session.IsCompleted = true;
            session.EndTime = DateTime.UtcNow;
            session.CurrentQuizQuestionId = null;
            session.CurrentQuestionStartTime = null;
            session.AbandonmentReason = reason;
            session.AbandonedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
        }

        /// <summary>
        /// The "nothing left to resume" reply, shared by the two early exits of
        /// <see cref="ResolveAndResumeAsync"/>.
        ///
        /// <para><b>It re-queries rather than mapping the entity it already holds</b>, and that is
        /// the whole point of the method. It used to call <c>session.ToDto()</c> — the compiled
        /// in-memory twin of <c>QuizSessionMappers.ProjectSession</c> — on an entity loaded with
        /// Quiz and UserAnswers but not <c>Quiz.Category</c> or <c>UserAnswer.QuizQuestion</c>,
        /// both of which that projection walks. In SQL they are joins; in memory they are null,
        /// so every abandoned-session resume threw NullReferenceException from inside the mapper,
        /// after <c>MarkSessionAbandoned</c> had already committed. The third exit of the same
        /// method was doing it correctly through the SQL projection all along.</para>
        ///
        /// <para>The compiled twin has since been deleted (see <c>Mapping/EntityMappers.cs</c>),
        /// so this shape is now the only one available — but the extra round trip is deliberate,
        /// not a consolation: an Include contract that only a projection knows about is not
        /// something the next caller can be expected to reconstruct.</para>
        /// </summary>
        private async Task<ResumeResultDto> BuildCompletedResultAsync(QuizSession session, Guid sessionId)
        {
            var sessionDto = await GetSessionDtoAsync(sessionId);

            return new ResumeResultDto
            {
                Session = sessionDto!,
                IsQuizComplete = true,
                SkippedCount = 0,
                QuestionNumber = session.UserAnswers?.Count ?? 0,
            };
        }

        #endregion

        public async Task<Result<QuizSessionDto>> GetSessionAsync(Guid sessionId)
        {
            try
            {
                // The one read that feeds the "Session In Progress" screen, so the one read that
                // pays for the abandonment deadline.
                var sessionDto = await GetSessionDtoAsync(sessionId, includeAbandonmentDeadline: true);
                return sessionDto != null
                    ? Result<QuizSessionDto>.Success(sessionDto)
                    : Result<QuizSessionDto>.ValidationFailure("Quiz session not found.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving session {SessionId}", sessionId);
                return Result<QuizSessionDto>.Failure("Failed to retrieve session.");
            }
        }

        public async Task<Guid?> GetSessionOwnerAsync(Guid sessionId)
        {
            // Returns null when the session doesn't exist; the caller treats "not found" and
            // "not yours" identically (404) so a real user's session id can't be probed.
            return await _context.QuizSessions
                .AsNoTracking()
                .Where(s => s.Id == sessionId)
                .Select(s => (Guid?)s.UserId)
                .FirstOrDefaultAsync();
        }

        /// <inheritdoc />
        public async Task<bool> IsMatchPeerAsync(Guid sessionId, Guid userId)
        {
            // Two conditions, deliberately in one query so neither can be applied without the
            // other: the target session belongs to a match, and the caller has a session in that
            // same match. A single-player session has a null MatchId and so matches nothing here —
            // this can never widen access to solo play.
            return await _context.QuizSessions.AsNoTracking().AnyAsync(target =>
                target.Id == sessionId &&
                target.MatchId != null &&
                _context.QuizSessions.Any(mine =>
                    mine.MatchId == target.MatchId && mine.UserId == userId));
        }

        /// <inheritdoc />
        public async Task<Result<List<MatchPlayerDto>>> GetMatchPlayersAsync(Guid sessionId)
        {
            var match = await _context.QuizSessions.AsNoTracking()
                .Where(s => s.Id == sessionId)
                .Select(s => new { s.MatchId })
                .FirstOrDefaultAsync();

            if (match is null)
                return Result<List<MatchPlayerDto>>.ValidationFailure("Quiz session not found.");

            // Not an error: the caller asks this of every results page it renders, and most of them
            // are single player. An empty list means "no tabs to draw".
            if (match.MatchId is null)
                return Result<List<MatchPlayerDto>>.Success(new List<MatchPlayerDto>());

            var winnerUserId = await _context.Matches.AsNoTracking()
                .Where(m => m.Id == match.MatchId)
                .Select(m => m.WinnerUserId)
                .FirstOrDefaultAsync();

            var players = await _context.QuizSessions.AsNoTracking()
                .Where(s => s.MatchId == match.MatchId)
                .Select(s => new MatchPlayerDto
                {
                    SessionId = s.Id,
                    UserId = s.UserId,
                    Username = s.User.Username,
                    ProfileImageUrl = s.User.ProfileImageUrl,
                    TotalScore = s.TotalScore,
                    CorrectAnswers = s.UserAnswers.Count(a => a.Status == AnswerStatus.Correct),
                    // NotAnswered means the round happened without them; TimedOut means they were
                    // there and said nothing. Only the first is "left".
                    LeftEarly = s.UserAnswers.Any(a => a.Status == AnswerStatus.NotAnswered),
                    IsWinner = winnerUserId != null && s.UserId == winnerUserId,
                })
                .ToListAsync();

            // Same order the final scoreboard used — score, then correct count, then name — so the
            // tabs read in the order the players last saw themselves in.
            return Result<List<MatchPlayerDto>>.Success(players
                .OrderByDescending(p => p.TotalScore)
                .ThenByDescending(p => p.CorrectAnswers)
                .ThenBy(p => p.Username)
                .ToList());
        }

        public async Task<Result<PagedResponse<QuizSessionSummaryDto>>> GetUserSessionsAsync(
            Guid userId, FilterQuery query)
        {
            try
            {
                // FilterQuery caps at 100 for every list; history keeps its tighter cap.
                query.PageSize = Math.Min(query.PageSize, MaxHistoryPageSize);

                // Project straight to the summary DTO in SQL (QuizSessionMappers.ProjectSummary) so the
                // question/answer counts are computed by the database. The previous implementation
                // Include()d every question and answer of every quiz the user ever played just to
                // count them in memory — the cost grew with total play history on each profile view.
                // Guest sessions are excluded: they're transient and belong to the shared guest
                // account, never to a real user's history.
                //
                // The user/guest/deleted-quiz clamp is applied BEFORE the client's filters, so query
                // params can only narrow within this user's reachable sessions. Search, facets,
                // status, date range and sort come from QuizSessionFilterFields (the whitelist);
                // the default order is newest first.
                IQueryable<QuizSession> sessions = _context.QuizSessions
                    .AsNoTracking()
                    // Sessions on a soft-deleted quiz are excluded explicitly. The projection reads
                    // s.Quiz, and the Quiz global query filter (DeletedAt == null) turns that into an
                    // INNER JOIN that EF applies *after* the paged subquery's LIMIT - while CountAsync
                    // doesn't join at all. Left implicit, such rows were counted but silently dropped
                    // from the page (24 requested, 22 shown, pager promising a page too many). They
                    // are unreachable anyway: the results endpoint 404s once the quiz is deleted.
                    // Stats still count them - see docs/quiz/user-stats-history.md.
                    .Where(s => s.UserId == userId && !s.IsGuestSession && s.Quiz.DeletedAt == null);

                sessions = FilterEngine.Apply(sessions, query, QuizSessionFilterFields.Fields);

                // FilterEngine always emits an OrderBy (the field set has a default sort), but a
                // sort on score alone has ties — and ties make paging non-deterministic (a row can
                // show on two pages, another on none). Newest-first, then id, settles them.
                if (sessions is IOrderedQueryable<QuizSession> ordered)
                    sessions = ordered.ThenByDescending(s => s.StartTime).ThenBy(s => s.Id);

                var projected = sessions.Select(QuizSessionMappers.ProjectSummary);

                var pagedSessions = await PagedResponse<QuizSessionSummaryDto>.CreateAsync(projected, query.Page, query.PageSize);
                return Result<PagedResponse<QuizSessionSummaryDto>>.Success(pagedSessions);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving sessions for user {UserId}", userId);
                return Result<PagedResponse<QuizSessionSummaryDto>>.Failure("Failed to retrieve user sessions.");
            }
        }

        public async Task<Result<QuizSessionDto>> CompleteSessionAsync(Guid sessionId)
        {
            try
            {
                var session = await _context.QuizSessions.FirstOrDefaultAsync(s => s.Id == sessionId);

                if (session == null)
                    return Result<QuizSessionDto>.ValidationFailure("Quiz session not found.");
                if (session.IsCompleted)
                    return Result<QuizSessionDto>.ValidationFailure("Quiz session is already completed.");

                session.EndTime = DateTime.UtcNow;
                session.IsCompleted = true;
                session.CurrentQuizQuestionId = null;
                session.CurrentQuestionStartTime = null;

                await _context.SaveChangesAsync();

                var sessionDto = await GetSessionDtoAsync(sessionId);
                return Result<QuizSessionDto>.Success(sessionDto!);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error completing quiz session {SessionId}", sessionId);
                return Result<QuizSessionDto>.Failure("Failed to complete quiz session.");
            }
        }

        public async Task<Result<int>> CleanupAbandonedSessionsAsync()
        {
            try
            {
                // Delegate to abandonment service
                var cleanedCount = await _abandonmentService.CleanupAbandonedSessionsAsync();
                return Result<int>.Success(cleanedCount);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during manual quiz session cleanup");
                return Result<int>.Failure("Failed to cleanup abandoned sessions.");
            }
        }

        public async Task<Result> DeleteSessionAsync(Guid sessionId)
        {
            try
            {
                var session = await _context.QuizSessions
                    .FirstOrDefaultAsync(s => s.Id == sessionId);

                if (session == null)
                    return Result.ValidationFailure("Quiz session not found.");

                // Same order as the guest paths: an Associations game (a Solo one whole, a Duel
                // one just this player's seat) before the session its player row points at.
                await _associationGames.DeleteGamesOfSessionsAsync(new[] { sessionId });

                _context.QuizSessions.Remove(session);
                await _context.SaveChangesAsync();

                return Result.Success();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting quiz session {SessionId}", sessionId);
                return Result.Failure("Failed to delete quiz session.");
            }
        }

        #endregion

        #region Grading Service Methods

        public async Task<Result<SessionGradingStatus>> GetGradingStatusAsync(Guid sessionId)
        {
            try
            {
                var session = await _context.QuizSessions
                    .AsNoTracking()
                    .FirstOrDefaultAsync(s => s.Id == sessionId);

                if (session == null)
                    return Result<SessionGradingStatus>.ValidationFailure("Session not found.");

                var status = await _gradingService.GetSessionGradingStatusAsync(sessionId);
                return Result<SessionGradingStatus>.Success(status);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting grading status for session {SessionId}", sessionId);
                return Result<SessionGradingStatus>.Failure("Failed to get grading status.");
            }
        }

        public async Task<Result<QuizSessionDto>> GetSessionWithGradedAnswersAsync(Guid sessionId, int maxWaitSeconds = 30)
        {
            try
            {
                var session = await _context.QuizSessions
                    .Include(s => s.Quiz)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(s => s.Id == sessionId);

                if (session == null)
                    return Result<QuizSessionDto>.ValidationFailure("Session not found.");

                // If instant feedback, return immediately
                if (session.Quiz.ShowFeedbackImmediately)
                {
                    var sessionDto = await GetSessionDtoAsync(sessionId);
                    return Result<QuizSessionDto>.Success(sessionDto!);
                }

                // For non-instant feedback, wait for grading to complete
                var startTime = DateTime.UtcNow;
                var timeout = TimeSpan.FromSeconds(maxWaitSeconds);

                while (DateTime.UtcNow - startTime < timeout)
                {
                    var areAllGraded = await _gradingService.AreAllAnswersGradedAsync(sessionId);

                    if (areAllGraded)
                    {
                        // Refresh session to get updated scores
                        var completedSessionDto = await GetSessionDtoAsync(sessionId);
                        return Result<QuizSessionDto>.Success(completedSessionDto!);
                    }

                    // Wait a bit before checking again
                    await Task.Delay(500);
                }

                // Timeout reached - return session with current state
                _logger.LogWarning("Timeout waiting for grading to complete for session {SessionId}", sessionId);
                var currentSessionDto = await GetSessionDtoAsync(sessionId);

                // You might want to add a flag to indicate grading is still in progress
                return Result<QuizSessionDto>.Success(currentSessionDto!);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting session with graded answers for {SessionId}", sessionId);
                return Result<QuizSessionDto>.Failure("Failed to retrieve session results.");
            }
        }

        #endregion

        #region Private Helper Methods

        /// <param name="includeAbandonmentDeadline">
        /// Adds <c>ResumeState.AbandonmentDeadline</c>, which the "Session In Progress" screen
        /// needs and nothing else does. Off by default because it costs an aggregate query over
        /// the quiz's question limits, and this method is also on the answer-submission path.
        /// </param>
        private async Task<QuizSessionDto?> GetSessionDtoAsync(
            Guid sessionId, bool includeAbandonmentDeadline = false)
        {
            // Projected in SQL — with all the necessary JOINs, including AnswerOptions. Never
            // compile this expression and run it against an entity; see EntityMappers.cs.
            var sessionDto = await _context.QuizSessions
                .Where(s => s.Id == sessionId)
                .AsNoTracking()
                .Select(QuizSessionMappers.ProjectSession) 
                .FirstOrDefaultAsync();

            // ResumeState is null for a completed session, and a completed session has no
            // deadline to miss.
            if (includeAbandonmentDeadline && sessionDto?.ResumeState != null)
            {
                sessionDto.ResumeState.AbandonmentDeadline =
                    await GetAbandonmentDeadlineAsync(sessionId);
            }

            return sessionDto;
        }

        /// <summary>
        /// The session's abandonment deadline, read straight from the service that enforces it so
        /// the client cannot be told a different number than the server tests against.
        /// </summary>
        private async Task<DateTime?> GetAbandonmentDeadlineAsync(Guid sessionId)
        {
            // Timing columns only. `CalculateTimeoutsAsync` falls back to its own aggregate over
            // QuizQuestions when the Quiz navigation isn't loaded, so materialising the graph here
            // would buy nothing — and this is a probe, never something we save.
            var timing = await _context.QuizSessions
                .AsNoTracking()
                .Where(s => s.Id == sessionId)
                .Select(s => new
                {
                    s.Id,
                    s.QuizId,
                    s.QuizVersion,
                    s.StartTime,
                    s.CurrentQuestionStartTime,
                })
                .FirstOrDefaultAsync();

            if (timing == null) return null;

            return await _abandonmentService.GetAbandonmentDeadlineAsync(new QuizSession
            {
                Id = timing.Id,
                QuizId = timing.QuizId,
                QuizVersion = timing.QuizVersion,
                StartTime = timing.StartTime,
                CurrentQuestionStartTime = timing.CurrentQuestionStartTime,
            });
        }

        #endregion
    }
}