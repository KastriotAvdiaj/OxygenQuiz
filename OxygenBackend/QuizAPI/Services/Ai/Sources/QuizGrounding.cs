using Microsoft.Extensions.Options;

namespace QuizAPI.Services.Ai.Sources
{
    public enum GroundingStatus
    {
        /// <summary><c>Ai:Source:Enabled</c> is false. Generation runs exactly as before grounding existed.</summary>
        Off = 0,

        /// <summary>An article was found and goes into the prompt.</summary>
        Grounded = 1,

        /// <summary>The topic's language could not be told; the author picks English or Albanian.</summary>
        NeedsLanguage = 2,

        /// <summary>The search was not confident; the author picks one of <see cref="GroundingResult.Candidates"/>.</summary>
        NeedsArticle = 3,

        /// <summary>
        /// No usable source — too thin, not found, unreachable, or no source for the language. The
        /// generation runs from memory and says so; <see cref="GroundingResult.Reason"/> says why.
        /// </summary>
        Ungrounded = 4,

        /// <summary>
        /// The source could not be reached. Asked rather than decided: writing from memory instead
        /// is a materially worse quiz (the 2026-10-29 eval: 15% wrong from memory against 4% from
        /// an article, on the same topics), and the user may rather wait a minute. They answer with
        /// <see cref="GroundingAnswers.AcceptFromMemory"/> or try again.
        /// </summary>
        SourceUnavailable = 5,

        /// <summary>
        /// The topic is unfinished or names nothing: the author finishes it, picks one of
        /// <see cref="GroundingResult.Suggestions"/>, or says to use it as it is
        /// (<see cref="GroundingAnswers.TopicConfirmed"/>).
        /// </summary>
        NeedsTopic = 6,

        /// <summary>
        /// Nothing usable was found (<see cref="GroundingResult.Reason"/> says why). Asked for the
        /// same reason an outage is: from memory is a materially worse quiz, and here a better
        /// worded topic often finds the article. Answered with
        /// <see cref="GroundingAnswers.AcceptFromMemory"/>, or by changing the topic.
        /// </summary>
        NoSource = 7,
    }

    /// <summary>The article a grounded generation is written from.</summary>
    /// <param name="Provider">Which source tier, e.g. <c>wikipedia</c>.</param>
    /// <param name="Text">What the model reads, already cut to <see cref="SourceOptions.MaxSourceChars"/>.</param>
    /// <param name="Language">"English" or "Albanian" — the language the questions are written in.</param>
    /// <param name="Text">What the model reads and the quote check matches: the article, then — for a
    /// Wikipedia article — the facts Wikidata holds about its subject (<see cref="WikidataFacts"/>).</param>
    public sealed record GroundedSource(string Provider, string Title, string? Url, string Text, string Language)
    {
        /// <summary>
        /// The provider of a source made of facts alone — no article fitted the topic, and a list
        /// article's tables did (docs/quiz/table-facts.md).
        /// </summary>
        public const string FactsProvider = "facts";

        /// <summary>How many Wikidata facts follow the article in <see cref="Text"/>; 0 when none.</summary>
        public int WikidataFacts { get; init; }

        /// <summary>
        /// How many table facts are in <see cref="Text"/> — after the article(s), or the whole text
        /// when <see cref="Provider"/> is <see cref="FactsProvider"/>. 0 when none.
        /// </summary>
        public int FactCount { get; init; }

        /// <summary>The pages those facts came from: what the review names, links and credits.</summary>
        public IReadOnlyList<FactSourceRef> FactSources { get; init; } = Array.Empty<FactSourceRef>();

        public bool IsFactsOnly => Provider == FactsProvider;

        /// <summary>
        /// A broad topic's articles (docs/quiz/ai-quiz-generation-flow.md §2f). When set, this is a
        /// <b>compound</b> source: <see cref="Title"/> is the author's topic, <see cref="Url"/> is
        /// null, and <see cref="Text"/> is every part's opening under a <c>[S1] Title</c> marker
        /// line — one text, so the prompt and the quote check treat it exactly like one article.
        /// Empty for an ordinary one-article source.
        /// </summary>
        public IReadOnlyList<GroundedSourcePart> Parts { get; init; } = Array.Empty<GroundedSourcePart>();

