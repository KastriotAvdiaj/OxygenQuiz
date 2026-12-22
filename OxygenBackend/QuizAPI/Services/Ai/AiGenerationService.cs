using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using QuizAPI.Common;
using QuizAPI.Exceptions;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Ai.Sources;

namespace QuizAPI.Services.Ai
{
    /// <summary>
    /// The order of operations here is the feature's whole safety story, so it is worth stating
    /// plainly (and it is drawn out in docs/quiz/ai-quiz-generation-flow.md §3):
    ///
    ///   1. Gates first — a disabled feature or a blown budget must cost nothing, not even a DB write.
    ///   2. Reserve <b>before</b> calling the provider, never after. Reserving after means N
    ///      concurrent requests all reach the provider before any of them is counted.
    ///   3. Release on every failure the user can see. A generation that produced nothing is not
    ///      something to charge a slot for.
    ///   4. Commit only once we hold usable JSON.
    ///
    /// Expected failures come back as <see cref="AiGenerationOutcome"/> values rather than
    /// exceptions — they are outcomes of a request that worked. Exceptions are reserved for bugs.
    /// </summary>
    public sealed class AiGenerationService : IAiGenerationService
    {
        private readonly IQuizAiProvider _provider;
        private readonly IAiQuotaService _quota;
        private readonly IUserRepository _users;
        private readonly AiPromptBuilder _promptBuilder;
        private readonly AiOptions _options;
        private readonly ILogger<AiGenerationService> _logger;
        private readonly IQuizGrounding? _grounding;

        /// <summary>
        /// Appended verbatim to the prompt on the one retry after unparseable output. Kept short:
        /// the failure is nearly always chattiness, not misunderstanding.
        /// </summary>
        private const string StrictRetrySuffix =
            "\n\nIMPORTANT: your previous reply could not be read. Reply with the raw json object ONLY — "
            + "no prose before or after it, no markdown code fences, nothing else.";

        public AiGenerationService(
            IQuizAiProvider provider,
            IAiQuotaService quota,
            IUserRepository users,
            AiPromptBuilder promptBuilder,
            IOptions<AiOptions> options,
            ILogger<AiGenerationService> logger,
            // Optional so a test that isn't about grounding needn't build one: absent is "off".
            IQuizGrounding? grounding = null)
        {
            _grounding = grounding;
            _provider = provider;
            _quota = quota;
            _users = users;
            _promptBuilder = promptBuilder;
            _options = options.Value;
            _logger = logger;
        }

        public string BuildPrompt(AiGenerationRequest request) => _promptBuilder.Build(Normalise(request));

        /// <summary>
        /// <see cref="BuildPrompt"/>, grounded the way <see cref="GenerateAsync"/> would ground it
        /// when the request asks for that (<see cref="AiGenerationRequest.Ground"/>). A source
        /// lookup and no quota slot; the one model call it can make is the topic plan
        /// (<see cref="Sources.TopicPlanner"/>), small, cached and on the budget ledger. A result
        /// that needs a choice carries no prompt.
        /// </summary>
        public Task<(string? Prompt, GroundingResult Grounding)> BuildPromptAsync(
            AiGenerationRequest request, CancellationToken ct = default) =>
            BuildPromptAsync(request, userId: null, ct);

        public async Task<(string? Prompt, GroundingResult Grounding)> BuildPromptAsync(
            AiGenerationRequest request, Guid? userId, CancellationToken ct = default)
        {
            var normalised = Normalise(request);
            if (!request.Ground) return (_promptBuilder.Build(normalised), GroundingResult.Off);

            var (grounded, grounding) = await GroundAsync(normalised, userId, ct);
            return grounding.NeedsChoice ? (null, grounding) : (_promptBuilder.Build(grounded), grounding);
        }

        /// <inheritdoc />
        public string ModelId => _provider.Model;

