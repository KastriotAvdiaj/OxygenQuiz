using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using QuizAPI.Common;
using QuizAPI.Controllers.Quizzes.Services.AnswerGradingServices;
using QuizAPI.Data;
using QuizAPI.DTOs.Quiz;
using QuizAPI.Mapping;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.Services.Scoring;

namespace QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.SubmitAnswerService
{
    public class SubmitAnswerService : ISubmitAnswerService
    {
        private readonly ApplicationDbContext _context;
        private readonly IAnswerGradingService _gradingService;
        private readonly ILogger<SubmitAnswerService> _logger;
        private readonly QuizSessionOptions _options;

        public SubmitAnswerService(
            ApplicationDbContext context,
            IAnswerGradingService gradingService,
            ILogger<SubmitAnswerService> logger,
            IOptions<QuizSessionOptions> options)
        {
            _context = context;
            _gradingService = gradingService;
            _logger = logger;
            _options = options.Value;
        }

        public async Task<Result<InstantFeedbackAnswerResultDto>> SubmitAnswerAsync(UserAnswerCM model)
        {
            try
            {
                _logger.LogInformation("SubmitAnswerAsync called with model: {@Model}", model);

                using var transaction = await _context.Database.BeginTransactionAsync();

                var session = await LoadSessionWithDetailsAsync(model.SessionId);
                var validationResult = ValidateSession(session, model);
                if (!validationResult.IsSuccess)
                    return Result<InstantFeedbackAnswerResultDto>.ValidationFailure(validationResult.ValidationErrors);

                var timeContext = CalculateTimeContext(session!, model);

                // Capture the question now: ClearCurrentQuestion nulls the CurrentQuizQuestionId FK,
                // and EF relationship fixup then nulls the CurrentQuizQuestion navigation to match. If
                // we read session.CurrentQuizQuestion later (in BuildResultDto) it would be null -> NRE.
                var currentQuestion = session!.CurrentQuizQuestion!.Question;

                var userAnswer = CreateUserAnswer(model, session, timeContext);

                await ProcessAnswerAsync(userAnswer, session, timeContext);

                ClearCurrentQuestion(session);
                _context.UserAnswers.Add(userAnswer);
                await _context.SaveChangesAsync();

                var isQuizComplete = await CheckAndCompleteQuizAsync(session);

                await transaction.CommitAsync();
                _logger.LogInformation("Transaction committed for UserAnswer {UserAnswerId}", userAnswer.Id);

                // Enqueue background grading after commit to ensure data is persisted
                TryEnqueueBackgroundGrading(userAnswer, session.Quiz.ShowFeedbackImmediately, timeContext);

                var resultDto = BuildResultDto(userAnswer, session, timeContext, isQuizComplete, currentQuestion);

                _logger.LogInformation("Returning result: {@ResultDto}", resultDto);
                return Result<InstantFeedbackAnswerResultDto>.Success(resultDto);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error submitting answer for session {SessionId}", model.SessionId);
                return Result<InstantFeedbackAnswerResultDto>.Failure("An error occurred while submitting the answer.");
            }
        }

        private async Task<QuizSession?> LoadSessionWithDetailsAsync(Guid sessionId)
        {
            return await _context.QuizSessions
                .Include(s => s.Quiz)
                .Include(s => s.CurrentQuizQuestion)
                    .ThenInclude(qq => qq!.Question)
                        // The options too, for a multiple-choice question: BuildResultDto reads the
                        // correct ones off this entity. A graded answer happened to load them (the
                        // grading service queries them through the same context), but a timeout is
                        // never graded — so its result named no correct option and the player saw
                        // "Time's Up!" with nothing marked (found 2026-11-14).
                        .ThenInclude(q => (q as MultipleChoiceQuestion)!.AnswerOptions)
                .FirstOrDefaultAsync(s => s.Id == sessionId);
        }

