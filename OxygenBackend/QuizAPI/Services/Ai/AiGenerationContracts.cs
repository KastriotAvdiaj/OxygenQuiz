using QuizAPI.Services.Ai.Sources;

namespace QuizAPI.Services.Ai
{
    /// <summary>How the user asked for the quiz. Recorded on every usage row.</summary>
    public enum AiGenerationMode
    {
        /// <summary>Generated from a subject line alone — the model recalls the facts (plan §8).</summary>
        Topic = 0,

        /// <summary>
        /// Generated from user-supplied material, pasted or extracted from an uploaded file.
        /// Offered only when the vendor entry allows it (<see cref="AiOptions.SourceModeEnabled"/>).
        /// </summary>
        Source = 1,

        /// <summary>
        /// Not a quiz at all: an admin asked for colour palettes for a new category
        /// (docs/entities/category-palettes.md).
        ///
        /// <para>It shares this table because the <b>budget caps read from it</b>. A model call
        /// that spends money without leaving a row here is money the daily and monthly caps
        /// cannot see, which is how a cosmetic feature takes quiz generation down with it. The
        /// quiz-shaped columns — <c>Topic</c>, <c>SourceChars</c>, <c>QuestionsRequested</c>,
        /// <c>QuestionsReturned</c> — are left at their defaults on these rows, and nothing
        /// should read them without filtering on <c>Mode</c> first.</para>
        ///
        /// <para>Palette rows never occupy a quota slot: the slot count reads only Topic and Source
        /// rows (it read every Succeeded row until 2026-11-10, so a palette took one of an
        /// Admin's two daily quiz slots).</para>
        /// </summary>
        PaletteProposal = 2,

        /// <summary>
        /// An admin had a screenshot's questions read (docs/quiz/screenshot-import.md). One row per
        /// image: Succeeded counts against the per-image daily allowance, never against quiz
        /// generation's slots.
        /// </summary>
        ScreenshotImport = 3,

        /// <summary>
        /// Not a quiz: the small call that says whether a topic is one subject or a selection
        /// across many, and names the subjects (<see cref="TopicPlanner"/>,
        /// docs/quiz/ai-quiz-generation-flow.md §2f). Here for the same reason as a palette — the
        /// budget caps read this table — and, like one, it never takes a quota slot.
        /// </summary>
        TopicPlan = 4,
    }

    /// <summary>
    /// Where a generation has got to — real steps, reported as they start, for the background
    /// job's progress card (docs/quiz/ai-quiz-generation-flow.md §3c). Strings because they are
    /// stored on the job row and sent to the browser as they are.
    /// </summary>
    public static class AiGenerationStages
    {
        /// <summary>Accepted; a worker hasn't picked it up yet.</summary>
        public const string Queued = "Queued";

        /// <summary>Grounding: planning a broad topic, looking articles up. Skipped when there is nothing to look up.</summary>
        public const string FindingSources = "FindingSources";

        /// <summary>The model call that writes the questions — nearly all of the wait.</summary>
        public const string Writing = "Writing";

        /// <summary>Finished, one way or another.</summary>
        public const string Done = "Done";
    }

    /// <summary>Lifecycle of a quota reservation. See docs/quiz/ai-quiz-generation-flow.md §4.</summary>
    public enum AiGenerationStatus
    {
        /// <summary>Slot taken, generation in flight. Counts against the daily quota.</summary>
        Reserved = 0,

        /// <summary>Model replied with usable JSON. Counts against the daily quota.</summary>
        Succeeded = 1,

        /// <summary>
        /// Kept for rows we want to keep counting despite an imperfect result. Currently unused —
        /// every failure path releases instead. Present so the enum doesn't need a migration the
        /// first time we decide some failure *should* cost a slot.
        /// </summary>
        Failed = 2,

        /// <summary>Generation failed before the user got anything. Does NOT count against quota.</summary>
        Released = 3
    }