        public bool IsCompound => Parts.Count > 1;
    }

    /// <summary>One article of a compound source: what the review names and links (the attribution).</summary>
    public sealed record GroundedSourcePart(string Provider, string Title, string? Url);

    public sealed record GroundingResult
    {
        public required GroundingStatus Status { get; init; }

        /// <summary>The language decided on, when one was — even for an ungrounded result.</summary>
        public string? Language { get; init; }

        public GroundedSource? Source { get; init; }

        /// <summary><see cref="GroundingStatus.NeedsArticle"/>: the articles to choose between.</summary>
        public IReadOnlyList<SourceCandidate> Candidates { get; init; } = Array.Empty<SourceCandidate>();

        /// <summary><see cref="GroundingStatus.NeedsLanguage"/>: the languages to choose between.</summary>
        public IReadOnlyList<string> Languages { get; init; } = Array.Empty<string>();

        /// <summary><see cref="GroundingStatus.NeedsTopic"/>: what to ask, in the quiz's language; null for the wizard's own words.</summary>
        public string? Question { get; init; }

        /// <summary><see cref="GroundingStatus.NeedsTopic"/>: finished topics to choose between. May be empty.</summary>
        public IReadOnlyList<string> Suggestions { get; init; } = Array.Empty<string>();

        /// <summary><see cref="GroundingStatus.Ungrounded"/> or <see cref="GroundingStatus.NoSource"/>: a short machine-readable why.</summary>
        public string? Reason { get; init; }

        /// <summary>
        /// Sources that could not be reached (<see cref="IQuizSourceProvider.Name"/>) — what the
        /// outage question names. Empty unless one was down.
        /// </summary>
        public IReadOnlyList<string> Unreachable { get; init; } = Array.Empty<string>();

        /// <summary>The article that was considered and rejected (thin), for the review to link to.</summary>
        public string? ConsideredTitle { get; init; }

        public bool NeedsChoice =>
            Status is GroundingStatus.NeedsLanguage or GroundingStatus.NeedsArticle or GroundingStatus.SourceUnavailable
                or GroundingStatus.NeedsTopic or GroundingStatus.NoSource;

        public static readonly GroundingResult Off = new() { Status = GroundingStatus.Off };
    }

    /// <summary>What the author has already answered, when they come back after being asked.</summary>
    /// <param name="Language">The quiz's language: named by the author, or picked when asked.</param>
    /// <param name="ArticleTitle">The article picked from a <see cref="GroundingStatus.NeedsArticle"/> list.</param>
    /// <param name="Declined">
    /// "None of these": the author looked at the articles and none is right. The generation runs
    /// from memory — for topics Wikipedia has no good article for, the honest answer.
    /// </param>
    /// <param name="AcceptFromMemory">
    /// No source could be used and the author chose to go ahead from memory: it couldn't be reached
    /// (<see cref="GroundingStatus.SourceUnavailable"/>) or nothing fitted (<see cref="GroundingStatus.NoSource"/>).
    /// </param>
    /// <param name="ArticleProvider">
    /// Which source <paramref name="ArticleTitle"/> is from — the candidate's provider. Null means
    /// the first source for the language, which is how answers from before there were two read.
    /// </param>
    public sealed record GroundingAnswers(
        string? Language, string? ArticleTitle, bool Declined = false, bool AcceptFromMemory = false,
        string? ArticleProvider = null)
    {
        /// <summary>
        /// Who the generation is for — not an answer, but it travels with them: the topic plan
        /// writes a ledger row and remembers an author's earlier draws (<see cref="TopicPlanner"/>).
        /// Null means nothing is planned.
        /// </summary>
        public Guid? UserId { get; init; }

        /// <summary>
        /// The author has been asked about the topic once (<see cref="GroundingStatus.NeedsTopic"/>)
        /// and this is their answer, changed or not. Never asked twice.
        /// </summary>
        public bool TopicConfirmed { get; init; }
    }

    public interface IQuizGrounding
    {
        Task<GroundingResult> GroundAsync(string topic, GroundingAnswers answers, CancellationToken ct);
    }