        private Result ValidateSession(QuizSession? session, UserAnswerCM model)
        {
            if (session == null)
            {
                _logger.LogWarning("Session {SessionId} not found.", model.SessionId);
                return Result.ValidationFailure("Session not found.");
            }
            if (session.IsCompleted)
            {
                _logger.LogWarning("Session {SessionId} is already completed.", session.Id);
                return Result.ValidationFailure("This quiz session is already completed.");
            }
            // Only a Classic quiz takes UserAnswer submissions (QuizFormatGuard).
            if (session.Quiz.Format != QuizFormat.Classic)
                return Result.ValidationFailure(QuizFormatGuard.NotClassicMessage(session.Quiz.Format));
            if (session.CurrentQuizQuestionId == null || session.CurrentQuestionStartTime == null)
            {
                _logger.LogWarning("Session {SessionId} not expecting an answer right now.", session.Id);
                return Result.ValidationFailure("Not currently expecting an answer. Please request the next question.");
            }
            if (session.CurrentQuizQuestionId != model.QuizQuestionId)
            {
                _logger.LogWarning("Session {SessionId} got mismatched question Id. Expected {Expected}, got {Actual}",
                    session.Id, session.CurrentQuizQuestionId, model.QuizQuestionId);
                return Result.ValidationFailure("Submitted answer is for the wrong question.");
            }
            return Result.Success();
        }

        private TimeContext CalculateTimeContext(QuizSession session, UserAnswerCM model)
        {
            var questionStartTime = session.CurrentQuestionStartTime!.Value;
            var timeLimit = session.CurrentQuizQuestion!.TimeLimitInSeconds + _options.GracePeriodSeconds;
            // Never negative: a what-happens-next question's start is stored past its lead-up
            // (WhatHappensNextRules.PromptLeadIn), and an answer can't be faster than instant.
            var serverElapsed = DateTime.UtcNow - questionStartTime;
            if (serverElapsed < TimeSpan.Zero) serverElapsed = TimeSpan.Zero;

            // For SCORING, prefer the client-measured think time (question rendered → answered)
            // when it survives validation, so a player's ping doesn't eat their speed bonus.
            // See Services/Scoring/QuizTiming for the trust model.
            var credit = TimeSpan.FromSeconds(_options.MaxLatencyCreditSeconds);
            var effectiveElapsed = QuizTiming.EffectiveElapsed(serverElapsed, model.ClientElapsedMs, credit);

            // A timeout is the client's own flag (its timer ran out — it sends no answer then) OR
            // an answer that arrived after the limit by the same validated time it is scored with.
            // Not the raw server clock: with no grace period, a click in the last second arrived
            // late by its own round trip and scored 0 while keeping the pick (ADR 0042). The
            // client can still claim back no more than the latency credit.
            var isTimedOut = model.IsTimedOut
                || QuizTiming.IsLate(serverElapsed, model.ClientElapsedMs, TimeSpan.FromSeconds(timeLimit), credit);

            _logger.LogInformation(
                "Session {SessionId}: ServerElapsed={ServerElapsedSeconds}s, ClientElapsedMs={ClientElapsedMs}, EffectiveElapsed={EffectiveElapsedSeconds}s, Limit={TimeLimitSeconds}s, TimedOut={TimedOut}",
                session.Id, serverElapsed.TotalSeconds, model.ClientElapsedMs, effectiveElapsed.TotalSeconds, timeLimit, isTimedOut);

            return new TimeContext(questionStartTime, effectiveElapsed, serverElapsed, isTimedOut);
        }

        private UserAnswer CreateUserAnswer(UserAnswerCM model, QuizSession session, TimeContext timeContext)
        {
            var userAnswer = model.ToEntity();
            // SubmittedTime is derived from the EFFECTIVE (latency-compensated) elapsed time, not
            // the raw arrival clock, so the persisted row stays self-describing: every consumer —
            // instant grading, the Hangfire background grader, stats (avg answer time), and the
            // results review — reads the same SubmittedTime − QuestionStartTime and gets the think
            // time the answer was actually scored with.
            userAnswer.SubmittedTime = timeContext.StartTime + timeContext.TimeTaken;
            userAnswer.QuestionStartTime = timeContext.StartTime;

            _logger.LogInformation("Mapped UserAnswer before processing: {@UserAnswer}", userAnswer);
            return userAnswer;
        }

        private async Task ProcessAnswerAsync(UserAnswer userAnswer, QuizSession session, TimeContext timeContext)
        {
            // Normalise True/False answers (selectedOptionId 1/2 -> SubmittedAnswer "True"/"False")
            // for EVERY path. This previously lived only in the immediate-feedback branch, so quizzes
            // with ShowFeedbackImmediately = false persisted a null SubmittedAnswer. The background
            // grader then read that as "not True", marking every True-correct question wrong, and the
            // results review (which matches on SubmittedAnswer) had no answer to highlight.
            NormalizeTrueFalseAnswer(userAnswer, session.CurrentQuizQuestion!.Question);

            if (timeContext.IsTimedOut)
            {
                MarkAsTimedOut(userAnswer);
                return;
            }

            if (session.Quiz.ShowFeedbackImmediately)
            {
                await GradeAnswerImmediatelyAsync(userAnswer, session);
            }
            else
            {
                MarkAsPending(userAnswer);
            }
        }