        public Task<AiQuotaStatus> GetQuotaStatusAsync(Guid userId, CancellationToken ct = default) =>
            _quota.GetStatusAsync(userId, ct);

        /// <summary>
        /// The two conditions below are exactly the two that make <see cref="GenerateAsync"/>
        /// return <c>FeatureDisabled</c>, which is the whole point of this method: the quota
        /// endpoint used to report <c>Ai:Enabled</c> alone, so a blown budget left the Generate
        /// button visible and failing with a 503 naming no cause the user could act on.
        ///
        /// They stay as one expression here rather than a shared helper because
        /// <see cref="GenerateAsync"/> needs them <em>separately</em>: in that order, with
        /// different messages, and with the free one before the user lookup. A third condition
        /// added there has to be added here — both gates carry a comment saying so.
        ///
        /// Cost: with the kill switch off this runs no query at all. Otherwise it is the same
        /// one-or-two aggregates <see cref="GenerateAsync"/> already runs per call, and this
        /// endpoint is hit once per wizard mount.
        /// </summary>
        public async Task<bool> IsAvailableAsync(CancellationToken ct = default) =>
            _options.Enabled && !await _quota.IsOverBudgetAsync(ct);

        /// <summary>
        /// <see cref="IsAvailableAsync"/> and the vendor allowing Source mode. Mirrors the
        /// Source-mode gate in <see cref="GenerateAsync"/>, the same way the method above mirrors
        /// the other two.
        /// </summary>
        public async Task<bool> IsSourceModeAvailableAsync(CancellationToken ct = default) =>
            _options.SourceModeEnabled && await IsAvailableAsync(ct);

        public Task<AiGenerationOutcome> GenerateAsync(
            Guid userId, AiGenerationRequest request, CancellationToken ct = default) =>
            GenerateAsync(userId, request, onStage: null, ct);