    /// <summary>
    /// Phase 2b's front half: which source a Topic-mode generation is written from, or what to ask
    /// the author first. Proposal and measurements:
    /// docs/proposals/topic-disambiguation-and-source-tiers.md; how it fits the request:
    /// docs/quiz/ai-quiz-generation-flow.md §2e.
    ///
    /// <para><b>Order.</b> Language first, because it decides which edition to search. The topic's
    /// own words (<see cref="TopicLanguage"/>), then — only when they are silent — whether exactly
    /// that title exists in one edition and not the other. Either way unsure: ask. Then the
    /// article: from the first source that serves the language, and from the others only when
    /// that one isn't sure (<see cref="SourceRouting.Settles"/>); asking again when nothing is
    /// confident.</para>
    ///
    /// <para><b>Broad topics.</b> Before the article is looked for, <see cref="ITopicPlanner"/> says
    /// whether the topic is one subject or a selection across many ("General knowledge"). A broad
    /// topic never asks "which article?": its subtopics are each looked up, the clear matches are
    /// read together as one compound source, and the rest are dropped (§2f, ADR 0045). An author
    /// who already picked an article is past that question, so nothing is planned.</para>
    ///
    /// <para><b>Unclear topics.</b> The same plan may say the topic isn't one yet. Then the author is
    /// asked, once, before anything is looked up (ADR 0054).</para>
    ///
    /// <para><b>Never fatal.</b> A source that is thin, missing or down never fails a generation:
    /// the author is asked whether to go ahead from memory, and a yes is ungrounded, not refused —
    /// grounding improves generation, it is not a precondition for it. Asking is the only outcome that stops a generation, and it happens before any quota is
    /// reserved.</para>
    /// </summary>
    public sealed class QuizGrounding : IQuizGrounding
    {
        private readonly IReadOnlyList<IQuizSourceProvider> _providers;
        private readonly SourceOptions _options;

        private readonly IWikidataFacts? _facts;
        private readonly ITopicPlanner? _planner;
        private readonly ITopicFacts? _topicFacts;

        /// <param name="facts">Adds Wikidata's facts under a Wikipedia article. Optional: without it
        /// the article goes alone, which is also what happens when Wikidata doesn't answer in time.</param>
        /// <param name="planner">Tells a broad topic from a single subject. Optional: without it
        /// every topic is one subject, as before 2026-11-12.</param>
        /// <param name="topicFacts">Adds rows from the topic's Wikipedia list article, and grounds a
        /// topic on them alone when no article fits (ADR 0051). Optional: without it, articles only,
        /// as before 2026-12-10.</param>
        public QuizGrounding(
            IEnumerable<IQuizSourceProvider> providers, IOptions<SourceOptions> options,
            IWikidataFacts? facts = null, ITopicPlanner? planner = null,
            ITopicFacts? topicFacts = null,
            // For tests: a seeded excerpt. The container has no Random registered, so this is null there.
            Random? random = null)
        {
            _providers = providers.ToList();
            _options = options.Value;
            _facts = facts;
            _planner = planner;
            _topicFacts = topicFacts;
            _random = random ?? Random.Shared;
        }

        private readonly Random _random;

        /// <summary>
        /// A Wikipedia article with the facts Wikidata holds about its subject added below it — the
        /// names and numbers a model gets wrong most. In the same text, so the prompt treats them as
        /// source material and the quote check accepts a question that quotes one.
        /// </summary>
        private async Task<GroundedSource> WithFactsAsync(GroundedSource source, CancellationToken ct)
        {
            if (_facts is null || source.Provider != "wikipedia") return source;
            var block = await _facts.ForArticleAsync(source.Language, source.Title, ct);
            return block is null
                ? source
                : source with { Text = $"{source.Text}\n\n{block.Text}", WikidataFacts = block.Count };
        }

        /// <summary>
        /// The topic's facts, asked for as soon as the language is known so the fetch runs while the
        /// article is being looked up — the page can take seconds (docs/quiz/table-facts.md).
        /// Awaited only where it is used; a question to the author simply never awaits it.
        /// </summary>
        private Task<FactSample?> StartFacts(string topic, string language, CancellationToken ct) =>
            _topicFacts is null ? Task.FromResult<FactSample?>(null) : _topicFacts.FindAsync(topic, language, ct);