        private void MarkAsTimedOut(UserAnswer userAnswer)
        {
            userAnswer.Status = AnswerStatus.TimedOut;
            userAnswer.Score = 0;
            _logger.LogInformation("Answer marked as TimedOut");
        }

        private async Task GradeAnswerImmediatelyAsync(UserAnswer userAnswer, QuizSession session)
        {
            // NOTE: True/False normalisation now happens once in ProcessAnswerAsync, before this runs.
            var gradingResult = await _gradingService.GradeAnswerAsync(
                session.CurrentQuizQuestionId!.Value,
                userAnswer,
                session.CurrentQuestionStartTime!.Value);

            userAnswer.Status = gradingResult.Status;
            userAnswer.Score = gradingResult.Score;
            session.TotalScore += userAnswer.Score;

            _logger.LogInformation("Grading result: Status={Status}, Score={Score}",
                gradingResult.Status, gradingResult.Score);
        }

        private void NormalizeTrueFalseAnswer(UserAnswer userAnswer, QuestionBase question)
        {
            if (question is not TrueFalseQuestion) return;

            var originalSelectedOptionId = userAnswer.SelectedOptionId;
            userAnswer.SelectedOptionId = null;
            userAnswer.SubmittedAnswer = TrueFalseOption.ToAnswerText(originalSelectedOptionId);

            _logger.LogInformation("True/False handling: OriginalOptionId={Original}, ConvertedAnswer={Converted}",
                originalSelectedOptionId, userAnswer.SubmittedAnswer);
        }

        private void MarkAsPending(UserAnswer userAnswer)
        {
            userAnswer.Status = AnswerStatus.Pending;
            userAnswer.Score = 0;
            _logger.LogInformation("Answer set to Pending for background grading.");
        }

        private void ClearCurrentQuestion(QuizSession session)
        {
            session.CurrentQuizQuestionId = null;
            session.CurrentQuestionStartTime = null;
        }

        private async Task<bool> CheckAndCompleteQuizAsync(QuizSession session)
        {
            // Count only rows visible to the session's pinned quiz version (docs/quiz/quiz-editing.md) —
            // otherwise an edit mid-session would make the completion check impossible to satisfy
            // (retired rows inflate the total) or complete the quiz early (questions removed).
            var sessionVersion = session.QuizVersion;
            var totalQuestionsInQuiz = await _context.QuizQuestions.CountAsync(qq =>
                qq.QuizId == session.QuizId
                && qq.CreatedInVersion <= sessionVersion
                && (qq.RemovedInVersion == null || qq.RemovedInVersion > sessionVersion));
            var answeredQuestions = await _context.UserAnswers.CountAsync(ua => ua.SessionId == session.Id);
            var isQuizComplete = totalQuestionsInQuiz == answeredQuestions;

            _logger.LogInformation("Quiz progress: {Answered}/{Total} answered. Complete={Complete}",
                answeredQuestions, totalQuestionsInQuiz, isQuizComplete);

            if (isQuizComplete)
            {
                session.IsCompleted = true;
                session.EndTime = DateTime.UtcNow;
                await _context.SaveChangesAsync();
                _logger.LogInformation("Session {SessionId} marked complete at {EndTime}", session.Id, session.EndTime);
            }

            return isQuizComplete;
        }

        private void TryEnqueueBackgroundGrading(UserAnswer userAnswer, bool hasInstantFeedback, TimeContext timeContext)
        {
            if (hasInstantFeedback || timeContext.IsTimedOut)
                return;

            try
            {
                _gradingService.EnqueueAnswerGrading(userAnswer.Id, timeContext.StartTime);
                _logger.LogInformation("Enqueued answer grading for UserAnswerId={UserAnswerId}", userAnswer.Id);
            }
            catch (Exception ex)
            {
                // Log but don't fail the entire operation since the answer is already committed
                _logger.LogError(ex, "Failed to enqueue background grading for UserAnswerId={UserAnswerId}. " +
                    "Answer was saved successfully but will need manual grading.", userAnswer.Id);
            }
        }