        public async Task<AiGenerationOutcome> GenerateAsync(
            Guid userId, AiGenerationRequest request, Func<string, Task>? onStage, CancellationToken ct = default)
        {
            // Progress is a courtesy: it must never be the reason a generation fails.
            async Task Stage(string stage)
            {
                if (onStage is null) return;
                try { await onStage(stage); }
                catch (Exception ex) { _logger.LogWarning(ex, "Reporting generation stage {Stage} failed.", stage); }
            }

            // ── 1. Gates. Cheapest checks first; none of them touch the provider or the quota table.
            // The two FeatureDisabled gates below are mirrored by IsAvailableAsync, which is what
            // GET /ai-quota answers with — add a third and add it there too.
            if (!_options.Enabled)
                return AiGenerationOutcome.Fail(
                    AiErrorCodes.FeatureDisabled,
                    "AI generation is turned off right now. You can still create a quiz by copying the prompt into your own AI.");

            // Mirrored by IsSourceModeAvailableAsync. A per-model decision, so it is checked before
            // anything per-user: no amount of quota makes a weak model good at this.
            if (request.Mode == AiGenerationMode.Source && !_options.SourceModeEnabled)
                return AiGenerationOutcome.Fail(
                    AiErrorCodes.FeatureDisabled,
                    "Creating a quiz from your own material isn't available yet. You can create one from a topic instead.");

            var user = await _users.GetByIdAsync(userId, tracked: false, ct);
            if (user is null)
                throw new NotFoundException("User not found.");

            // Email verification is the throttle we already own: signup is cheap, a verified
            // inbox is less so. Unverified users keep the free copy-paste path.
            if (!user.EmailConfirmed)
                return AiGenerationOutcome.Fail(
                    AiErrorCodes.EmailNotVerified,
                    "Verify your email address to generate quizzes with AI.");

            // Mirrored by IsAvailableAsync — see the note there.
            if (await _quota.IsOverBudgetAsync(ct))
                return AiGenerationOutcome.Fail(
                    AiErrorCodes.FeatureDisabled,
                    "AI generation is temporarily unavailable. You can still create a quiz by copying the prompt into your own AI.");

            var normalised = Normalise(request);

            var contentError = ValidateContent(normalised);
            if (contentError is not null) return contentError;

            // Grounding — before the reservation, so a question put to the author costs nothing,
            // and a slow or failing source costs nothing either (it degrades to ungrounded).
            if (_grounding is not null && normalised.Mode == AiGenerationMode.Topic)
                await Stage(AiGenerationStages.FindingSources);
            var (grounded, grounding) = await GroundAsync(normalised, userId, ct);
            if (grounding.NeedsChoice) return AiGenerationOutcome.NeedsChoice(grounding);
            normalised = grounded;

            // ── 2. Reserve before spending anything.
            var reservation = await _quota.TryReserveAsync(userId, normalised, HashRequest(normalised), ct);
            if (!reservation.Succeeded)
            {
                // Only reachable with a real limit — an unlimited policy never fails to reserve.
                return AiGenerationOutcome.Fail(
                    AiErrorCodes.QuotaExceeded,
                    $"You've used today's {reservation.Limit} AI quizzes. You can still copy the prompt into your own AI, or try again tomorrow.",
                    reservation.ResetsAtUtc);
            }

            var prompt = _promptBuilder.Build(normalised);

            try
            {
                await Stage(AiGenerationStages.Writing);
                var (payload, usage) = await CallWithOneRetryAsync(prompt, ct);

                if (payload is null)
                {
                    await _quota.ReleaseAsync(reservation.ReservationId, AiErrorCodes.ModelOutputInvalid, CancellationToken.None);
                    return AiGenerationOutcome.Fail(
                        AiErrorCodes.ModelOutputInvalid,
                        "The AI's reply couldn't be read. Try again, or copy the prompt into your own AI instead.");
                }

                await _quota.CommitAsync(reservation.ReservationId, _provider.Model, usage, payload.QuestionCount, CancellationToken.None);

                if (payload.QuestionCount < normalised.QuestionCount)
                {
                    // Not an error: fewer good questions beats padding. Logged because a persistent
                    // shortfall is a prompt or model problem worth noticing.
                    _logger.LogInformation(
                        "AI returned {Returned} of {Requested} requested questions for user {UserId}.",
                        payload.QuestionCount, normalised.QuestionCount, userId);
                }

                return AiGenerationOutcome.Ok(payload.Json, usage, reservation.Remaining, grounding);
            }
            catch (AiProviderException ex)
            {
                // CancellationToken.None on purpose: if the caller's token is what aborted us, we
                // still have to give the slot back, and a cancelled token would skip the write.
                await _quota.ReleaseAsync(reservation.ReservationId, ex.ErrorCode, CancellationToken.None);
                return AiGenerationOutcome.Fail(ex.ErrorCode, ex.Message);
            }
            catch (OperationCanceledException)
            {
                // The user navigated away or closed the tab. Give the slot back and stay quiet.
                await _quota.ReleaseAsync(reservation.ReservationId, "Cancelled", CancellationToken.None);
                throw;
            }
            catch (Exception ex)
            {
                // A real bug. Release anyway — the user got nothing — then let it surface as a 500.
                await _quota.ReleaseAsync(reservation.ReservationId, "Unexpected", CancellationToken.None);
                _logger.LogError(ex, "Unexpected failure generating a quiz for user {UserId}.", userId);
                throw;
            }
        }