        /// <summary>
        /// The source with the topic's facts added after it. In the same text for the same reason
        /// Wikidata's facts are: the prompt reads them as material and the quote check finds a
        /// question's quote in them.
        /// </summary>
        private static async Task<GroundedSource> WithTopicFactsAsync(GroundedSource source, Task<FactSample?> facts)
        {
            var sample = await facts;
            return sample is null
                ? source
                : source with { Text = $"{source.Text}\n\n{sample.Text}", FactCount = sample.Count, FactSources = sample.Sources };
        }

        /// <summary>
        /// Grounded on the topic's facts alone, when no article could be used and the facts number at
        /// least <see cref="TableFactsOptions.MinFactsAlone"/> — or null, and the caller goes on as it
        /// would have. "World Cup finals" has no article that holds every final; its list does.
        /// </summary>
        private async Task<GroundingResult?> FromTopicFactsAsync(
            string topic, string language, Task<FactSample?> facts, IReadOnlyList<string>? unreachable = null)
        {
            var sample = await facts;
            if (sample is null || sample.Count < Math.Max(1, _options.TableFacts.MinFactsAlone)) return null;
            return new GroundingResult
            {
                Status = GroundingStatus.Grounded,
                Language = language,
                Unreachable = unreachable ?? Array.Empty<string>(),
                Source = new GroundedSource(
                    GroundedSource.FactsProvider, topic.Trim(),
                    sample.Sources.Count == 1 ? sample.Sources[0].Url : null, sample.Text, language)
                {
                    FactCount = sample.Count,
                    FactSources = sample.Sources,
                },
            };
        }

