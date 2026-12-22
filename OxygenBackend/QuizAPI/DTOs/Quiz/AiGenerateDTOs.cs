using System.ComponentModel.DataAnnotations;
using QuizAPI.Services.Ai;
using QuizAPI.Services.Ai.Sources;

namespace QuizAPI.DTOs.Quiz
{
    /// <summary>
    /// Payload for <c>POST /api/quiz/ai-generate</c> and <c>POST /api/quiz/ai-prompt</c>.
    ///
    /// <b>No entity ids cross this boundary.</b> Difficulties and the language arrive as names,
    /// exactly as the copy-paste prompt has always carried them, and the browser resolves them
    /// back to ids with machinery that already exists. That is what makes "the AI flow can never
    /// create an entity" true by construction rather than by review
    /// (docs/quiz/ai-quiz-creation-plan.md §2b).
    ///
    /// Slice 2.0 is JSON-only. Source material arrives as text; file upload and the multipart
    /// shape land in 2.3 (plan §12).
    /// </summary>
    public class AiGenerateCM
    {
        /// <summary>"Topic" or "Source". Unrecognised values are rejected, never defaulted —
        /// silently generating from the wrong mode would be a confusing failure.</summary>
        [Required]
        public string Mode { get; set; } = nameof(AiGenerationMode.Topic);

        /// <summary>Topic mode: what the quiz is about.</summary>
        [MaxLength(200, ErrorMessage = "The topic can be at most 200 characters.")]
        public string? Topic { get; set; }

        /// <summary>Source mode: the material to build questions from.</summary>
        [MaxLength(40_000)]
        public string? SourceText { get; set; }

        /// <summary>
        /// The language the user explicitly picked. Optional: leave it out and the model chooses
        /// from <see cref="LanguageNames"/> — normally the language the topic was typed in — and
        /// reports its choice back for the user to confirm.
        /// </summary>
        [MaxLength(100)]
        public string? LanguageName { get; set; }

        /// <summary>
        /// Language names that exist in the DB. Required when <see cref="LanguageName"/> is
        /// omitted, since the model can only pick from names we hand it.
        /// </summary>
        public List<string> LanguageNames { get; set; } = new();

        /// <summary>
        /// Category names that exist in the DB. Send them and the model suggests the closest fit
        /// for the user to confirm; omit them and the category stays the user's to pick.
        /// </summary>
        public List<string> CategoryNames { get; set; } = new();

        /// <summary>Difficulty names that exist in the DB. The model must choose from these.</summary>
        [Required]
        [MinLength(1, ErrorMessage = "At least one difficulty name is required.")]
        public List<string> DifficultyNames { get; set; } = new();

        [Range(1, 30)]
        public int QuestionCount { get; set; } = 10;

        [Required]
        [MinLength(1, ErrorMessage = "Pick at least one question type.")]
        public List<string> AllowedTypes { get; set; } = new();

        [MaxLength(500)]
        public string? ExtraInstructions { get; set; }

        /// <summary>The author's answer to "English or Albanian?" (grounding, <c>SourceNeedsChoice</c>).</summary>
        [MaxLength(100)]
        public string? SourceLanguage { get; set; }

        /// <summary>The author's answer to "which article?" (grounding, <c>SourceNeedsChoice</c>).</summary>
        [MaxLength(300)]
        public string? SourceTitle { get; set; }

        /// <summary>Which source the picked article is from — the candidate's <c>provider</c>. Absent means Wikipedia.</summary>
        [MaxLength(50)]
        public string? SourceProvider { get; set; }

        /// <summary>The author's answer "none of these" to "which article?" — generate from memory.</summary>
        public bool SourceDeclined { get; set; }

        /// <summary>The source was down, or nothing fitted; the author chose to write from memory.</summary>
        public bool SourceAcceptFromMemory { get; set; }

        /// <summary>The author's answer to <c>NeedsTopic</c>: <see cref="Topic"/>, finished or left as it was. Not asked again.</summary>
        public bool TopicConfirmed { get; set; }