        /// <summary>
        /// One call, and one retry if the reply held no usable JSON object. Token usage is summed
        /// across attempts: the first call cost real money whether or not we could read it.
        /// </summary>
        private async Task<(AiExtractedPayload? Payload, AiTokenUsage Usage)> CallWithOneRetryAsync(
            string prompt, CancellationToken ct)
        {
            var first = await _provider.CompleteJsonAsync(prompt, maxOutputTokens: null, ct);
            var payload = AiJsonExtractor.TryExtract(first.Content);
            if (payload is not null) return (payload, first.Usage);

            _logger.LogWarning("AI reply contained no usable JSON object; retrying once with a stricter instruction.");

            var second = await _provider.CompleteJsonAsync(prompt + StrictRetrySuffix, maxOutputTokens: null, ct);
            var retryPayload = AiJsonExtractor.TryExtract(second.Content);

            var combined = new AiTokenUsage(
                first.Usage.InputTokens + second.Usage.InputTokens,
                first.Usage.OutputTokens + second.Usage.OutputTokens);

            return (retryPayload, combined);
        }

        /// <summary>
        /// Clamps everything the client sent to what the server is willing to act on. The DTO's
        /// data annotations reject the obviously invalid; this handles the merely excessive, so a
        /// slightly-too-long paste is trimmed rather than rejected.
        /// </summary>
        private AiGenerationRequest Normalise(AiGenerationRequest request)
        {
            var allowedTypes = request.AllowedTypes
                .Where(t => AiPromptBuilder.SupportedTypes.Contains(t))
                .Distinct(StringComparer.Ordinal)
                .ToList();

            var normalised = request with
            {
                Topic = Truncate(request.Topic?.Trim(), _options.MaxTopicChars),
                SourceText = Truncate(request.SourceText?.Trim(), _options.MaxSourceChars),
                ExtraInstructions = Truncate(request.ExtraInstructions?.Trim(), _options.MaxExtraInstructionChars),
                LanguageName = string.IsNullOrWhiteSpace(request.LanguageName) ? null : request.LanguageName.Trim(),
                SourceLanguage = string.IsNullOrWhiteSpace(request.SourceLanguage) ? null : request.SourceLanguage.Trim(),
                SourceTitle = string.IsNullOrWhiteSpace(request.SourceTitle) ? null : request.SourceTitle.Trim(),
                SourceProvider = string.IsNullOrWhiteSpace(request.SourceProvider) ? null : request.SourceProvider.Trim(),
                // Never from a caller: only GroundAsync sets this, from a lookup it made itself.
                Grounding = null,
                QuestionCount = Math.Clamp(request.QuestionCount, 1, Math.Max(1, _options.MaxQuestionsPerGeneration)),
                AllowedTypes = allowedTypes,
                DifficultyNames = CleanNames(request.DifficultyNames),
                LanguageNames = CleanNames(request.LanguageNames),
                CategoryNames = CleanNames(request.CategoryNames),
            };

            // Only a level this request itself lists, spelt as the list spells it.
            normalised = normalised with
            {
                TargetDifficulty = normalised.DifficultyNames.FirstOrDefault(n =>
                    string.Equals(n, request.TargetDifficulty?.Trim(), StringComparison.OrdinalIgnoreCase)),
            };

            return normalised.Mode == AiGenerationMode.Source
                ? PinToSourceLanguage(normalised)
                : normalised;
        }