    /// <summary>
    /// The closed set of machine-readable failure codes. The frontend switches on these, so
    /// adding one is an API change: update docs/quiz/ai-quiz-generation-plan.md §6.2, the
    /// controller's status mapping, and the client's error copy together.
    /// </summary>
    public static class AiErrorCodes
    {
        public const string FeatureDisabled = "FeatureDisabled";
        public const string QuotaExceeded = "QuotaExceeded";
        public const string EmailNotVerified = "EmailNotVerified";

        /// <summary>
        /// The request is malformed — unknown mode, no question types, no difficulty names, no
        /// language. Distinct from <see cref="EmptySource"/>, which is about the *material*:
        /// the two need different copy, and the client should mostly never see either because
        /// it validates first.
        /// </summary>
        public const string InvalidRequest = "InvalidRequest";

        /// <summary>The user gave the model nothing to work from — no topic, or too little source text.</summary>
        public const string EmptySource = "EmptySource";
        public const string SourceTooLarge = "SourceTooLarge";

        /// <summary>An uploaded file whose text could not be read: wrong format, encrypted, or a scan with no text layer.</summary>
        public const string UnreadableSource = "UnreadableSource";

        /// <summary>
        /// The material is not in a language Source mode writes in — English or Albanian
        /// (<see cref="SourceLanguageDetector"/>). Refused before quota is touched.
        /// </summary>
        public const string UnsupportedLanguage = "UnsupportedLanguage";

        /// <summary>
        /// Not a failure: grounding needs the author — to finish the topic, pick its language or the
        /// article, or say whether to go on without a source
        /// (<see cref="AiGenerationOutcome.Grounding"/> holds the options). Asked before quota is
        /// reserved, so it costs nothing. The client adds the answer (<c>sourceLanguage</c>,
        /// <c>sourceTitle</c>, <c>topicConfirmed</c>…) and sends the request again.
        /// </summary>
        public const string SourceNeedsChoice = "SourceNeedsChoice";
        public const string ProviderUnavailable = "ProviderUnavailable";
        public const string ProviderTimeout = "ProviderTimeout";
        public const string ModelOutputInvalid = "ModelOutputInvalid";
    }

    /// <summary>
    /// What the caller asked for. Carries entity <b>names</b> only — never ids. The prompt has
    /// no business knowing our primary keys, and the browser resolves names back to ids using
    /// the machinery that already exists (docs/quiz/ai-quiz-creation-plan.md §2b).
    /// </summary>
    public sealed record AiGenerationRequest
    {
        public AiGenerationMode Mode { get; init; }

        /// <summary>Topic mode: the subject to write about.</summary>
        public string? Topic { get; init; }

        /// <summary>Source mode: the material to write from.</summary>
        public string? SourceText { get; init; }

        /// <summary>
        /// The language the user explicitly picked, if they picked one. When null or blank the
        /// model chooses from <see cref="LanguageNames"/> — normally the language the topic was
        /// typed in — and reports its choice back for a human to confirm.
        /// </summary>
        public string? LanguageName { get; init; }

        /// <summary>
        /// Language names that exist in the DB, so the model can only ever name one we already
        /// have. An unmatched value is discarded, never created.
        /// </summary>
        public IReadOnlyList<string> LanguageNames { get; init; } = Array.Empty<string>();

        /// <summary>
        /// Category names that exist in the DB. When non-empty the model is asked to pick the
        /// closest fit and the human confirms it in the review step — same strict-resolve,
        /// never-create rule as difficulties.
        /// </summary>
        public IReadOnlyList<string> CategoryNames { get; init; } = Array.Empty<string>();

        /// <summary>Difficulty names that exist in the DB. The model must pick from these.</summary>
        public IReadOnlyList<string> DifficultyNames { get; init; } = Array.Empty<string>();

        public int QuestionCount { get; init; }

        /// <summary>"MultipleChoice" | "TrueFalse" | "TypeTheAnswer". At least one.</summary>
        public IReadOnlyList<string> AllowedTypes { get; init; } = Array.Empty<string>();

        public string? ExtraInstructions { get; init; }

        /// <summary>
        /// Topic mode, grounding on: the language the author picked after being asked
        /// (<see cref="GroundingStatus.NeedsLanguage"/>). Separate from <see cref="LanguageName"/>
        /// so an answer to "which language?" is never mistaken for a standing choice elsewhere.
        /// </summary>
        public string? SourceLanguage { get; init; }