        private InstantFeedbackAnswerResultDto BuildResultDto(
            UserAnswer userAnswer,
            QuizSession session,
            TimeContext timeContext,
            bool isQuizComplete,
            QuestionBase currentQuestion)
        {
            var hasInstantFeedback = session.Quiz.ShowFeedbackImmediately;
            var resultDto = new InstantFeedbackAnswerResultDto
            {
                Status = hasInstantFeedback ? userAnswer.Status : AnswerStatus.Pending,
                ScoreAwarded = hasInstantFeedback ? userAnswer.Score : 0,
                IsQuizComplete = isQuizComplete,
                TimeSpentInSeconds = timeContext.TimeTaken.TotalSeconds
            };

            if (hasInstantFeedback && ShouldShowCorrectAnswer(userAnswer.Status, currentQuestion))
            {
                PopulateCorrectAnswerInfo(resultDto, currentQuestion);
            }

            // Sent on a right answer too, unlike the key: a lucky guess is exactly when the player
            // should read why. Only with instant feedback — otherwise it would reveal the verdict
            // the quiz is holding back (docs/quiz/quiz-grading.md).
            if (hasInstantFeedback)
            {
                resultDto.Explanation = currentQuestion.Explanation;

                // The longest the client may hold the feedback screen before auto-advancing. Sent
                // rather than mirrored in the client, because it is exactly the slack the session's
                // total-time deadline grants this question (SessionTimeouts.ExpectedSeconds) — a
                // client that waited longer could run the session out while the player reads.
                if (resultDto.Explanation != null)
                    resultDto.ReadingAllowanceSeconds = _options.ExplanationReadSeconds;
            }

            // The reveal is sent with or without instant feedback: it is the question's content —
            // the video playing on — not a verdict (docs/quiz/what-happens-next-questions.md,
            // "After the answer"). Held back until now, like the answer key, because it shows the
            // answer. Not for media under a moderation cover.
            if (currentQuestion is WhatHappensNextQuestion whn && whn.MediaHiddenAt == null)
                resultDto.RevealUrl = whn.RevealUrl;

            return resultDto;
        }

        private static bool ShouldShowCorrectAnswer(AnswerStatus status, QuestionBase question)
        {
            // A right typed answer too: it may have been accepted with a typo, and the player should
            // see how it is written (ADR 0055).
            return status is AnswerStatus.Incorrect or AnswerStatus.TimedOut
                || (status == AnswerStatus.Correct && question is TypeTheAnswerQuestion);
        }

        private void PopulateCorrectAnswerInfo(InstantFeedbackAnswerResultDto resultDto, QuestionBase question)
        {
            switch (question)
            {
                case MultipleChoiceQuestion mcQuestion:
                    // Surface every correct option (multi-select needs the full set to highlight);
                    // CorrectOptionId stays populated for single-answer clients.
                    var correctIds = mcQuestion.AnswerOptions
                        .Where(o => o.IsCorrect)
                        .Select(o => o.Id)
                        .ToList();
                    resultDto.CorrectOptionIds = correctIds;
                    resultDto.CorrectOptionId = correctIds.FirstOrDefault();
                    _logger.LogInformation("MC Question: CorrectOptionIds={CorrectOptionIds}",
                        string.Join(",", correctIds));
                    break;

                case TrueFalseQuestion tfQuestion:
                    resultDto.CorrectAnswer = tfQuestion.CorrectAnswer ? "True" : "False";
                    _logger.LogInformation("T/F Question: CorrectAnswer={CorrectAnswer}",
                        resultDto.CorrectAnswer);
                    break;

                case TypeTheAnswerQuestion ttaQuestion:
                    resultDto.CorrectAnswer = ttaQuestion.CorrectAnswer;
                    if (ttaQuestion.AcceptableAnswers?.Any() == true)
                    {
                        resultDto.AcceptableAnswers = ttaQuestion.AcceptableAnswers.ToList();
                    }
                    _logger.LogInformation("TTA Question: CorrectAnswer={CorrectAnswer}, AcceptableAnswers={AcceptableAnswersCount}",
                        resultDto.CorrectAnswer, resultDto.AcceptableAnswers?.Count ?? 0);
                    break;
            }
        }

        /// <summary>
        /// Value object encapsulating time-related calculations for answer submission.
        /// <para><c>TimeTaken</c> is the EFFECTIVE elapsed time (client-measured think time when it
        /// passed validation, otherwise the server window) — used for scoring and display.
        /// <c>ServerElapsed</c> is the raw server-side window (question served → request arrived) —
        /// the only clock the timeout decision trusts.</para>
        /// </summary>
        private record TimeContext(DateTime StartTime, TimeSpan TimeTaken, TimeSpan ServerElapsed, bool IsTimedOut);
    }
}