        /// <summary><c>ai-prompt</c> only: ground the prompt as generation would. See <see cref="AiGenerationRequest.Ground"/>.</summary>
        public bool Ground { get; set; }
        /// <summary>Ask for image search queries on the questions an image helps. Off by default.</summary>
        public bool AddImages { get; set; }

        /// <summary>
        /// The level the author asked for, by name — one of <see cref="DifficultyNames"/>, which
        /// then arrive ordered from easiest to hardest. See <see cref="AiGenerationRequest.TargetDifficulty"/>.
        /// </summary>
        [MaxLength(100)]
        public string? TargetDifficulty { get; set; }

        /// <summary>
        /// Maps to the service contract. Returns null when <see cref="Mode"/> is not a known mode,
        /// which the controller turns into a 400.
        /// </summary>
        public AiGenerationRequest? ToServiceRequest()
        {
            if (!Enum.TryParse<AiGenerationMode>(Mode, ignoreCase: true, out var mode))
                return null;

            return new AiGenerationRequest
            {
                Mode = mode,
                Topic = Topic,
                SourceText = SourceText,
                LanguageName = LanguageName,
                LanguageNames = LanguageNames,
                CategoryNames = CategoryNames,
                DifficultyNames = DifficultyNames,
                QuestionCount = QuestionCount,
                AllowedTypes = AllowedTypes,
                ExtraInstructions = ExtraInstructions,
                SourceLanguage = SourceLanguage,
                SourceTitle = SourceTitle,
                SourceProvider = SourceProvider,
                SourceDeclined = SourceDeclined,
                SourceAcceptFromMemory = SourceAcceptFromMemory,
                TopicConfirmed = TopicConfirmed,
                Ground = Ground,
                AddImages = AddImages,
                TargetDifficulty = TargetDifficulty,
            };
        }
    }

    /// <summary>
    /// <c>POST /api/quiz/ai-jobs</c>: the same request as <see cref="AiGenerateCM"/>, run in the
    /// background (docs/quiz/ai-quiz-generation-flow.md §3c).
    /// </summary>
    public class AiJobCM : AiGenerateCM
    {
        /// <summary>
        /// The page the author is on — a path inside the app. The "your quiz is ready"
        /// notification links back to it, since the wizard lives under two dashboards. Anything
        /// that isn't an in-app path is dropped.
        /// </summary>
        [MaxLength(200)]
        public string? ReturnPath { get; set; }
    }

    /// <summary>
    /// What grounding concluded, on every response that went through it
    /// (docs/quiz/ai-quiz-generation-flow.md §2e). Absent when grounding is off.
    /// </summary>
    public class AiGroundingDTO
    {
        /// <summary>"Grounded", "Ungrounded", "NeedsLanguage", "NeedsArticle", "SourceUnavailable", "NeedsTopic" or "NoSource".</summary>
        public string Status { get; set; } = string.Empty;

        /// <summary>The language settled on, when one was.</summary>
        public string? Language { get; set; }

        /// <summary>Ungrounded or NoSource: "too-thin", "not-found", "unavailable", "declined" or "no-source-for-language".</summary>
        public string? Reason { get; set; }

        /// <summary>Grounded: the article. Its text is what the browser checks each <c>sourceQuote</c> against.</summary>
        public AiGroundedSourceDTO? Source { get; set; }

        /// <summary>NeedsArticle: the articles to choose between, best first.</summary>
        public List<AiSourceCandidateDTO>? Articles { get; set; }

        /// <summary>NeedsLanguage: the languages to choose between.</summary>
        public List<string>? Languages { get; set; }

        /// <summary>SourceUnavailable, or Ungrounded "unavailable": which sources were down ("wikipedia", "microsoft-learn").</summary>
        public List<string>? Unreachable { get; set; }

        /// <summary>NeedsTopic: what to ask, in the quiz's language. Null for the wizard's own words.</summary>
        public string? Question { get; set; }

        /// <summary>NeedsTopic: finished topics to choose between. Null when there are none.</summary>
        public List<string>? Suggestions { get; set; }