        /// <summary>Topic mode, grounding on: the article the author picked after being asked (<see cref="GroundingStatus.NeedsArticle"/>).</summary>
        public string? SourceTitle { get; init; }

        /// <summary>Which source <see cref="SourceTitle"/> came from — the candidate's <c>provider</c>.</summary>
        public string? SourceProvider { get; init; }

        /// <summary>Topic mode, grounding on: the author answered "none of these" — write from memory.</summary>
        public bool SourceDeclined { get; init; }

        /// <summary>Topic mode, grounding on: the source was down, or none fitted, and the author chose to write from memory anyway.</summary>
        public bool SourceAcceptFromMemory { get; init; }

        /// <summary>Topic mode, grounding on: the author was asked to finish the topic, and this is their answer (<see cref="GroundingStatus.NeedsTopic"/>).</summary>
        public bool TopicConfirmed { get; init; }

        /// <summary>
        /// <c>POST /ai-prompt</c> only: build the prompt grounded, as generation would. Off by
        /// default so the own-AI page keeps today's prompt until it can show the questions grounding
        /// may ask; the eval sets it. Generation grounds whenever <c>Ai:Source:Enabled</c> is on.
        /// </summary>
        public bool Ground { get; init; }

        /// <summary>
        /// Set by <see cref="AiGenerationService"/>, never by a caller: the article the prompt is
        /// written from. Null means a from-memory Topic prompt.
        /// </summary>
        public GroundedSource? Grounding { get; init; }
        /// <summary>
        /// The wizard's "Add images" switch, off by default (docs/media/media-pipeline.md, "AI-added
        /// images"). On, the model may give a question an image <b>search query</b> — never a URL;
        /// the browser resolves it through our own Commons/Pexels import.
        /// </summary>
        public bool AddImages { get; init; }

        /// <summary>
        /// The level the author chose on the wizard's difficulty slider, as one of
        /// <see cref="DifficultyNames"/> — or null, and then the model is given no level to aim at.
        ///
        /// <para>Until 2026-11-15 nothing was asked: the model rated each question as it pleased
        /// and the quiz was labelled with the middle of the lookup table, whatever was in it — an
        /// easy quiz came out labelled "Hard". With a level, the prompt aims the questions at it
        /// and the quiz carries the same name, so the label is what was asked for
        /// (docs/adr/0047-the-wizard-asks-how-hard.md).</para>
        ///
        /// <para>A name, like every other lookup at this boundary, and only one the request itself
        /// lists: anything else is dropped in normalisation. When it is set the client sends
        /// <see cref="DifficultyNames"/> ordered easiest to hardest, which the prompt then says.</para>
        /// </summary>
        public string? TargetDifficulty { get; init; }
    }

    /// <summary>Token counts as reported by the provider, for cost accounting.</summary>
    public sealed record AiTokenUsage(int InputTokens, int OutputTokens)
    {
        public static readonly AiTokenUsage Zero = new(0, 0);
    }

    /// <summary>
    /// The result of a generation attempt.
    ///
    /// Expected failures (quota, provider down, unusable model output) are values, not
    /// exceptions: they are ordinary outcomes of a request that worked, and modelling them as
    /// data keeps the 2.2 switch to a streamed terminal frame a pure serialisation change.
    /// Exceptions remain for genuine bugs.
    /// </summary>
    public sealed record AiGenerationOutcome
    {
        public bool Success { get; init; }

        /// <summary>
        /// On success: the model's JSON object as a string, shape <c>{ "questions": [...] }</c>.
        /// Deliberately NOT deserialised here — semantic validation belongs to the browser's
        /// parse-ai-output.ts, which already owns it (plan §5.2).
        /// </summary>
        public string? PayloadJson { get; init; }

        /// <summary>One of <see cref="AiErrorCodes"/> when <see cref="Success"/> is false.</summary>
        public string? ErrorCode { get; init; }

        /// <summary>User-facing message. Safe to display; never contains provider internals.</summary>
        public string? Message { get; init; }