        public async Task<GroundingResult> GroundAsync(string topic, GroundingAnswers answers, CancellationToken ct)
        {
            if (!_options.Enabled || string.IsNullOrWhiteSpace(topic)) return GroundingResult.Off;

            // ── Language. A language the author named is an instruction: one with no source means
            // no grounding, not a guess at another language (proposal §4d — no translating).
            if (!string.IsNullOrWhiteSpace(answers.Language) && Supported(answers.Language) is null)
                return Ungrounded(answers.Language.Trim(), "no-source-for-language");

            var language = Supported(answers.Language) ?? TopicLanguage.Guess(topic)
                           ?? await LanguageFromTitlesAsync(topic, ct);
            if (language is null)
                return new GroundingResult
                {
                    Status = GroundingStatus.NeedsLanguage,
                    Languages = SourceLanguageDetector.Supported,
                };

            // Started now, awaited where used: the list page loads while the article is looked up.
            var facts = StartFacts(topic, language, ct);

            // "None of these" turns down the articles, not the facts: a list the topic has is still
            // better material than memory.
            if (answers.Declined) return await FromTopicFactsAsync(topic, language, facts) ?? Ungrounded(language, "declined");

            // ── Source. The first source for the language (Wikipedia) is asked; the others only
            // when it isn't sure (ADR 0039), and SourceRouting picks between what came back. A
            // picked article goes back to the source it came from.
            var providers = _providers.Where(p => p.SupportsLanguage(language)).ToList();
            if (providers.Count == 0)
                return Ungrounded(language, "no-source-for-language");

            // ── Broad or single. Only while no article has been picked: a pick answers a question
            // that is only ever asked about a single subject.
            if (_planner is not null && _options.Broad.Enabled && string.IsNullOrWhiteSpace(answers.ArticleTitle))
            {
                var plan = await _planner.PlanAsync(topic, language, answers.UserId, ct);
                if (plan is { Kind: TopicKind.Unclear } && _options.Broad.AskWhenUnclear && !answers.TopicConfirmed)
                    return new GroundingResult
                    {
                        Status = GroundingStatus.NeedsTopic,
                        Language = language,
                        Question = plan.Question,
                        Suggestions = plan.Suggestions,
                    };
                if (plan is { Kind: TopicKind.Broad })
                    return await GroundBroadAsync(topic, language, plan.Subtopics, UsableAnchor(topic, plan.Anchor), providers[0], answers, facts, ct);
            }

            RoutedLookup routed;
            if (string.IsNullOrWhiteSpace(answers.ArticleTitle))
            {
                var primary = new SourceAnswer(providers[0].Name, await providers[0].LookupAsync(topic, language, ct));
                var found = new List<SourceAnswer> { primary };
                if (!SourceRouting.Settles(primary.Lookup))
                    found.AddRange(await Task.WhenAll(providers.Skip(1).Select(async p =>
                        new SourceAnswer(p.Name, await p.LookupAsync(topic, language, ct)))));
                routed = SourceRouting.Combine(topic, found, _options.MaxCandidatesToOffer);
            }
            else
            {
                var provider = providers.FirstOrDefault(p =>
                                   string.Equals(p.Name, answers.ArticleProvider, StringComparison.OrdinalIgnoreCase))
                               ?? providers[0];
                var fetched = await provider.FetchAsync(answers.ArticleTitle, language, ct);
                routed = new RoutedLookup(
                    provider.Name, fetched,
                    fetched.Outcome == SourceOutcome.Unavailable ? new[] { provider.Name } : Array.Empty<string>());
            }

            var lookup = routed.Lookup;
            return lookup.Outcome switch
            {
                SourceOutcome.Selected => new GroundingResult
                {
                    Status = GroundingStatus.Grounded,
                    Language = language,
                    Source = await WithTopicFactsAsync(
                        await WithFactsAsync(
                            new GroundedSource(routed.Provider!, lookup.Title!, lookup.Url, lookup.Text!, language), ct),
                        facts),
                },
                SourceOutcome.NeedsDisambiguation => new GroundingResult
                {
                    Status = GroundingStatus.NeedsArticle,
                    Language = language,
                    Candidates = lookup.Candidates,
                },
                SourceOutcome.TooThin => await FromTopicFactsAsync(topic, language, facts)
                                         ?? FromMemory(language, "too-thin", answers) with { ConsideredTitle = lookup.Title },
                // The list page may still have answered while the search was down: material is
                // material, and the author needn't be asked about writing from memory.
                SourceOutcome.Unavailable => await FromTopicFactsAsync(topic, language, facts, routed.Unreachable)
                    ?? (answers.AcceptFromMemory
                        ? Ungrounded(language, "unavailable") with { Unreachable = routed.Unreachable }
                        : new GroundingResult
                        {
                            Status = GroundingStatus.SourceUnavailable,
                            Language = language,
                            Reason = "unavailable",
                            Unreachable = routed.Unreachable,
                        }),
                _ => await FromTopicFactsAsync(topic, language, facts) ?? FromMemory(language, "not-found", answers),
            };
        }

        /// <summary>
        /// The planner's anchor, if this code agrees with it: a name of at least three letters that is
        /// in the topic as typed. The model proposes the filter; it may not invent one — a word the
        /// author never wrote could drop every article.
        /// </summary>
        internal static string? UsableAnchor(string topic, string? anchor)
        {
            var word = anchor?.Trim();
            if (string.IsNullOrEmpty(word) || word.Count(char.IsLetterOrDigit) < 3) return null;
            return topic.Contains(word, StringComparison.OrdinalIgnoreCase) ? word : null;
        }