        public static AiGroundingDTO? From(GroundingResult g) => g.Status == GroundingStatus.Off ? null : new()
        {
            Status = g.Status.ToString(),
            Language = g.Language,
            Reason = g.Reason,
            Source = g.Source is null ? null : new AiGroundedSourceDTO
            {
                Provider = g.Source.Provider,
                Title = g.Source.Title,
                Url = g.Source.Url,
                Text = g.Source.Text,
                Language = g.Source.Language,
                WikidataFacts = g.Source.WikidataFacts,
                FactCount = g.Source.FactCount,
                FactSources = g.Source.FactSources.Count > 0
                    ? g.Source.FactSources.Select(p => new AiGroundedFactSourceDTO
                    {
                        Provider = p.Provider, Title = p.Title, Url = p.Url, Licence = p.Licence, Facts = p.Facts,
                    }).ToList()
                    : null,
                Parts = g.Source.IsCompound
                    ? g.Source.Parts.Select(p => new AiGroundedSourcePartDTO
                    {
                        Provider = p.Provider, Title = p.Title, Url = p.Url,
                    }).ToList()
                    : null,
            },
            Articles = g.Status == GroundingStatus.NeedsArticle
                ? g.Candidates.Select(c => new AiSourceCandidateDTO
                {
                    Title = c.Title, Words = c.Words, Url = c.Url, Provider = c.Provider, Key = c.FetchKey,
                }).ToList()
                : null,
            Languages = g.Status == GroundingStatus.NeedsLanguage ? g.Languages.ToList() : null,
            Unreachable = g.Unreachable.Count > 0 ? g.Unreachable.ToList() : null,
            Question = g.Question,
            Suggestions = g.Suggestions.Count > 0 ? g.Suggestions.ToList() : null,
        };
    }

    public class AiGroundedSourceDTO
    {
        /// <summary>The source tier, e.g. "wikipedia".</summary>
        public string Provider { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        /// <summary>Carries the CC BY-SA attribution; the review links to it.</summary>
        public string? Url { get; set; }
        public string Text { get; set; } = string.Empty;
        public string Language { get; set; } = string.Empty;

        /// <summary>How many Wikidata facts follow the article in <see cref="Text"/> — the review says so.</summary>
        public int WikidataFacts { get; set; }

        /// <summary>
        /// How many table facts are in <see cref="Text"/> (docs/quiz/table-facts.md): after the
        /// article(s), or all of it when <see cref="Provider"/> is <c>facts</c>.
        /// </summary>
        public int FactCount { get; set; }

        /// <summary>The pages those facts came from — named, linked and credited by the review. Null when none.</summary>
        public List<AiGroundedFactSourceDTO>? FactSources { get; set; }

        /// <summary>
        /// A broad topic's articles, in the order they appear in <see cref="Text"/> — what the
        /// review names and links. Null for an ordinary one-article source, where
        /// <see cref="Title"/> and <see cref="Url"/> are the article's own; here Title is the
        /// author's topic and Url is null (docs/quiz/ai-quiz-generation-flow.md §2f).
        /// </summary>
        public List<AiGroundedSourcePartDTO>? Parts { get; set; }
    }

    public class AiGroundedFactSourceDTO
    {
        /// <summary>"wikipedia" today.</summary>
        public string Provider { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        /// <summary>The page — the attribution.</summary>
        public string? Url { get; set; }
        public string? Licence { get; set; }
        /// <summary>How many of its rows the generation read.</summary>
        public int Facts { get; set; }
    }

    public class AiGroundedSourcePartDTO
    {
        public string Provider { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public string? Url { get; set; }
    }

    public class AiSourceCandidateDTO
    {
        public string Title { get; set; } = string.Empty;
        public int Words { get; set; }
        public string? Url { get; set; }

        /// <summary>"wikipedia" or "microsoft-learn" — sent back as <c>sourceProvider</c> when picked.</summary>
        public string Provider { get; set; } = "wikipedia";

        /// <summary>What to send back as <c>sourceTitle</c> when picked: the title on Wikipedia, the URL on Learn.</summary>
        public string Key { get; set; } = string.Empty;
    }