        /// <summary>
        /// Topic mode only: find the article to write from (<see cref="IQuizGrounding"/>) and fold
        /// the answer into the request — the article, and the language it settled on. Off, or no
        /// grounding service, returns the request untouched, so a deployment with
        /// <c>Ai:Source:Enabled=false</c> sends byte-for-byte the prompt it sent before.
        ///
        /// <para>The language is pinned whenever grounding decided one, grounded or not: the
        /// search was run in that language, and an ungrounded fallback should not then be free to
        /// write in another. A language the author named (<see cref="AiGenerationRequest.LanguageName"/>)
        /// is left as the instruction it already is.</para>
        /// </summary>
        private async Task<(AiGenerationRequest Request, GroundingResult Grounding)> GroundAsync(
            AiGenerationRequest r, Guid? userId, CancellationToken ct)
        {
            if (_grounding is null || r.Mode != AiGenerationMode.Topic || string.IsNullOrWhiteSpace(r.Topic))
                return (r, GroundingResult.Off);

            var grounding = await _grounding.GroundAsync(
                r.Topic,
                new GroundingAnswers(
                    r.SourceLanguage ?? r.LanguageName, r.SourceTitle, r.SourceDeclined, r.SourceAcceptFromMemory,
                    r.SourceProvider)
                {
                    // Passed, not read from the request's HttpContext: a generation also runs as
                    // a background job, where there is no request to read it from.
                    UserId = userId,
                    TopicConfirmed = r.TopicConfirmed,
                },
                ct);
            if (grounding.Status is GroundingStatus.Off || grounding.NeedsChoice) return (r, grounding);

            var pinned = r;
            if (string.IsNullOrWhiteSpace(r.LanguageName) && grounding.Language is { } language)
            {
                var spelled = r.LanguageNames.FirstOrDefault(
                    n => string.Equals(n, language, StringComparison.OrdinalIgnoreCase));
                if (spelled is not null) pinned = r with { LanguageNames = new[] { spelled } };
            }

            return (pinned with { Grounding = grounding.Source }, grounding);
        }

        /// <summary>
        /// Source mode writes in the material's own language, always. Any language the caller
        /// named is dropped, and the vocabulary the model may pick from shrinks to the one the
        /// material is in — so the prompt still asks for <c>"language"</c> and the browser reads
        /// it back through <c>extractQuizSuggestions</c>, exactly as in Topic mode, but there is
        /// only one right answer to give.
        ///
        /// <para>When the material is in neither supported language, or the caller's vocabulary
        /// lacks the detected one, this changes nothing and <see cref="ValidateContent"/> refuses
        /// the request. The copy-paste prompt (<see cref="BuildPrompt"/>) goes through here too,
        /// so it asks for the same thing.</para>
        /// </summary>
        private static AiGenerationRequest PinToSourceLanguage(AiGenerationRequest r)
        {
            var language = MatchSourceLanguage(r);
            return language is null
                ? r
                : r with { LanguageName = null, LanguageNames = new[] { language } };
        }

        /// <summary>
        /// The caller's own spelling of the material's language, or null when it is unsupported
        /// or the caller did not offer it. The caller's spelling, because that is the name the
        /// browser resolves back to a <c>QuestionLanguages</c> row.
        /// </summary>
        private static string? MatchSourceLanguage(AiGenerationRequest r)
        {
            var detected = SourceLanguageDetector.Detect(r.SourceText);
            return detected is null
                ? null
                : r.LanguageNames.FirstOrDefault(n => string.Equals(n, detected, StringComparison.OrdinalIgnoreCase));
        }

        /// <summary>
        /// Trims, drops blanks, de-duplicates and removes the seeded "Unspecified" row from a
        /// caller-supplied name list.
        ///
        /// <para>These lists are not data — they are the <b>vocabulary the model may choose
        /// from</b>, and everything in one is an answer we have promised to accept. "Unspecified"
        /// is not: a question may never be stored as it, and a quiz filed under it cannot be
        /// published. Offering it invites the one reply the API is obliged to reject, several
        /// hundred tokens after we could have said so for free.</para>
        ///
        /// <para>The frontend already omits it (<c>use-ai-quiz-draft.tsx</c>), so in practice this
        /// removes nothing. That is the point: the prompt is a server-side contract, and a caller
        /// is not where it gets enforced — a second client, a replayed request or a stale bundle
        /// would otherwise reopen it.</para>
        /// </summary>
        private static List<string> CleanNames(IReadOnlyList<string> names) =>
            names.Where(n => !string.IsNullOrWhiteSpace(n))
                 .Select(n => n.Trim())
                 .Where(n => !LookupDefaults.IsUnspecified(n))
                 .Distinct(StringComparer.OrdinalIgnoreCase)
                 .ToList();

