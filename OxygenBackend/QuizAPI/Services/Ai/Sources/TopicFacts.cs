using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace QuizAPI.Services.Ai.Sources
{
    /// <summary>A page a generation's facts came from — what the review names, links and credits.</summary>
    /// <param name="Provider">"wikipedia" today.</param>
    /// <param name="Licence">The content's licence, as the review credits it ("CC BY-SA 4.0").</param>
    /// <param name="Facts">How many of its rows went into the material.</param>
    public sealed record FactSourceRef(string Provider, string Title, string? Url, string? Licence, int Facts);

    /// <summary>A topic's facts, as one block of text, and the pages they came from.</summary>
    /// <param name="Text">A heading per table and one <c>[F1] …</c> line per row.</param>
    public sealed record FactSample(string Text, int Count, IReadOnlyList<FactSourceRef> Sources);

    /// <summary>
    /// Facts about any typed topic, fetched while the quiz is being made (docs/quiz/table-facts.md,
    /// ADR 0051). Never throws: a miss, a slow page or an error is null, and grounding goes on
    /// without facts.
    /// </summary>
    public interface ITopicFacts
    {
        Task<FactSample?> FindAsync(string topic, string language, CancellationToken ct);
    }

    /// <summary>
    /// A topic's facts from the data tables of its Wikipedia list article: "Roman emperors" →
    /// <i>List of Roman emperors</i>, "Pixar films" → <i>List of Pixar films</i>.
    ///
    /// <para><b>Why list articles.</b> One article rarely holds enough facts for a quiz about a
    /// set of things — the reigns of seventy emperors, twenty-two World Cup finals — and an
    /// article-first design ends at one lookup per question. Wikipedia already keeps those sets as
    /// tables in its list articles, for nearly every topic people quiz on, under the same licence
    /// the app already credits. Nothing is stored ahead of time: the page is found and read when a
    /// quiz is asked for, so any topic with a list article works.</para>
    ///
    /// <para><b>Finding the page.</b> Wikipedia's search for <c>intitle:list &lt;topic&gt;</c>
    /// (the language's own word); a candidate must begin with the language's list prefix ("List
    /// of", "Lista e") and contain most of the topic's words (<see cref="TitleMatch"/>). The best
    /// coverage wins, then search rank. No list article: no facts — the article alone, as before.</para>
    ///
    /// <para><b>Reading it.</b> The page's HTML from the REST API (Parsoid, cached by Wikimedia),
    /// parsed by <see cref="WikiTables"/>; the parsed tables are cached for a day. The biggest
    /// tables are used, rows drawn from their start, middle and end in turn at random — lists are
    /// mostly chronological, so a sample spans eras and two quizzes differ.</para>
    ///
    /// <para><b>How a row reads.</b> <c>[F3] Reign: 98–117 · Name: Trajan · Group: Nerva–Antonine
    /// dynasty</c> under a heading naming the page and table. Column: value pairs, explicit, one row
    /// per line — research on giving models structured facts found compact explicit records keep it
    /// closest to the data. Written by code, so a question's quote is found in the material word
    /// for word.</para>
    /// </summary>
    public sealed class WikipediaTableFacts : ITopicFacts
    {
        private const string Licence = "CC BY-SA 4.0";

        private readonly HttpClient _http;
        private readonly IMemoryCache _cache;
        private readonly SourceOptions _source;
        private readonly TableFactsOptions _options;
        private readonly ILogger<WikipediaTableFacts> _logger;
        private readonly Random _random;

        public WikipediaTableFacts(
            HttpClient http, IMemoryCache cache, IOptions<SourceOptions> options, ILogger<WikipediaTableFacts> logger)
            : this(http, cache, options.Value, logger, Random.Shared) { }

        /// <summary>
        /// For tests: a fixed seed. Internal, not public — the typed-client factory refuses a type with
        /// two public constructors that both take an HttpClient.
        /// </summary>
        internal WikipediaTableFacts(
            HttpClient http, IMemoryCache cache, SourceOptions options, ILogger<WikipediaTableFacts> logger, Random random)
        {
            _http = http;
            _cache = cache;
            _source = options;
            _options = options.TableFacts;
            _logger = logger;
            _random = random;
        }

        public async Task<FactSample?> FindAsync(string topic, string language, CancellationToken ct)
        {
            if (!_options.Enabled || string.IsNullOrWhiteSpace(topic)) return null;
            var domain = Lookup(_source.LanguageDomains, language);
            var prefix = Lookup(_options.ListPrefixes, language);
            if (domain is null || prefix is null) return null;

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Max(1, _options.TimeoutSeconds)));
            try
            {
                // A list page can hold no data table at all (the research found *List of heads of
                // state of Kosovo* empty): then the next candidate is tried, once.
                foreach (var title in (await FindListsAsync(domain, prefix, topic, timeout.Token)).Take(2))
                {
                    var tables = await TablesAsync(domain, title, timeout.Token);
                    if (tables is { Count: > 0 }) return Sample(topic, title, PageUrl(domain, title), tables);
                }
                return null;
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or OperationCanceledException or JsonException)
            {
                if (ct.IsCancellationRequested) throw;
                _logger.LogInformation("No table facts for {Topic} ({Language}): {Reason}", topic, language, e.Message);
                return null;
            }
        }

        // ── The page ─────────────────────────────────────────────────────────────────────────

        /// <summary>The list articles for the topic, best first; empty when none is a good enough match.</summary>
        private async Task<IReadOnlyList<string>> FindListsAsync(string domain, string prefix, string topic, CancellationToken ct)
        {
            var firstWord = prefix.Split(' ', StringSplitOptions.RemoveEmptyEntries)[0];
            var query = $"intitle:{firstWord} {topic.Trim()}";
            var url = $"https://{domain}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&list=search&srprop=&srlimit=10&srsearch={Uri.EscapeDataString(query)}";
            var body = await GetStringAsync(url, "application/json", ct);
            var titles = JsonNode.Parse(body)?["query"]?["search"]?.AsArray()
                             .Select(h => h?["title"]?.GetValue<string>())
                             .OfType<string>()
                             .ToList()
                         ?? new List<string>();
            return RankLists(topic, prefix, titles);
        }

        /// <summary>The best list title among search results, or null — <see cref="RankLists"/>'s first.</summary>
        internal static string? PickList(string topic, string prefix, IReadOnlyList<string> titles) =>
            RankLists(topic, prefix, titles).FirstOrDefault();

        /// <summary>
        /// The best list title for a topic among search results: it must begin with the list prefix
        /// and contain at least two thirds of the topic's words (all of them for a one- or two-word
        /// topic). When a word is missing, two of the topic's neighbouring words must stand together
        /// in the title too: "Champions League winners" may become <i>List of European Cup and UEFA
        /// Champions League finals</i> ("Champions League" together) but never <i>List of winners of
        /// J3 League</i> ("winners" and "league", apart) — measured 2026-12-10, the search offered
        /// both. Most words first, then the fewest extra words (the world's tallest buildings, not
        /// Wilmington's), then the search's own order. Pure, for tests.
        /// </summary>
        internal static IReadOnlyList<string> RankLists(string topic, string prefix, IReadOnlyList<string> titles)
        {
            var wanted = TitleMatch.Words(topic);
            if (wanted.Count == 0) return Array.Empty<string>();
            var needed = wanted.Count <= 2 ? wanted.Count : (int)Math.Ceiling(wanted.Count * 2 / 3.0);

            return titles
                .Select((title, rank) => (title, rank))
                .Where(t => t.title.StartsWith(prefix + " ", StringComparison.OrdinalIgnoreCase))
                .Select(t =>
                {
                    var words = TitleMatch.Words(t.title);
                    var found = wanted.Count(w => words.Any(x => TitleMatch.Same(w, x)));
                    // Extra words beyond the topic make a narrower list ("… in Iowa"): fewer is better.
                    var extra = words.Count - found;
                    return (t.title, t.rank, found, extra);
                })
                .Where(t => t.found >= needed && (t.found == wanted.Count || SharesAPair(wanted, TitleMatch.Words(t.title))))
                .OrderByDescending(t => t.found)
                .ThenBy(t => t.extra)
                .ThenBy(t => t.rank)
                .Select(t => t.title)
                .ToList();
        }

        /// <summary>Whether two words next to each other in the topic are next to each other, in order, in the title.</summary>
        private static bool SharesAPair(IReadOnlyList<string> topic, IReadOnlyList<string> title)
        {
            for (var i = 0; i + 1 < topic.Count; i++)
                for (var j = 0; j + 1 < title.Count; j++)
                    if (TitleMatch.Same(topic[i], title[j]) && TitleMatch.Same(topic[i + 1], title[j + 1]))
                        return true;
            return false;
        }

        private async Task<IReadOnlyList<WikiTable>?> TablesAsync(string domain, string title, CancellationToken ct)
        {
            var key = $"wiki-tables:{domain}:{title}";
            if (_cache.TryGetValue(key, out IReadOnlyList<WikiTable>? cached)) return cached;

            var url = $"https://{domain}.wikipedia.org/w/rest.php/v1/page/{Uri.EscapeDataString(title.Replace(' ', '_'))}/html";
            var html = await GetStringAsync(url, "text/html", ct);
            var tables = WikiTables.MergeAlike(WikiTables.Parse(html))
                .Where(t => t.Rows.Count >= _options.MinRows)
                .ToList();

            _cache.Set(key, (IReadOnlyList<WikiTable>)tables, TimeSpan.FromHours(Math.Max(1, _options.CacheHours)));
            return tables;
        }

        private async Task<string> GetStringAsync(string url, string accept, CancellationToken ct)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            // Wikimedia's policy: an anonymous agent is answered with 429.
            request.Headers.TryAddWithoutValidation("User-Agent", _source.UserAgent);
            request.Headers.TryAddWithoutValidation("Accept", accept);
            using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!response.IsSuccessStatusCode)
                throw new HttpRequestException($"Wikipedia answered HTTP {(int)response.StatusCode}.");
            if (response.Content.Headers.ContentLength > _options.MaxPageBytes)
                throw new HttpRequestException($"The page is {response.Content.Headers.ContentLength} bytes.");

            // Pages usually come without a length (compressed, chunked): count while reading.
            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var buffer = new MemoryStream();
            var chunk = new byte[81_920];
            int read;
            while ((read = await stream.ReadAsync(chunk, ct)) > 0)
            {
                buffer.Write(chunk, 0, read);
                if (buffer.Length > _options.MaxPageBytes)
                    throw new HttpRequestException($"The page is over {_options.MaxPageBytes} bytes.");
            }
            return Encoding.UTF8.GetString(buffer.GetBuffer(), 0, (int)buffer.Length);
        }

        // ── The sample ───────────────────────────────────────────────────────────────────────

        /// <summary>
        /// The rows a generation reads: up to <see cref="TableFactsOptions.MaxFacts"/> from the
        /// biggest <see cref="TableFactsOptions.MaxTables"/> tables, shared by their sizes, under
        /// <see cref="TableFactsOptions.MaxChars"/>. Null when no table has a row. Pure apart from
        /// the Random, for tests.
        /// </summary>
        internal FactSample? Sample(string topic, string title, string? url, IReadOnlyList<WikiTable> tables)
        {
            // Tables that name the topic's words (in their label or columns) first, then the biggest:
            // on *President of Kosovo* the "First Lady/Gentleman" table is bigger than "Presidents".
            var wanted = TitleMatch.Words(topic);
            int Named(WikiTable t)
            {
                var words = TitleMatch.Words($"{t.Label} {string.Join(" ", t.Columns)}");
                return wanted.Count(w => words.Any(x => TitleMatch.Same(w, x)));
            }
            var chosen = tables
                .Where(t => t.Rows.Count >= _options.MinRows)
                .OrderByDescending(Named)
                .ThenByDescending(t => t.Rows.Count * Math.Min(t.Columns.Count, 6))
                .Take(Math.Max(1, _options.MaxTables))
                .ToList();
            if (chosen.Count == 0) return null;

            // Shares by size: the main list gets most rows, a 13-row summary beside it a few.
            var total = chosen.Sum(t => t.Rows.Count);
            var text = new StringBuilder();
            var number = 0;

            foreach (var table in chosen)
            {
                var perTable = Math.Max(Math.Min(3, _options.MaxFacts),
                    (int)Math.Round(_options.MaxFacts * (double)table.Rows.Count / total));
                perTable = Math.Min(perTable, _options.MaxFacts - number);
                if (perTable <= 0) break;
                var heading = table.Label is null ? $"Table from \"{title}\":" : $"Table from \"{title}\" — {table.Label}:";
                var lines = new List<string>();
                var used = text.Length + heading.Length + 2;
                foreach (var row in Draw(table.Rows, perTable, _random))
                {
                    var line = $"[F{number + lines.Count + 1}] {Row(table.Columns, row)}";
                    if (used + line.Length + 1 > _options.MaxChars) break;
                    lines.Add(line);
                    used += line.Length + 1;
                }
                if (lines.Count == 0) continue;
                if (text.Length > 0) text.Append("\n\n");
                text.Append(heading);
                foreach (var line in lines) text.Append('\n').Append(line);
                number += lines.Count;
            }

            return number == 0
                ? null
                : new FactSample(text.ToString(), number, new[] { new FactSourceRef("wikipedia", title, url, Licence, number) });
        }

        /// <summary>"Column: value · Column: value", empty cells left out, cut to <see cref="TableFactsOptions.MaxRowChars"/>.</summary>
        private string Row(IReadOnlyList<string> columns, IReadOnlyList<string> row)
        {
            var text = string.Join(" · ", columns
                .Select((c, i) => (c, v: i < row.Count ? row[i] : ""))
                .Where(p => p.v.Length > 0)
                .Select(p => $"{p.c}: {p.v}"));
            return text.Length <= _options.MaxRowChars ? text : text[.._options.MaxRowChars].TrimEnd() + "…";
        }

        /// <summary>
        /// Up to <paramref name="count"/> rows, from the table's first, middle and last third in
        /// turn, each at random. A table smaller than that is used whole, in its own order.
        /// </summary>
        internal static IEnumerable<IReadOnlyList<string>> Draw(IReadOnlyList<IReadOnlyList<string>> rows, int count, Random random)
        {
            if (rows.Count <= count) return rows;
            var third = (int)Math.Ceiling(rows.Count / 3.0);
            var tiers = Enumerable.Range(0, 3)
                .Select(i => rows.Skip(i * third).Take(third).OrderBy(_ => random.Next()).ToList())
                .Where(t => t.Count > 0)
                .ToList();
            var drawn = new List<IReadOnlyList<string>>(count);
            for (var round = 0; drawn.Count < count; round++)
            {
                var took = false;
                foreach (var tier in tiers)
                {
                    if (round >= tier.Count || drawn.Count >= count) continue;
                    drawn.Add(tier[round]);
                    took = true;
                }
                if (!took) break;
            }
            return drawn;
        }

        private static string PageUrl(string domain, string title) =>
            $"https://{domain}.wikipedia.org/wiki/{Uri.EscapeDataString(title.Replace(' ', '_'))}";

        /// <summary>Case-insensitive, because configuration binding drops the dictionary's comparer (see WikipediaSourceProvider).</summary>
        private static string? Lookup(Dictionary<string, string> map, string key)
        {
            foreach (var pair in map)
                if (string.Equals(pair.Key, key, StringComparison.OrdinalIgnoreCase))
                    return string.IsNullOrWhiteSpace(pair.Value) ? null : pair.Value;
            return null;
        }
    }
}
