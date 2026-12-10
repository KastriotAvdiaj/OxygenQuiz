using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using QuizAPI.DTOs.Quiz;
using QuizAPI.Middleware;
using QuizAPI.Services.Ai;
using QuizAPI.Services.Ai.Jobs;
using QuizAPI.Services.Audit;
using QuizAPI.Services.CurrentUserService;
using QuizAPI.Services.Roles;

namespace QuizAPI.Controllers.Quizzes
{
    /// <summary>
    /// In-app AI quiz generation (docs/quiz/ai-quiz-generation-plan.md). Shares the
    /// <c>/api/quiz</c> prefix with <see cref="QuizController"/> but lives in its own file:
    /// generation has a different shape from CRUD (a provider, a quota, a spend cap) and folding
    /// it into an already-long controller buys nothing.
    ///
    /// This controller holds no business logic. It maps a DTO to the service contract and a
    /// failure code to an HTTP status — nothing else belongs here.
    /// </summary>
    [ApiController]
    [Route("api/quiz")]
    // Every action, the free copy-paste prompt included: AI is for Admins, SuperAdmins and
    // Teachers only (RoleRules.AiRoles). ai-import is NOT here — it saves a reviewed quiz with its
    // questions in one step, calls no model, and is no more than a player can do by hand.
    [Authorize(Roles = RoleRules.AiRoles)]
    public class AiQuizController : BaseApiController
    {
        private readonly IAiGenerationService _generation;
        private readonly IAiGenerationJobService _jobs;
        private readonly ISourceFileReader _sourceFiles;
        private readonly ICurrentUserService _currentUser;
        private readonly IAuditService _audit;
        private readonly ILogger<AiQuizController> _logger;

        public AiQuizController(
            IAiGenerationService generation,
            IAiGenerationJobService jobs,
            ISourceFileReader sourceFiles,
            ICurrentUserService currentUser,
            IAuditService audit,
            ILogger<AiQuizController> logger)
        {
            _generation = generation ?? throw new ArgumentNullException(nameof(generation));
            _jobs = jobs ?? throw new ArgumentNullException(nameof(jobs));
            _sourceFiles = sourceFiles ?? throw new ArgumentNullException(nameof(sourceFiles));
            _currentUser = currentUser ?? throw new ArgumentNullException(nameof(currentUser));
            _audit = audit ?? throw new ArgumentNullException(nameof(audit));
            _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        }

        /// <summary>
        /// Generate quiz questions with the hosted model. Returns the model's JSON for the
        /// browser to validate and review — this endpoint never creates anything. Persistence
        /// still goes through <c>POST /api/quiz/ai-import</c>, unchanged.
        /// </summary>
        [HttpPost("ai-generate")]
        // Only this action is throttled. ai-prompt and ai-quota are free, are called on page
        // load and on every copy, and are what we point people at when generation fails —
        // putting them on the same 6/min budget would throttle the fallback along with the
        // thing it's a fallback for.
        [EnableRateLimiting(RateLimitingExtensions.AiPolicy)]
        [ProducesResponseType(typeof(AiGenerateResponse), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(AiGenerateErrorResponse), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(AiGenerateErrorResponse), StatusCodes.Status403Forbidden)]
        [ProducesResponseType(typeof(AiGenerateErrorResponse), StatusCodes.Status429TooManyRequests)]
        [ProducesResponseType(typeof(AiGenerateErrorResponse), StatusCodes.Status502BadGateway)]
        [ProducesResponseType(typeof(AiGenerateErrorResponse), StatusCodes.Status503ServiceUnavailable)]
        public async Task<IActionResult> Generate([FromBody] AiGenerateCM request, CancellationToken ct)
        {
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var userId = _currentUser.UserId;
            if (userId is null) return Unauthorized();

            var serviceRequest = request.ToServiceRequest();
            if (serviceRequest is null)
                return BadRequest(new AiGenerateErrorResponse
                {
                    Code = AiErrorCodes.InvalidRequest,
                    Message = $"'{request.Mode}' is not a valid generation mode.",
                });

            var outcome = await _generation.GenerateAsync(userId.Value, serviceRequest, ct);

            if (!outcome.Success) return MapFailure(outcome);

            // After the fact, like every other audit call — an audit write must never be the
            // reason a successful operation reports failure.
            await _audit.LogAsync(
                AuditActions.AiQuizGenerated,
                entity: "Quiz",
                entityId: null,
                newValue: new
                {
                    Mode = serviceRequest.Mode.ToString(),
                    serviceRequest.QuestionCount,
                    outcome.Usage.InputTokens,
                    outcome.Usage.OutputTokens,
                },
                ct: ct);

            return Ok(new AiGenerateResponse
            {
                Payload = outcome.PayloadJson!,
                QuotaRemaining = outcome.QuotaRemaining,
                InputTokens = outcome.Usage.InputTokens,
                OutputTokens = outcome.Usage.OutputTokens,
                Grounding = AiGroundingDTO.From(outcome.Grounding),
            });
        }