        /// <summary>
        /// Semantic checks that need the normalised request. Returned as outcomes rather than
        /// thrown so the client gets a code it can switch on, like every other failure here.
        /// </summary>
        private static AiGenerationOutcome? ValidateContent(AiGenerationRequest r)
        {
            // Shape problems. Note AllowedTypes is checked AFTER normalisation, so this also
            // catches a client that sent only types we don't support — the DTO's MinLength(1)
            // can't see that.
            if (r.AllowedTypes.Count == 0)
                return AiGenerationOutcome.Fail(AiErrorCodes.InvalidRequest, "Pick at least one question type.");

            if (r.DifficultyNames.Count == 0)
                return AiGenerationOutcome.Fail(AiErrorCodes.InvalidRequest, "No difficulty levels were supplied.");

            // Either the user named a language, or we gave the model a list to choose from.
            // Neither means the questions would be written in whatever the model felt like and
            // we'd have nothing to resolve the answer against.
            if (string.IsNullOrWhiteSpace(r.LanguageName) && r.LanguageNames.Count == 0)
                return AiGenerationOutcome.Fail(AiErrorCodes.InvalidRequest, "No languages were supplied to choose from.");

            return r.Mode switch
            {
                AiGenerationMode.Topic when string.IsNullOrWhiteSpace(r.Topic) =>
                    AiGenerationOutcome.Fail(AiErrorCodes.EmptySource, "Tell the AI what the quiz should be about."),

                // 40 characters is not a threshold with a theory behind it — it is "shorter than
                // any real study material", and generating from a stray sentence wastes a slot.
                AiGenerationMode.Source when (r.SourceText?.Trim().Length ?? 0) < 40 =>
                    AiGenerationOutcome.Fail(AiErrorCodes.EmptySource, "Add some source material for the AI to work from."),

                // Normalise already pinned the vocabulary to the detected language; a miss here
                // means there was nothing to pin to. Free to refuse — no quota is reserved yet.
                AiGenerationMode.Source when MatchSourceLanguage(r) is null =>
                    AiGenerationOutcome.Fail(AiErrorCodes.UnsupportedLanguage, UnsupportedLanguageMessage),

                _ => null
            };
        }

        /// <summary>
        /// Fingerprints everything that affects the reply. Stored today for debugging and the
        /// budget trail; it becomes the response-cache key when caching lands (plan §9.5), which
        /// is why the options are in the hash and not just the text.
        /// </summary>
        private static string HashRequest(AiGenerationRequest r)
        {
            // Unit Separator: it cannot occur in any of the parts, so ("ab","c") and ("a","bc")
            // hash differently. An empty separator would let them collide.
            var material = string.Join(
                '\u001F',
                r.Mode,
                r.Topic ?? string.Empty,
                r.SourceText ?? string.Empty,
                r.LanguageName ?? string.Empty,
                string.Join(',', r.LanguageNames),
                string.Join(',', r.CategoryNames),
                string.Join(',', r.DifficultyNames),
                r.QuestionCount,
                string.Join(',', r.AllowedTypes),
                r.ExtraInstructions ?? string.Empty,
                r.Grounding?.Provider ?? string.Empty,
                r.Grounding?.Title ?? string.Empty,
                // A broad topic's title is the topic itself; its articles are what was read.
                string.Join('|', r.Grounding?.Parts.Select(p => p.Title) ?? Array.Empty<string>()),
                // The pages table facts came from; which rows is random, as an excerpt's place is.
                string.Join('|', r.Grounding?.FactSources.Select(p => p.Title) ?? Array.Empty<string>()),
                r.AddImages,
                r.TargetDifficulty ?? string.Empty);

            return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(material))).ToLowerInvariant();
        }

        /// <summary>Shared with the upload endpoint, so both say the same thing.</summary>
        public const string UnsupportedLanguageMessage =
            "Your material needs to be in English or Albanian. The questions are written in the same language as the material.";

        private static string? Truncate(string? value, int max) =>
            value is null ? null : value.Length <= max ? value : value[..max];

    }
}