        /// <summary>
        /// A broad topic: every subtopic the planner named is looked up in the language's first
        /// source, and the ones that come back as a clear, long-enough article are read together.
        ///
        /// <para><b>Dropped, never asked.</b> A subtopic that is unsure, a stub, missing or
        /// ambiguous is left out. Asking "which article?" eight times is the picker this exists to
        /// remove, and the author never typed these names — the model did.</para>
        ///
        /// <para><b>Too few is not grounded.</b> Under <see cref="BroadTopicOptions.MinSources"/>
        /// the author is asked whether to write from memory: two articles under "General knowledge"
        /// would be a quiz about those two things wearing a wider title. When most lookups failed
        /// because the source was down, that is the outage question, as for a single article.</para>
        /// </summary>
        private async Task<GroundingResult> GroundBroadAsync(
            string topic, string language, IReadOnlyList<string> subtopics, string? anchor, IQuizSourceProvider provider,
            GroundingAnswers answers, Task<FactSample?> facts, CancellationToken ct)
        {
            var broad = _options.Broad;
            var lookups = await LookupAllAsync(subtopics, language, provider, ct);

            var parts = new List<(GroundedSourcePart Part, string Text)>();
            foreach (var lookup in lookups.Where(l => l.Outcome == SourceOutcome.Selected))
            {
                // Off topic: an exact title can still be the wrong subject — "Ratatouille" is the
                // dish, "Soul" the idea in religion — and nothing about the title says so. An
                // article about one of Pixar's films names Pixar.
                if (anchor is not null && !lookup.Text!.Contains(anchor, StringComparison.OrdinalIgnoreCase)) continue;
                if (parts.Count >= Math.Max(2, broad.MaxSources)) break;
                // Two subtopics can redirect to one article ("WWII", "Second World War").
                if (parts.Any(p => string.Equals(p.Part.Title, lookup.Title, StringComparison.OrdinalIgnoreCase))) continue;
                var text = Excerpt(lookup.Text!, broad.MaxCharsPerSource, _random);
                if (text.Length == 0) continue;
                parts.Add((new GroundedSourcePart(provider.Name, lookup.Title!, lookup.Url), text));
            }

            if (parts.Count >= Math.Max(2, broad.MinSources))
            {
                var text = string.Join("\n\n", parts.Select((p, i) => $"[S{i + 1}] {p.Part.Title}\n{p.Text}"));
                return new GroundingResult
                {
                    Status = GroundingStatus.Grounded,
                    Language = language,
                    Source = await WithTopicFactsAsync(
                        new GroundedSource(provider.Name, topic.Trim(), null, text, language)
                        {
                            Parts = parts.Select(p => p.Part).ToList(),
                        },
                        facts),
                };
            }

            var down = lookups.Count(l => l.Outcome == SourceOutcome.Unavailable);
            if (down * 2 > lookups.Count)
            {
                var unreachable = new[] { provider.Name };
                var fromFacts = await FromTopicFactsAsync(topic, language, facts, unreachable);
                if (fromFacts is not null) return fromFacts;
                return answers.AcceptFromMemory
                    ? Ungrounded(language, "unavailable") with { Unreachable = unreachable }
                    : new GroundingResult
                    {
                        Status = GroundingStatus.SourceUnavailable,
                        Language = language,
                        Reason = "unavailable",
                        Unreachable = unreachable,
                    };
            }

            return await FromTopicFactsAsync(topic, language, facts) ?? FromMemory(language, "too-few-articles", answers);
        }

        /// <summary>
        /// The subtopics' lookups, a few at a time and inside one overall budget. In the order
        /// asked, so the planner's own ordering decides which articles are kept when there are
        /// more than enough. What misses the budget counts as unreachable.
        /// </summary>
        private async Task<IReadOnlyList<SourceLookup>> LookupAllAsync(
            IReadOnlyList<string> subtopics, string language, IQuizSourceProvider provider, CancellationToken ct)
        {
            var broad = _options.Broad;
            using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
            budget.CancelAfter(TimeSpan.FromSeconds(Math.Max(1, broad.LookupBudgetSeconds)));
            using var gate = new SemaphoreSlim(Math.Max(1, broad.LookupConcurrency));

            var tasks = subtopics
                .Where(s => !string.IsNullOrWhiteSpace(s))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Take(Math.Max(2, broad.SubtopicsPerQuiz))
                .Select(async subtopic =>
                {
                    try
                    {
                        await gate.WaitAsync(budget.Token);
                        try { return await provider.LookupAsync(subtopic.Trim(), language, budget.Token); }
                        finally { gate.Release(); }
                    }
                    // Our budget, not the caller's: the caller cancelling must still cancel.
                    catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                    {
                        return SourceLookup.Unavailable;
                    }
                })
                .ToList();

            return await Task.WhenAll(tasks);
        }

