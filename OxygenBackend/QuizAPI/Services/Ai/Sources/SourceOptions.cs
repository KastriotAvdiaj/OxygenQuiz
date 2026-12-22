namespace QuizAPI.Services.Ai.Sources
{
    /// <summary>
    /// Bound from <c>Ai:Source</c>. Separate from <see cref="AiOptions"/> because grounding is a
    /// different decision from generation: it can be switched off on its own, and a bad source
    /// config should degrade to ungrounded generation rather than take the feature down.
    /// </summary>
    public sealed class SourceOptions
    {
        public const string SectionName = "Ai:Source";

        /// <summary>Off by default. Grounding changes what the model is asked, so it opts in.</summary>
        public bool Enabled { get; set; }

        /// <summary>
        /// Below this, an article is not a source (<see cref="SourceOutcome.TooThin"/>).
        ///
        /// <para>400 is a starting point, not a measured threshold. For scale: sq.wikipedia's
        /// "Historia e Kosovës" is 276 words, which is enough to look grounded and nowhere near
        /// enough for ten questions. Set it from the eval harness's yield numbers once Phase 0
        /// has run.</para>
        /// </summary>
        public int MinSourceWords { get; set; } = 400;

        /// <summary>How many candidates a disambiguation prompt offers. More is a worse question.</summary>
        public int MaxCandidatesToOffer { get; set; } = 5;

        /// <summary>How many search hits to weigh before deciding. Cheap: one request returns all.</summary>
        public int SearchLimit { get; set; } = 5;

        /// <summary>
        /// Ceiling on the extract handed to the prompt — the article's opening, cut at a paragraph.
        ///
        /// <para><b>6,000, not the 40,000 pasted material gets.</b> Set by the current vendor, not by
        /// Wikipedia: Groq's free tier allows about 8,000 tokens a minute and reserves the 4,000 of
        /// <c>Ai:MaxOutputTokens</c> up front, so prompt plus article must fit in roughly 4,000
        /// tokens. The rules take ~1,500; 6,000 characters of English is ~1,500 tokens, and Albanian
        /// costs about a quarter more (docs/quiz/ai-quiz-generation-flow.md §2c). The opening of an
        /// article is its densest summary, so this is the part worth keeping. Raise it with a
        /// vendor that allows more — the eval's per-run token counts say how far.</para>
        /// </summary>
        public int MaxSourceChars { get; set; } = 6_000;

        /// <summary>
        /// Per-request budget. The whole generation sits under a ~100s Cloudflare proxy timeout and
        /// already spends 10–40s in the model, so the lookup gets a small, hard slice of it.
        /// </summary>
        public int TimeoutSeconds { get; set; } = 8;

        /// <summary>
        /// How long a (language, title) extract is cached. Not an optimisation: two HTTP 429s came
        /// back inside a dozen probe requests on 2026-10-28, so repeated lookups of a popular topic
        /// will be rate-limited without this.
        /// </summary>
        public int CacheMinutes { get; set; } = 720;

        /// <summary>
        /// Quiz language name (as stored in <c>QuestionLanguages</c>) to Wikipedia subdomain.
        /// A language with no entry here gets no Wikipedia source at all — deliberately, rather
        /// than silently falling back to English. An English article producing Albanian questions
        /// is a translation task wearing a generation task's clothes, and with a weak model that
        /// is the failure this work exists to remove.
        /// </summary>
        public Dictionary<string, string> LanguageDomains { get; set; } = new(StringComparer.OrdinalIgnoreCase)
        {
            ["English"] = "en",
            ["Albanian"] = "sq",
            ["Spanish"] = "es",
            ["French"] = "fr",
        };

        /// <summary>
        /// Sent on every request. Wikimedia's policy requires a descriptive one and answers an
        /// anonymous agent with HTTP 429 — which is how this was found.
        /// </summary>
        public string UserAgent { get; set; } = "OxygenQuiz/1.0 (https://oxygenquiz.com)";

        /// <summary><c>Ai:Source:MicrosoftLearn</c> — the second source, for English technical topics.</summary>
        public MicrosoftLearnOptions MicrosoftLearn { get; set; } = new();

        /// <summary><c>Ai:Source:WikidataFacts</c> — the facts added under a Wikipedia article.</summary>
        public WikidataFactsOptions WikidataFacts { get; set; } = new();

        /// <summary><c>Ai:Source:Broad</c> — topics that span many subjects, read from several articles.</summary>
        public BroadTopicOptions Broad { get; set; } = new();

        /// <summary><c>Ai:Source:TableFacts</c> — rows of a Wikipedia list article's tables, read at generation time.</summary>
        public TableFactsOptions TableFacts { get; set; } = new();
    }

    /// <summary>
    /// Facts read from the data tables of a Wikipedia list article at generation time
    /// (docs/quiz/table-facts.md, ADR 0051): "Roman emperors" → *List of Roman emperors*, its rows as
    /// numbered fact lines beside the article, or as the whole material when no article fits.
    /// </summary>
    public sealed class TableFactsOptions
    {
        /// <summary>On whenever grounding is. Off: articles only, as before 2026-12-10.</summary>
        public bool Enabled { get; set; } = true;

        /// <summary>
        /// Per language, how list articles' titles begin. A language with no entry gets no table
        /// facts. The search asks for the title's first word, and a candidate must begin with the
        /// whole prefix — "Holy Roman Emperor" is no list.
        /// </summary>
        public Dictionary<string, string> ListPrefixes { get; set; } = new(StringComparer.OrdinalIgnoreCase)
        {
            ["English"] = "List of",
            ["Albanian"] = "Lista e",
        };

        /// <summary>
        /// The most rows one generation is shown. A 15-question quiz needs 15–22 (research: N to
        /// 1.5N facts for N questions); 30 leaves room for rows that make poor questions.
        /// </summary>
        public int MaxFacts { get; set; } = 30;

        /// <summary>How many of the page's tables the rows are drawn from — the biggest first.</summary>
        public int MaxTables { get; set; } = 3;

        /// <summary>The most the rows may add to the prompt. A row that would cross it is left out.</summary>
        public int MaxChars { get; set; } = 5_000;

        /// <summary>A longer row is cut to this; a row is a fact, not a paragraph.</summary>
        public int MaxRowChars { get; set; } = 260;

        /// <summary>A table with fewer data rows is not a list worth reading (a key, a summary box).</summary>
        public int MinRows { get; set; } = 4;

        /// <summary>Under this many rows the tables never ground a topic on their own. Beside an article they are still added.</summary>
        public int MinFactsAlone { get; set; } = 8;

        /// <summary>
        /// The search and the page together. Measured 2026-12-10: the page HTML took 0.9–6.7 s (it is
        /// 0.4–1.5 MB). It runs while the article is being looked up, so most of it is hidden.
        /// </summary>
        public int TimeoutSeconds { get; set; } = 8;

        /// <summary>A page bigger than this is not read. The largest list measured was 1.5 MB.</summary>
        public int MaxPageBytes { get; set; } = 4_000_000;

        /// <summary>How long a page's parsed tables are kept: list articles change slowly, and two authors asking for the same topic is the common case.</summary>
        public int CacheHours { get; set; } = 24;
    }

    /// <summary>
    /// A topic that is a selection across subjects ("General knowledge") is planned by the model
    /// and read from several articles (docs/quiz/ai-quiz-generation-flow.md §2f, ADR 0045).
    /// </summary>
    public sealed class BroadTopicOptions
    {
        /// <summary>
        /// On whenever grounding is. Off, every topic is one subject again — the behaviour before
        /// 2026-11-12. <b>Switch it off on a vendor with a small per-minute token allowance</b>
        /// (Groq's free tier): twelve article excerpts are about 20,000 characters of prompt, three
        /// times what <see cref="SourceOptions.MaxSourceChars"/> was sized to fit there.
        /// </summary>
        public bool Enabled { get; set; } = true;

        /// <summary>
        /// Ask the author when the plan says their topic is unfinished or names nothing (ADR 0054).
        /// Off, such a topic is treated as one subject, as before 2026-12-21. The switch to use if
        /// the model turns out to ask about topics that were fine.
        /// </summary>
        public bool AskWhenUnclear { get; set; } = true;

        /// <summary>
        /// The size of the pool the model is asked for. Much more than one quiz needs, on purpose:
        /// each quiz is a random draw from it, which is what makes two quizzes on "General
        /// knowledge" differ (TopicPlanner, "A pool, and a different draw each time"). 30 until
        /// 2026-11-15: three quizzes emptied it, and the model's first thirty are the subjects
        /// everyone names first.
        /// </summary>
        public int SubtopicsToAsk { get; set; } = 60;

        /// <summary>
        /// How many of the pool one quiz draws and looks up. More than <see cref="MaxSources"/>:
        /// some won't resolve to a clear, long-enough article and are dropped.
        /// </summary>
        public int SubtopicsPerQuiz { get; set; } = 14;

        /// <summary>
        /// How long an author's earlier draws on a topic are remembered, so the next quiz on it
        /// draws something else. In memory only: a restart forgets, and the draw is still random.
        /// </summary>
        public int UsedMemoryDays { get; set; } = 14;

        /// <summary>
        /// The most articles one quiz is written from. 12 since 2026-11-15 (8 before): a
        /// ten-question quiz then takes about one question from each, not two or three from a few.
        /// </summary>
        public int MaxSources { get; set; } = 12;

        /// <summary>
        /// Fewer resolved articles than this and the quiz is written from memory and says so. Two
        /// articles under "General knowledge" would be a quiz about those two things.
        /// </summary>
        public int MinSources { get; set; } = 3;

        /// <summary>
        /// How much of each article is read: its first paragraph and a stretch from a random place
        /// in the rest (<c>QuizGrounding.Excerpt</c>). Twelve of them stay near 5,000 tokens —
        /// what eight openings of 2,500 cost before.
        /// </summary>
        public int MaxCharsPerSource { get; set; } = 1_800;

        /// <summary>How many lookups run at once. Wikimedia answers a burst with HTTP 429.</summary>
        public int LookupConcurrency { get; set; } = 4;

        /// <summary>
        /// The whole set of lookups gets this long; what hasn't answered by then is left out. The
        /// generation still has the model's 10–40 s to spend under Cloudflare's ~100 s.
        /// </summary>
        public int LookupBudgetSeconds { get; set; } = 15;

        /// <summary>Room for the plan's answer: a kind and a pool of sixty titles.</summary>
        public int PlanMaxOutputTokens { get; set; } = 1_800;

        /// <summary>
        /// The planning call's own reasoning effort, like screenshot import's read: sorting a
        /// phrase and naming ten articles needs no long think, and the author is waiting. Blank
        /// keeps the vendor's.
        /// </summary>
        public string? PlanReasoningEffort { get; set; } = "none";

        /// <summary>How long a (language, topic) pool is kept before the model is asked again.</summary>
        public int PlanCacheMinutes { get; set; } = 720;
    }

    public sealed class WikidataFactsOptions
    {
        /// <summary>On whenever grounding is; off sends the article alone, as before 2026-11-05.</summary>
        public bool Enabled { get; set; } = true;

        /// <summary>
        /// The most the facts may add to the prompt. 800 characters is about 200 tokens — room for
        /// a dozen facts without crowding the free tier's per-minute token limit.
        /// </summary>
        public int MaxChars { get; set; } = 800;

        /// <summary>Short on purpose: the article is already in hand, and the facts are a bonus.</summary>
        public int TimeoutSeconds { get; set; } = 3;
    }

    public sealed class MicrosoftLearnOptions
    {
        /// <summary>
        /// On whenever grounding is: it is searched alongside Wikipedia and only used when its
        /// page matches the topic better. Here to switch it off on its own if Learn misbehaves.
        /// </summary>
        public bool Enabled { get; set; } = true;

        /// <summary>Learn's MCP server — keyless and free (learn.microsoft.com/training/support/mcp).</summary>
        public string Endpoint { get; set; } = "https://learn.microsoft.com/api/mcp";
    }
}
