using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using QuizAPI.Models.Ai;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Services.Ai.Sources
{
    public enum TopicKind
    {
        /// <summary>One subject, one article — the grounding that existed before broad topics.</summary>
        Single = 0,

        /// <summary>A selection across many subjects ("General knowledge"): read several articles.</summary>
        Broad = 1,

        /// <summary>
        /// What was typed is not a topic yet: cut off half-way ("The causes of the"), or naming
        /// nothing a quiz could be about ("stuff", "asdf"). The author is asked (ADR 0054).
        /// </summary>
        Unclear = 2,
    }

    /// <param name="Subtopics">For <see cref="TopicKind.Broad"/>: article titles the model proposed.
    /// Proposals only — <see cref="QuizGrounding"/> looks each one up and drops what it can't find.</param>
    /// <param name="Anchor">For a broad topic about one thing's set ("Pixar films"): a word from the
    /// topic every article must mention ("Pixar"). Null when the subjects are unrelated ("General
    /// knowledge"). A proposal too — <see cref="QuizGrounding.UsableAnchor"/> decides.</param>
    public sealed record TopicPlan(TopicKind Kind, IReadOnlyList<string> Subtopics, string? Anchor = null)
    {
        public static readonly TopicPlan Single = new(TopicKind.Single, Array.Empty<string>());

        /// <summary><see cref="TopicKind.Unclear"/>: the question to put to the author, in the quiz's language. Null when the model gave none.</summary>
        public string? Question { get; init; }

        /// <summary><see cref="TopicKind.Unclear"/>: finished topics the author may have meant. May be empty.</summary>
        public IReadOnlyList<string> Suggestions { get; init; } = Array.Empty<string>();
    }

    /// <summary>
    /// Says whether a topic is one subject or a selection across many, and for the second kind
    /// which subjects to read (docs/quiz/ai-quiz-generation-flow.md §2f, ADR 0045).
    /// </summary>
    public interface ITopicPlanner
    {
        /// <summary>
        /// Null when there is no plan to act on — planning is off, the budget is spent, there is
        /// no <paramref name="userId"/>, or the model's reply was unusable. Null always means "treat it as one
        /// subject", which is what happened before this existed.
        /// </summary>
        Task<TopicPlan?> PlanAsync(string topic, string language, Guid? userId, CancellationToken ct);
    }

    /// <summary>
    /// One small model call in front of grounding.
    ///
    /// <para><b>Why a model at all.</b> Grounding picked an article by matching the topic's words
    /// against titles (<see cref="SourceSelection"/>), which assumes the topic <i>is</i> a subject.
    /// "General Knowledge" matches the article <i>General knowledge</i> perfectly and produced a
    /// quiz about the concept; "History's most significant events" matches nothing and asked the
    /// author to pick a page. Whether a phrase names a subject or asks for a selection is a
    /// question about meaning, and no rule over titles answers it.</para>
    ///
    /// <para><b>The model proposes, the code decides</b> (ADR 0003). The reply is a list of names
    /// and nothing more: each is looked up like any topic and must be a clear title match to be
    /// read, so an invented or misspelt title is dropped, not trusted. The earlier proposal
    /// rejected asking a model whether a topic is <i>ambiguous</i>
    /// (topic-disambiguation-and-source-tiers.md §5); that stands — "Mercury" is still settled by
    /// Wikipedia's own disambiguation page, and this is never asked to choose between meanings.</para>
    ///
    /// <para><b>A pool, and a different draw each time.</b> Asked for "ten subjects for general
    /// knowledge", a model names the same ten every time, and the first version cached that
    /// answer for twelve hours — so two General Knowledge quizzes were written from the same eight
    /// articles (found 2026-11-14). The model is now asked for a pool
    /// (<see cref="BroadTopicOptions.SubtopicsToAsk"/>), the <i>pool</i> is what is cached, and
    /// each plan is a random draw from it (<see cref="BroadTopicOptions.SubtopicsPerQuiz"/>) that
    /// skips what this author's earlier quizzes on the topic already drew. When too little of the
    /// pool is left, the model is asked for a new one and told what to leave out. The choosing is
    /// the code's: a model asked to "be random" is not.</para>
    ///
    /// <para><b>The ledger.</b> The call spends money before any quota slot is reserved, so it
    /// writes its own <see cref="AiGenerationMode.TopicPlan"/> row — the budget caps see it, and it
    /// takes no slot. The pool is cached, so answering grounding's question and coming back, or
    /// trying the same topic again, costs no second call until the pool runs low.</para>
    /// </summary>
    public sealed class TopicPlanner : ITopicPlanner
    {
        /// <summary>In the prompt so <see cref="FakeQuizAiProvider"/> can tell this call from a quiz.</summary>
        public const string Marker = "You sort quiz topics.";

        private readonly IQuizAiProvider _provider;
        private readonly IAiGenerationUsageRepository _usages;
        private readonly IAiQuotaService _quota;
        private readonly IMemoryCache _cache;
        private readonly AiOptions _ai;
        private readonly BroadTopicOptions _options;
        private readonly ILogger<TopicPlanner> _logger;
        private readonly Random _random;

        public TopicPlanner(
            IQuizAiProvider provider,
            IAiGenerationUsageRepository usages,
            IAiQuotaService quota,
            IMemoryCache cache,
            IOptions<AiOptions> ai,
            IOptions<SourceOptions> source,
            ILogger<TopicPlanner> logger,
            // For tests: a seeded draw. The container has no Random registered, so this is null there.
            Random? random = null)
        {
            _random = random ?? Random.Shared;
            _provider = provider;
            _usages = usages;
            _quota = quota;
            _cache = cache;
            _ai = ai.Value;
            _options = source.Value.Broad;
            _logger = logger;
        }

        public async Task<TopicPlan?> PlanAsync(string topic, string language, Guid? user, CancellationToken ct)
        {
            if (!_options.Enabled || !_ai.Enabled || string.IsNullOrWhiteSpace(topic)) return null;

            // The row needs an owner, and an anonymous caller has no business spending on a model.
            // Passed in rather than read from the request: a generation also runs as a background
            // job, where there is no request (docs/quiz/ai-quiz-generation-flow.md §3c).
            if (user is not { } userId) return null;

            var topicKey = $"{language}:{topic.Trim().ToLowerInvariant()}";
            var poolKey = $"topic-plan:{topicKey}";
            var usedKey = $"topic-plan-used:{userId}:{topicKey}";

            if (!_cache.TryGetValue(poolKey, out TopicPlan? pool) || pool is null)
            {
                pool = await AskAsync(topic, language, userId, Array.Empty<string>(), ct);
                if (pool is null) return null;
                _cache.Set(poolKey, pool, TimeSpan.FromMinutes(_options.PlanCacheMinutes));
            }
            if (pool.Kind != TopicKind.Broad) return pool;

            var perQuiz = Math.Max(2, _options.SubtopicsPerQuiz);
            var used = _cache.TryGetValue(usedKey, out HashSet<string>? remembered) && remembered is not null
                ? remembered
                : new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            var fresh = pool.Subtopics.Where(s => !used.Contains(s)).ToList();
            if (fresh.Count < perQuiz && used.Count > 0)
            {
                // This author has been through the pool. Ask for another, leaving out what they
                // have had; if that can't be had right now, start the same pool over.
                var next = await AskAsync(topic, language, userId, used.TakeLast(MaxAvoided).ToList(), ct);
                if (next is { Kind: TopicKind.Broad })
                {
                    pool = next;
                    _cache.Set(poolKey, pool, TimeSpan.FromMinutes(_options.PlanCacheMinutes));
                    fresh = pool.Subtopics.Where(s => !used.Contains(s)).ToList();
                }
                if (fresh.Count < perQuiz)
                {
                    used.Clear();
                    fresh = pool.Subtopics.ToList();
                }
            }

            var draw = Shuffled(fresh).Take(perQuiz).ToList();
            foreach (var title in draw) used.Add(title);
            _cache.Set(usedKey, used, TimeSpan.FromDays(Math.Max(1, _options.UsedMemoryDays)));

            return new TopicPlan(TopicKind.Broad, draw, pool.Anchor);
        }

        /// <summary>The most earlier titles a new pool is told to leave out — the latest ones.</summary>
        internal const int MaxAvoided = 60;

        /// <summary>
        /// The model call and everything around it: the gates that keep it from being bought when
        /// it couldn't be used, the ledger row, and "no plan" for every kind of failure.
        /// </summary>
        private async Task<TopicPlan?> AskAsync(
            string topic, string language, Guid userId, IReadOnlyList<string> avoid, CancellationToken ct)
        {
            // Someone with no generation left today can't use a plan, so don't buy one: otherwise
            // every new topic typed after the last slot is a small unmetered call.
            var status = await _quota.GetStatusAsync(userId, ct);
            if (status.Remaining is <= 0) return null;

            var count = Math.Max(2, _options.SubtopicsToAsk);
            var prompt = BuildPrompt(topic, language, count, avoid);

            // A second try for an unusable reply: without a plan, a broad topic is written from
            // whichever one article matches its words ("History's most significant events" became a
            // quiz on the medical "Significant event audit", 2027-01-02). The model isn't at
            // temperature 0, so asking again is a new answer. Once — then it is one subject.
            for (var attempt = 1; attempt <= MaxAttempts; attempt++)
            {
                if (await _quota.IsOverBudgetAsync(ct)) return null;

                AiProviderResult reply;
                try
                {
                    reply = string.IsNullOrWhiteSpace(_options.PlanReasoningEffort)
                        ? await _provider.CompleteJsonAsync(prompt, _options.PlanMaxOutputTokens, ct)
                        : await _provider.CompleteJsonAsync(
                            prompt, _options.PlanMaxOutputTokens,
                            new AiCallOptions(ReasoningEffort: _options.PlanReasoningEffort.Trim()), ct);
                }
                catch (AiProviderException ex)
                {
                    // Never fatal: no plan means the topic is grounded as one subject, as before.
                    // Not tried again here: the provider has already retried what a retry can fix.
                    _logger.LogWarning("Topic planning failed upstream ({Code}); treating the topic as one subject.", ex.ErrorCode);
                    return null;
                }

                var plan = Parse(reply.Content, count);
                await RecordAsync(userId, reply.Usage, plan is null ? AiErrorCodes.ModelOutputInvalid : null, ct);

                if (plan is not null)
                {
                    _logger.LogInformation(
                        "Topic plan: {Kind}, {Count} subtopic(s), {Avoided} left out.", plan.Kind, plan.Subtopics.Count, avoid.Count);
                    return plan;
                }

                _logger.LogWarning(
                    "Topic planning reply {Attempt} of {Max} was unusable ({Tokens} tokens out): {Reply}",
                    attempt, MaxAttempts, reply.Usage.OutputTokens, Snippet(reply.Content));
            }
            return null;
        }

        private const int MaxAttempts = 2;

        /// <summary>Enough of a bad reply to see what is wrong with it: both ends, on one line.</summary>
        private static string Snippet(string? reply)
        {
            var line = (reply ?? "(null)").ReplaceLineEndings(" ");
            return line.Length <= 400 ? line : $"{line[..200]} […] {line[^200..]}";
        }

        /// <summary>Fisher–Yates, on a copy.</summary>
        private List<string> Shuffled(IReadOnlyList<string> items)
        {
            var list = items.ToList();
            for (var i = list.Count - 1; i > 0; i--)
            {
                var j = _random.Next(i + 1);
                (list[i], list[j]) = (list[j], list[i]);
            }
            return list;
        }

        /// <summary>
        /// Names only, as everywhere else: the model is told the language and the count and nothing
        /// about our data. The examples are the two shapes that failed (see the class summary).
        /// </summary>
        internal static string BuildPrompt(
            string topic, string language, int count, IReadOnlyList<string>? avoid = null) =>
            $$""""
            {{Marker}} An author typed a TOPIC for a quiz. Decide whether ONE encyclopedia article can carry the whole quiz.

            Reply with a single json object and NOTHING else:
            { "kind": "single" | "broad" | "unclear", "subtopics": [string], "anchor": string | null, "question": string | null, "suggestions": [string] }

            "single": the topic names ONE subject that has its own Wikipedia article — a person, a place, an event, a work, an organism, a concept, a technology, or one well-defined field. Examples: "Photosynthesis", "World War II", "The human respiratory system", "C# programming language", "Skanderbeg". For "single", "subtopics" is [].

            "broad": the topic asks for a selection ACROSS many separate subjects, so no one article answers it. Examples: "General knowledge", "History's most significant events", "Famous scientists", "World capitals", "90s music", "Science trivia". An article ABOUT the phrase itself (the article "General knowledge") is not what the author wants.

            "unclear": what was typed is NOT a topic yet, so any quiz would be a guess at what the author wanted. Only two cases count. It stops half-way through a phrase, so the subject itself is missing: "The causes of the", "World War II and the", "Historia e". Or it names nothing a quiz could be about: "stuff", "make it fun", "asdf". These are NOT unclear: a wide topic ("History" is one well-defined field, "General knowledge" is broad), a short one ("Rome"), a misspelt one ("Fotosynthesis"), a word with several meanings ("Mercury"), or a name you don't recognise. For those answer "single" or "broad".

            For "unclear", "question" is one short, friendly question in {{language}} asking for exactly what is missing (at most 120 characters), and "suggestions" is 2 to 4 finished topics in {{language}} the author may have meant, each at most 80 characters, each continuing the author's own words where they can be continued ("The causes of the First World War"). When the words point nowhere, "suggestions" is []. For the other kinds "question" is null and "suggestions" is [].

            For "broad", list exactly {{count}} subtopics:
            - each is the exact title of a well-known {{language}} Wikipedia article — a real article, never a list page or a category ("Revolution", not "List of revolutions"). Include Wikipedia's own bracketed qualifier whenever the plain name is the title of something else: "Ratatouille (film)", not "Ratatouille", which is the dish; "Soul (2020 film)", not "Soul"; "Mercury (planet)";
            - when the topic names a set of things of one kind — a studio's films, a band's albums or songs, a country's cities, a league's clubs, a dynasty's rulers — every subtopic is one MEMBER of that set, not a person, company or idea around it: for "Pixar films", the films themselves ("Toy Story", "Finding Nemo", "Up (2009 film)"), not their directors, composers or the studio;
            - otherwise make each subject as WIDE as the topic allows, so that many different questions can come from it: the kind of thing rather than one famous example of it — "Volcano" rather than "Mount Vesuvius", "Mountain" rather than "Mount Everest", "Plant" rather than "Photosynthesis", "Renaissance" rather than "Mona Lisa", "Olympic Games" rather than one athlete. Name a single person, place, work or event only when the topic itself asks for those ("Famous scientists", "World capitals"), or for a few that are subjects in their own right;
            - together they cover the topic fairly and with variety; for general knowledge spread them evenly over many different fields — science, medicine, space, history, geography, nature, technology, inventions, literature, art, music, film, architecture, mythology, religion, language, food, sport, economics, everyday life — with no field taking more than a few;
            - pick subjects with long, established articles and lasting facts — nothing about current events, living office-holders or records that change;
            - write every title in {{language}}, spelt as that edition of Wikipedia spells it;
            - no duplicates, and no two that overlap heavily;
            - this is a pool that several different quizzes will be drawn from, so go well beyond the first few subjects everyone thinks of: mix the famous with the less expected that a curious person would still recognise.{{AvoidLine(avoid)}}

            "anchor": for "broad", the one name from the TOPIC that every one of those articles mentions because the topic is about it — "Pixar" for "Pixar films", "Beatles" for "Beatles songs", "Olympic" for "Olympic host cities" — copied exactly as it is written in the TOPIC. null when the subjects have nothing in common to name ("General knowledge", "Famous scientists", "World capitals"), and null for "single".

            If in doubt, answer "single".

            TOPIC:
            """
            {{topic.Trim()}}
            """
            """";

        /// <summary>Earlier quizzes' subjects, when a new pool is asked for. Titles we looked up ourselves.</summary>
        private static string AvoidLine(IReadOnlyList<string>? avoid) =>
            avoid is not { Count: > 0 }
                ? string.Empty
                : "\n- do NOT use any of these, which earlier quizzes already used: "
                  + string.Join("; ", avoid.Select(a => $"\"{a}\"")) + ".";

        /// <summary>
        /// Lenient about wrapping (a fenced or chatty reply still holds one object), strict about
        /// content: an unknown kind is no plan, and a "broad" with fewer than two usable names is
        /// no plan either — one article is what "single" already does.
        /// </summary>
        internal static TopicPlan? Parse(string? content, int max)
        {
            if (string.IsNullOrWhiteSpace(content)) return null;
            var start = content.IndexOf('{');
            var end = content.LastIndexOf('}');
            if (start < 0 || end <= start) return null;

            try
            {
                using var doc = JsonDocument.Parse(content[start..(end + 1)]);
                var root = doc.RootElement;
                if (root.ValueKind != JsonValueKind.Object
                    // "type" is what the model writes instead of "kind" in about one reply in eight (2027-01-02).
                    || !(root.TryGetProperty("kind", out var kind) || root.TryGetProperty("type", out kind))
                    || kind.ValueKind != JsonValueKind.String)
                    return null;

                var value = kind.GetString()!.Trim();
                if (string.Equals(value, "single", StringComparison.OrdinalIgnoreCase)) return TopicPlan.Single;
                if (string.Equals(value, "unclear", StringComparison.OrdinalIgnoreCase)) return ParseUnclear(root);
                if (!string.Equals(value, "broad", StringComparison.OrdinalIgnoreCase)) return null;

                if (!root.TryGetProperty("subtopics", out var list) || list.ValueKind != JsonValueKind.Array)
                    return null;

                var names = list.EnumerateArray()
                    .Where(e => e.ValueKind == JsonValueKind.String)
                    .Select(e => e.GetString()!.Trim())
                    // A title, not a sentence: anything longer is the model explaining itself.
                    .Where(n => n.Length is > 0 and <= MaxSubtopicLength)
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Take(Math.Max(2, max))
                    .ToList();

                var anchor = root.TryGetProperty("anchor", out var a) && a.ValueKind == JsonValueKind.String
                    ? a.GetString()!.Trim()
                    : null;
                return names.Count >= 2
                    ? new TopicPlan(TopicKind.Broad, names, string.IsNullOrEmpty(anchor) ? null : anchor)
                    : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }

        internal const int MaxSubtopicLength = 120;
        internal const int MaxQuestionLength = 200;
        internal const int MaxSuggestions = 4;

        /// <summary>
        /// The question and suggestions are extras: without either, the author is still asked, in
        /// the wizard's own words. A too-long one is the model explaining itself, and is dropped.
        /// </summary>
        private static TopicPlan ParseUnclear(JsonElement root)
        {
            var question = root.TryGetProperty("question", out var q) && q.ValueKind == JsonValueKind.String
                ? q.GetString()!.Trim()
                : string.Empty;
            var suggestions = root.TryGetProperty("suggestions", out var list) && list.ValueKind == JsonValueKind.Array
                ? list.EnumerateArray()
                    .Where(e => e.ValueKind == JsonValueKind.String)
                    .Select(e => e.GetString()!.Trim())
                    .Where(s => s.Length is > 0 and <= MaxSubtopicLength)
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Take(MaxSuggestions)
                    .ToList()
                : new List<string>();
            return new TopicPlan(TopicKind.Unclear, Array.Empty<string>())
            {
                Question = question.Length is > 0 and <= MaxQuestionLength ? question : null,
                Suggestions = suggestions,
            };
        }

        /// <summary>
        /// One ledger row per planning call, like a palette proposal: the cost is counted by the
        /// spending caps and no quiz slot is taken (the slot count reads Topic and Source rows only).
        /// </summary>
        private async Task RecordAsync(Guid userId, AiTokenUsage usage, string? errorCode, CancellationToken ct)
        {
            var now = DateTime.UtcNow;
            await _usages.AddAsync(new AiGenerationUsage
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                Status = errorCode is null ? AiGenerationStatus.Succeeded : AiGenerationStatus.Released,
                Mode = AiGenerationMode.TopicPlan,
                Model = _provider.Model,
                InputTokens = usage.InputTokens,
                OutputTokens = usage.OutputTokens,
                EstimatedCostUsd =
                    usage.InputTokens / 1_000_000m * _ai.InputCostPerMillionUsd +
                    usage.OutputTokens / 1_000_000m * _ai.OutputCostPerMillionUsd,
                ErrorCode = errorCode,
                CreatedAt = now,
                CompletedAt = now,
            }, ct);
            await _usages.SaveChangesAsync(ct);
        }
    }
}