        /// <summary>
        /// Starts a generation in the background and answers at once with its job
        /// (docs/quiz/ai-quiz-generation-flow.md §3c). This is what the wizard calls; the
        /// synchronous <c>ai-generate</c> above does the same work inside the request.
        ///
        /// <para>Everything <c>ai-generate</c> can refuse — the kill switch, the quota, a question
        /// from grounding — arrives as the job's outcome a moment later, in the same body, so the
        /// client handles both the same way. 202 for a new job; 200 when the author already has
        /// one running, which is returned instead of starting a second.</para>
        /// </summary>
        [HttpPost("ai-jobs")]
        [EnableRateLimiting(RateLimitingExtensions.AiPolicy)]
        [ProducesResponseType(typeof(AiGenerationJobDTO), StatusCodes.Status202Accepted)]
        [ProducesResponseType(typeof(AiGenerationJobDTO), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(AiGenerateErrorResponse), StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> StartJob([FromBody] AiJobCM request, CancellationToken ct)
        {
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var userId = _currentUser.UserId;
            if (userId is null) return Unauthorized();

            if (request.ToServiceRequest() is null)
                return BadRequest(new AiGenerateErrorResponse
                {
                    Code = AiErrorCodes.InvalidRequest,
                    Message = $"'{request.Mode}' is not a valid generation mode.",
                });

            var job = await _jobs.StartAsync(userId.Value, request, ct);
            return job.Status == nameof(QuizAPI.Models.Ai.AiGenerationJobStatus.Queued) && job.Stage == AiGenerationStages.Queued
                ? Accepted(job)
                : Ok(job);
        }

        /// <summary>
        /// The author's newest job that is still theirs to collect — running, or finished and not
        /// yet taken. What the wizard asks when it opens, so a generation left behind is picked
        /// back up. 204 when there is none. Not rate-limited as <c>ai</c>: it spends nothing.
        /// </summary>
        [HttpGet("ai-jobs/active")]
        [ProducesResponseType(typeof(AiGenerationJobDTO), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        public async Task<IActionResult> GetActiveJob(CancellationToken ct)
        {
            var userId = _currentUser.UserId;
            if (userId is null) return Unauthorized();

            var job = await _jobs.GetUncollectedAsync(userId.Value, ct);
            return job is null ? NoContent() : Ok(job);
        }

        /// <summary>
        /// The author's generations that wrote questions, from the last
        /// <c>Ai:JobRetentionDays</c>, newest first — the wizard's "Recent generations" list. Opening
        /// one fetches it as a job (<c>GET ai-jobs/{id}</c>), which answers whether or not it was
        /// collected. Not rate-limited as <c>ai</c>: it spends nothing.
        /// </summary>
        [HttpGet("ai-jobs/recent")]
        [ProducesResponseType(typeof(List<AiRecentGenerationDTO>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetRecentJobs(CancellationToken ct)
        {
            var userId = _currentUser.UserId;
            if (userId is null) return Unauthorized();

            return Ok(await _jobs.GetRecentAsync(userId.Value, ct));
        }

        /// <summary>
        /// One job, polled while its card is on screen. 404 for another user's id, the same as for
        /// one that never existed. Asking is also how the server knows somebody is watching.
        /// </summary>
        [HttpGet("ai-jobs/{id:guid}")]
        [ProducesResponseType(typeof(AiGenerationJobDTO), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetJob(Guid id, CancellationToken ct)
        {
            var userId = _currentUser.UserId;
            if (userId is null) return Unauthorized();

            var job = await _jobs.GetAsync(userId.Value, id, ct);
            return job is null ? NotFound() : Ok(job);
        }

        /// <summary>The browser has the result, so it is no longer offered again and no notification is owed.</summary>
        [HttpPost("ai-jobs/{id:guid}/seen")]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> MarkJobSeen(Guid id, CancellationToken ct)
        {
            var userId = _currentUser.UserId;
            if (userId is null) return Unauthorized();

            return await _jobs.MarkSeenAsync(userId.Value, id, ct) ? NoContent() : NotFound();
        }

        /// <summary>
        /// The prompt the generator would send, for the user to paste into their own LLM. Free:
        /// no quota, no provider call. Exists so copy-paste and in-app generation share one
        /// prompt (plan §5.1) — see the note in <see cref="AiPromptBuilder"/> about the duplicate
        /// that still lives in prompt.ts until slice 2.1.
        /// </summary>
        [HttpPost("ai-prompt")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> GetPrompt([FromBody] AiGenerateCM request, CancellationToken ct)
        {
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var serviceRequest = request.ToServiceRequest();
            if (serviceRequest is null)
                return BadRequest(new AiGenerateErrorResponse
                {
                    Code = AiErrorCodes.InvalidRequest,
                    Message = $"'{request.Mode}' is not a valid generation mode.",
                });

            var (prompt, grounding) = await _generation.BuildPromptAsync(serviceRequest, _currentUser.UserId, ct);
            if (prompt is null)
                return StatusCode(StatusCodes.Status409Conflict, new AiGenerateErrorResponse
                {
                    Code = AiErrorCodes.SourceNeedsChoice,
                    Message = AiGenerationOutcome.NeedsChoice(grounding).Message!,
                    Grounding = AiGroundingDTO.From(grounding),
                });

            return Ok(new { prompt, grounding = AiGroundingDTO.From(grounding) });
        }

        /// <summary>
        /// Today's remaining generations, so the UI can show "3 of 5 left" and stop offering the
        /// Generate button when it could only fail.
        ///
        /// <c>enabled</c> answers "would a generation be attempted at all" — kill switch
        /// <em>and</em> spend caps — not "is <c>Ai:Enabled</c> set". Reporting only the flag was
        /// the bug: a blown budget left the button live and every press returned a 503 the user
        /// could do nothing about. One boolean rather than a reason code on purpose: the client
        /// shows the same thing either way, and the copy-paste path is the answer to both.
        ///
        /// <para>Also carries the active model id, which is why this endpoint — not a second one —
        /// is where the wizard learns what will write its questions: it is already called once on
        /// mount, is free, and is the one place that knows whether a generation would happen at
        /// all.</para>
        /// </summary>
        [HttpGet("ai-quota")]
        [ProducesResponseType(typeof(AiQuotaResponse), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetQuota(CancellationToken ct)
        {
            var userId = _currentUser.UserId;
            if (userId is null) return Unauthorized();

            var status = await _generation.GetQuotaStatusAsync(userId.Value, ct);
            var enabled = await _generation.IsAvailableAsync(ct);

            return Ok(new AiQuotaResponse
            {
                Enabled = enabled,
                Limit = status.Limit,
                Used = status.Used,
                Remaining = status.Remaining,
                ResetsAt = status.ResetsAtUtc,
                // Only when a generation would actually be attempted: see the DTO.
                Model = enabled ? _generation.ModelId : null,
                SourceModeEnabled = enabled && await _generation.IsSourceModeAvailableAsync(ct),
            });
        }

        /// <summary>
        /// Reads an uploaded file into the text Source mode generates from. Creates nothing,
        /// spends no quota and calls no model; the user reviews the text and then generates.
        ///
        /// <para>On the <c>ai</c> rate-limit policy, unlike the other free endpoints: parsing an
        /// untrusted PDF is real CPU, and an upload is a step on the way to a generation, so it
        /// shares that budget rather than opening a cheaper route to load the server.</para>
        /// </summary>
        [HttpPost("ai-source")]
        [EnableRateLimiting(RateLimitingExtensions.AiPolicy)]
        [Consumes("multipart/form-data")]
        // A fixed ceiling above Ai:MaxSourceFileBytes, so an oversized body is cut off by the
        // server before it is buffered; the configured limit is checked with a proper message.
        [RequestSizeLimit(MaxUploadRequestBytes)]
        [RequestFormLimits(MultipartBodyLengthLimit = MaxUploadRequestBytes)]
        [ProducesResponseType(typeof(AiSourceResponse), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(AiGenerateErrorResponse), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(AiGenerateErrorResponse), StatusCodes.Status503ServiceUnavailable)]
        public async Task<IActionResult> ReadSource(IFormFile? file, CancellationToken ct)
        {
            if (!await _generation.IsSourceModeAvailableAsync(ct))
                return StatusCode(StatusCodes.Status503ServiceUnavailable, new AiGenerateErrorResponse
                {
                    Code = AiErrorCodes.FeatureDisabled,
                    Message = "Creating a quiz from your own material isn't available yet.",
                });

            if (file is null)
                return BadRequest(new AiGenerateErrorResponse
                {
                    Code = AiErrorCodes.EmptySource,
                    Message = "Choose a file to upload.",
                });

            await using var stream = file.OpenReadStream();
            var result = await _sourceFiles.ReadAsync(stream, file.FileName, file.Length, ct);

            if (!result.Success)
                return BadRequest(new AiGenerateErrorResponse
                {
                    Code = result.ErrorCode!,
                    Message = result.Message!,
                });

            return Ok(new AiSourceResponse
            {
                Text = result.Text!,
                Truncated = result.Truncated,
                Language = result.Language!,
            });
        }

        /// <summary>Hard request ceiling for uploads: 12 MB, above the 10 MB <c>Ai:MaxSourceFileBytes</c> default.</summary>
        private const long MaxUploadRequestBytes = 12 * 1024 * 1024;

        /// <summary>
        /// The one place a failure code becomes a status code. Kept as an explicit switch rather
        /// than a convention so adding a code is a compile-time prompt to decide what it means
        /// over HTTP.
        /// </summary>
        private IActionResult MapFailure(AiGenerationOutcome outcome)
        {
            var body = new AiGenerateErrorResponse
            {
                Code = outcome.ErrorCode ?? "Unknown",
                Message = outcome.Message ?? "Quiz generation failed.",
                RetryAfter = outcome.RetryAfterUtc,
                Grounding = AiGroundingDTO.From(outcome.Grounding),
            };

            switch (outcome.ErrorCode)
            {
                case AiErrorCodes.QuotaExceeded:
                    if (outcome.RetryAfterUtc is { } resetsAt)
                    {
                        var seconds = (int)Math.Max(1, (resetsAt - DateTime.UtcNow).TotalSeconds);
                        Response.Headers.RetryAfter = seconds.ToString();
                    }
                    return StatusCode(StatusCodes.Status429TooManyRequests, body);

                case AiErrorCodes.EmailNotVerified:
                    return StatusCode(StatusCodes.Status403Forbidden, body);

                // Not an error: a question for the author. 409 because the request can't proceed
                // as sent and the body says exactly what to add — and no 4xx the client already
                // treats as "fix your input" is a better fit.
                case AiErrorCodes.SourceNeedsChoice:
                    return StatusCode(StatusCodes.Status409Conflict, body);

                case AiErrorCodes.FeatureDisabled:
                    return StatusCode(StatusCodes.Status503ServiceUnavailable, body);

                // Upstream is at fault, not the caller — a 400 here would send the client into a
                // "fix your request" loop over a problem no request change can fix.
                case AiErrorCodes.ProviderUnavailable:
                case AiErrorCodes.ProviderTimeout:
                case AiErrorCodes.ModelOutputInvalid:
                    _logger.LogWarning("AI generation failed upstream: {Code}", outcome.ErrorCode);
                    return StatusCode(StatusCodes.Status502BadGateway, body);

                case AiErrorCodes.InvalidRequest:
                case AiErrorCodes.EmptySource:
                case AiErrorCodes.SourceTooLarge:
                case AiErrorCodes.UnreadableSource:
                case AiErrorCodes.UnsupportedLanguage:
                default:
                    return BadRequest(body);
            }
        }
    }
}