        /// <summary>
        /// What one article gives a broad quiz: its first paragraph, which says what the subject
        /// is, and then whole paragraphs from <b>a random place</b> in the rest.
        ///
        /// <para>Until 2026-11-15 this was the article's opening, every time. The opening of
        /// "Mount Everest" holds the same few facts on every read, so a second quiz that drew it
        /// asked what the first one had. A different stretch each time is what lets a subject come
        /// round again without its questions doing so — and what makes a wide article ("Mountain")
        /// worth drawing at all.</para>
        ///
        /// <para>Whole paragraphs, in the article's order, and never a heading line: a quote the
        /// model copies has to be a whole sentence of what it was shown. A text that already fits
        /// is returned as it is.</para>
        /// </summary>
        internal static string Excerpt(string text, int maxChars, Random random)
        {
            text = text.Trim();
            if (maxChars <= 0 || text.Length <= maxChars) return text;

            var paragraphs = text.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                // "== History ==": a section heading in Wikipedia's plain text, not a sentence.
                .Where(p => !(p.StartsWith("==", StringComparison.Ordinal) && p.EndsWith("==", StringComparison.Ordinal)))
                .ToList();
            if (paragraphs.Count < 3) return Opening(text, maxChars);

            var lead = Opening(paragraphs[0], maxChars / 3);
            var budget = maxChars - lead.Length;
            var start = 1 + random.Next(paragraphs.Count - 1);

            var taken = new List<string>();
            for (var i = start; i < paragraphs.Count && paragraphs[i].Length + 1 <= budget; i++)
            {
                taken.Add(paragraphs[i]);
                budget -= paragraphs[i].Length + 1;
            }
            // Started near the end, or on a paragraph too long to fit: fill from the ones before it.
            for (var i = start - 1; i >= 1 && paragraphs[i].Length + 1 <= budget; i--)
            {
                taken.Insert(0, paragraphs[i]);
                budget -= paragraphs[i].Length + 1;
            }
            if (taken.Count == 0)
            {
                var part = Opening(paragraphs[start], budget - 1);
                if (part.Length > 0) taken.Add(part);
            }

            return string.Join("\n", taken.Prepend(lead).Where(p => p.Length > 0));
        }

        /// <summary>
        /// The start of an article, cut at the last paragraph break that fits — or, when the first
        /// paragraph alone is too long, at the last sentence end. Never mid-sentence: a quote the
        /// model copies has to be a whole sentence of what it was shown.
        /// </summary>
        internal static string Opening(string text, int maxChars)
        {
            text = text.Trim();
            if (maxChars <= 0 || text.Length <= maxChars) return text;

            var cut = text[..maxChars];
            var paragraph = cut.LastIndexOf("\n\n", StringComparison.Ordinal);
            if (paragraph >= maxChars / 2) return cut[..paragraph].TrimEnd();

            var sentence = Math.Max(cut.LastIndexOf(". ", StringComparison.Ordinal), cut.LastIndexOf(".\n", StringComparison.Ordinal));
            return sentence > 0 ? cut[..(sentence + 1)].TrimEnd() : cut.TrimEnd();
        }

        /// <summary>
        /// The tiebreak for topics whose words carry no signal ("Chemistry", "Futbolli"): the
        /// language whose edition — and only whose edition — has exactly that title. Both or
        /// neither is no answer: "Python" is a real article on both, and that is precisely the
        /// topic that should be asked about.
        /// </summary>
        private async Task<string?> LanguageFromTitlesAsync(string topic, CancellationToken ct)
        {
            var found = new List<string>();
            foreach (var language in SourceLanguageDetector.Supported)
            {
                foreach (var provider in _providers.Where(p => p.SupportsLanguage(language)))
                {
                    if (!await provider.HasTitleAsync(topic, language, ct)) continue;
                    found.Add(language);
                    break;
                }
            }
            return found.Count == 1 ? found[0] : null;
        }

        private static string? Supported(string? language) =>
            SourceLanguageDetector.Supported.FirstOrDefault(
                l => string.Equals(l, language?.Trim(), StringComparison.OrdinalIgnoreCase));

        /// <summary>Nothing could be used: ask, or — once the author has said yes — write from memory.</summary>
        private static GroundingResult FromMemory(string language, string reason, GroundingAnswers answers) =>
            answers.AcceptFromMemory
                ? Ungrounded(language, reason)
                : new() { Status = GroundingStatus.NoSource, Language = language, Reason = reason };

        private static GroundingResult Ungrounded(string language, string reason) =>
            new() { Status = GroundingStatus.Ungrounded, Language = language, Reason = reason };
    }
}