    /// <summary>
    /// Success shape. <see cref="Questions"/> is the model's raw JSON array, forwarded untouched
    /// for the browser's <c>parse-ai-output.ts</c> to validate — the same parser, and the same
    /// drop-with-reasons behaviour, that a pasted reply goes through (plan §5.2).
    /// </summary>
    public class AiGenerateResponse
    {
        /// <summary>The <c>{ "questions": [...] }</c> object, serialised as JSON.</summary>
        public string Payload { get; set; } = string.Empty;

        // No suggestion fields here. The model's title / category / language stay inside
        // Payload and the browser reads them with `extractQuizSuggestions`, because that is the
        // one place a generated reply and a pasted one both pass through. Lifting them out
        // server-side enriched only the generated path — see the note in
        // docs/quiz/ai-quiz-generation-flow.md §3b.

        /// <summary>Generations left today after this one, or <c>null</c> when unlimited.</summary>
        public int? QuotaRemaining { get; set; }

        public int InputTokens { get; set; }
        public int OutputTokens { get; set; }

        /// <summary>What grounding concluded; null when grounding is off.</summary>
        public AiGroundingDTO? Grounding { get; set; }
    }

    /// <summary>
    /// Failure shape. <see cref="Code"/> is a closed set (<see cref="AiErrorCodes"/>) the client
    /// switches on; <see cref="Message"/> is already user-facing and safe to display.
    /// </summary>
    public class AiGenerateErrorResponse
    {
        public string Code { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;

        /// <summary>Set for quota exhaustion: when the daily window rolls over.</summary>
        public DateTime? RetryAfter { get; set; }

        /// <summary>Kept so the shared axios error interceptor surfaces the message verbatim.</summary>
        public bool IsCustomMessage { get; set; } = true;

        /// <summary><c>SourceNeedsChoice</c>: the question to put to the author.</summary>
        public AiGroundingDTO? Grounding { get; set; }
    }

    public class AiQuotaResponse
    {
        /// <summary>
        /// Whether a generation would be attempted at all: the <c>Ai:Enabled</c> kill switch
        /// <em>and</em> the daily/30-day spend caps. False means every generate call would
        /// return <c>FeatureDisabled</c>, so the client disables the button and points at the
        /// copy-paste path instead of letting someone press it into a 503.
        /// </summary>
        public bool Enabled { get; set; }

        /// <summary>Daily allowance, or <c>null</c> for unlimited (staff). The UI branches on this.</summary>
        public int? Limit { get; set; }

        /// <summary>Slots spent today. Counted even when unlimited, so cost stays attributable.</summary>
        public int Used { get; set; }

        /// <summary>Slots left, or <c>null</c> when unlimited.</summary>
        public int? Remaining { get; set; }

        public DateTime ResetsAt { get; set; }

        /// <summary>
        /// The model that would run this generation, e.g. <c>deepseek-v4-flash</c>. Shown in the
        /// wizard so the user can see what wrote their questions, and so a change of vendor is
        /// visible in the product rather than only in <c>appsettings</c>.
        ///
        /// <para><c>null</c> when generation is unavailable — naming a model we are not about to
        /// call would be a claim, not information. The client treats null as "say nothing".</para>
        /// </summary>
        public string? Model { get; set; }

        /// <summary>
        /// Whether "from my material" is offered: <see cref="Enabled"/> and the configured model
        /// is allowed to write from a user's own material (<c>AiVendorOptions.AllowsSourceMode</c>).
        /// False shows the option as "Coming soon". The generate and upload endpoints refuse it
        /// independently — this only stops the UI offering something that would be refused.
        /// </summary>
        public bool SourceModeEnabled { get; set; }
    }

    /// <summary>
    /// <c>POST /api/quiz/ai-source</c>: an uploaded file, read. The browser shows <see cref="Text"/>
    /// for review and sends it back unchanged as <c>sourceText</c>, so generation and the quote
    /// check see exactly what the user saw.
    /// </summary>
    public class AiSourceResponse
    {
        public string Text { get; set; } = string.Empty;

        /// <summary>The file held more than <c>Ai:MaxSourceChars</c>; only the start was kept.</summary>
        public bool Truncated { get; set; }

        /// <summary>"English" or "Albanian" — the language the questions will be written in.</summary>
        public string Language { get; set; } = string.Empty;
    }
}