        /// <summary>When the user may try again — set for quota exhaustion.</summary>
        public DateTime? RetryAfterUtc { get; init; }

        public AiTokenUsage Usage { get; init; } = AiTokenUsage.Zero;

        /// <summary>
        /// Remaining generations today, after this one. Null when the user has no daily cap
        /// (staff — see docs/quiz/ai-quiz-generation-flow.md §4a) or when not applicable.
        /// </summary>
        public int? QuotaRemaining { get; init; }

        /// <summary>
        /// What grounding concluded for this request: the article written from, the reason there
        /// is none, or — with <see cref="AiErrorCodes.SourceNeedsChoice"/> — the question to put to
        /// the author. <see cref="GroundingResult.Off"/> when grounding is switched off.
        /// </summary>
        public GroundingResult Grounding { get; init; } = GroundingResult.Off;

        // The model's quiz-level title / category / language are NOT pulled out here. They ride
        // inside PayloadJson and the browser reads them with `extractQuizSuggestions`, because
        // that is the one place both the generated and the pasted reply pass through. Doing it
        // server-side enriched only the generated one, which is the bug described in
        // docs/quiz/ai-quiz-generation-flow.md §3b.

        public static AiGenerationOutcome Ok(
            string payloadJson,
            AiTokenUsage usage,
            int? quotaRemaining,
            GroundingResult? grounding = null) =>
            new()
            {
                Success = true,
                PayloadJson = payloadJson,
                Usage = usage,
                QuotaRemaining = quotaRemaining,
                Grounding = grounding ?? GroundingResult.Off,
            };

        public static AiGenerationOutcome NeedsChoice(GroundingResult grounding) =>
            new()
            {
                Success = false,
                ErrorCode = AiErrorCodes.SourceNeedsChoice,
                Message = grounding.Status switch
                {
                    GroundingStatus.NeedsLanguage =>
                        "Is this quiz in English or Albanian? Pick one and we'll find a source in that language.",
                    GroundingStatus.SourceUnavailable =>
                        $"{SourceNames(grounding.Unreachable)} can't be reached right now. Try again in a minute, or let the AI write from memory — those questions are much more likely to contain mistakes.",
                    GroundingStatus.NeedsTopic =>
                        grounding.Question ?? "That topic looks unfinished. Say a bit more about what the quiz should cover.",
                    GroundingStatus.NoSource =>
                        "We couldn't find an article for that topic. Try wording it differently, or let the AI write from memory — those questions are much more likely to contain mistakes.",
                    _ => "That topic could mean more than one thing. Pick the article the quiz should come from.",
                },
                Grounding = grounding,
            };

        private static string SourceNames(IReadOnlyList<string> providers)
        {
            var names = providers
                .Select(p => p == Sources.MicrosoftLearnSourceProvider.ProviderName ? "Microsoft Learn" : "Wikipedia")
                .Distinct()
                .ToList();
            return names.Count == 0 ? "The source" : string.Join(" and ", names);
        }

        public static AiGenerationOutcome Fail(string code, string message, DateTime? retryAfterUtc = null) =>
            new() { Success = false, ErrorCode = code, Message = message, RetryAfterUtc = retryAfterUtc };
    }

    /// <summary>
    /// Thrown by an <see cref="IQuizAiProvider"/> when the upstream call fails in a way the
    /// orchestrator should turn into a user-facing code rather than a 500.
    /// </summary>
    public sealed class AiProviderException : Exception
    {
        public AiProviderException(string errorCode, string message, Exception? inner = null, int? upstreamStatus = null)
            : base(message, inner)
        {
            ErrorCode = errorCode;
            UpstreamStatus = upstreamStatus;
        }

        /// <summary>
        /// The vendor's HTTP status when it refused the call, so a caller can tell a bad key
        /// (401/403 — retrying never helps) from an outage. The code stays ProviderUnavailable for
        /// both, so every existing mapping of codes is unchanged.
        /// </summary>
        public int? UpstreamStatus { get; }

        /// <summary>One of <see cref="AiErrorCodes"/>.</summary>
        public string ErrorCode { get; }
    }
}
