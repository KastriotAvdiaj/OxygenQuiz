using System.Net;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using QuizAPI.Services.Ai.Sources;
using Xunit;

namespace QuizAPI.Tests.Ai;

/// <summary>
/// A topic's facts from its Wikipedia list article (docs/quiz/table-facts.md, ADR 0051): which page,
/// which rows, how they read, and that a miss or a failure is never an error. Wikipedia is replaced by
/// a handler that answers the search with titles and the page with the real World Cup finals tables.
/// </summary>
public class WikipediaTableFactsTests
{
    /// <summary>
    /// Registered as Program.cs registers it. The typed-client factory takes the one public constructor
    /// that accepts an HttpClient, so a second public one fails every AI request at controller creation.
    /// </summary>
    [Fact]
    public void ResolvesAsATypedHttpClient()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddMemoryCache();
        services.AddOptions<SourceOptions>();
        services.AddHttpClient<ITopicFacts, WikipediaTableFacts>();

        using var provider = services.BuildServiceProvider();

        Assert.IsType<WikipediaTableFacts>(provider.GetRequiredService<ITopicFacts>());
    }

    private static readonly string FinalsHtml =
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Ai", "Fixtures", "wikipedia-world-cup-finals.html"));

    /// <summary>Answers search with <paramref name="titles"/> and any page with the finals HTML; counts requests.</summary>
    private sealed class FakeWikipedia(string[] titles, HttpStatusCode pageStatus = HttpStatusCode.OK, TimeSpan? delay = null) : HttpMessageHandler
    {
        public List<string> Requests { get; } = new();

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request.RequestUri!.ToString());
            if (delay is { } d) await Task.Delay(d, ct);
            if (request.RequestUri!.AbsolutePath.EndsWith("api.php"))
            {
                var hits = string.Join(",", titles.Select(t => $"{{\"ns\":0,\"title\":\"{t}\"}}"));
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent($"{{\"query\":{{\"search\":[{hits}]}}}}"),
                };
            }
            return new HttpResponseMessage(pageStatus) { Content = new StringContent(FinalsHtml) };
        }
    }

    private static WikipediaTableFacts Facts(FakeWikipedia wikipedia, TableFactsOptions? options = null, IMemoryCache? cache = null, int seed = 5) =>
        new(new HttpClient(wikipedia), cache ?? new MemoryCache(new MemoryCacheOptions()),
            new SourceOptions { TableFacts = options ?? new TableFactsOptions() }, NullLogger<WikipediaTableFacts>.Instance, new Random(seed));

    private static readonly string[] FinalsSearch =
        { "List of FIFA World Cup final goalscorers", "List of FIFA World Cup finals", "World Cup final", "List of Rugby League World Cup finals" };

    // ── Which page ───────────────────────────────────────────────────────────────────────────

    [Theory]
    [InlineData("Roman emperors", new[] { "List of Roman emperors", "Holy Roman Emperor", "List of Byzantine emperors" }, "List of Roman emperors")]
    [InlineData("World Cup finals", new[] { "List of FIFA World Cup final goalscorers", "List of FIFA World Cup finals" }, "List of FIFA World Cup finals")]
    // Extra words make a narrower list: the world's tallest, not Wilmington's.
    [InlineData("tallest buildings", new[] { "List of tallest buildings in Wilmington", "List of tallest buildings" }, "List of tallest buildings")]
    // A missing word is allowed only when two neighbouring topic words stand together in the title.
    [InlineData("Champions League winners", new[] { "List of winners of J3 League and predecessors", "List of European Cup and UEFA Champions League finals" }, "List of European Cup and UEFA Champions League finals")]
    [InlineData("Champions League winners", new[] { "List of winners of J3 League and predecessors" }, null)]
    // Not a list, however close the title.
    [InlineData("Holy Roman Emperor", new[] { "Holy Roman Emperor" }, null)]
    // A list about something else.
    [InlineData("Pixar films", new[] { "List of DreamWorks films" }, null)]
    public void The_list_whose_title_holds_the_topic_is_chosen(string topic, string[] titles, string? expected) =>
        Assert.Equal(expected, WikipediaTableFacts.PickList(topic, "List of", titles));

    [Fact]
    public void Albanian_lists_are_found_through_inflection()
    {
        // "mbretërit e Shqipërisë" ↔ "Lista e mbretërve shqiptarë": the same words, other endings.
        Assert.Equal("Lista e mbretërve shqiptarë",
            WikipediaTableFacts.PickList("mbretërit e Shqipërisë", "Lista e", new[] { "Lista e mbretërve shqiptarë", "Lista e vendeve" }));
        Assert.Null(WikipediaTableFacts.PickList("kryeministrat e Shqipërisë", "Lista e", new[] { "Kryeministri i Shqipërisë", "Lista e kryeministrave të Holandës" }));
    }

    // ── Which rows, and how they read ────────────────────────────────────────────────────────

    [Fact]
    public async Task A_topic_with_a_list_gets_its_rows_as_numbered_facts()
    {
        var sample = await Facts(new FakeWikipedia(FinalsSearch)).FindAsync("World Cup finals", "English", default);

        Assert.NotNull(sample);
        Assert.StartsWith("Table from \"List of FIFA World Cup finals\"", sample!.Text);
        Assert.Contains("[F1] Year: ", sample.Text);
        // Every row of the main table reads "Column: value" in the page's own column order.
        var finals = sample.Text.Split("\n\n")[0].Split('\n').Skip(1).ToList();
        Assert.All(finals, l => Assert.Matches(@"^\[F\d+\] Year: \d{4} · Winners: [^·]+ · Score: \d+–\d+ · Runners-up: ", l));
        var source = Assert.Single(sample.Sources);
        Assert.Equal("List of FIFA World Cup finals", source.Title);
        Assert.Equal("https://en.wikipedia.org/wiki/List_of_FIFA_World_Cup_finals", source.Url);
        Assert.Equal("CC BY-SA 4.0", source.Licence);
        Assert.Equal(sample.Count, source.Facts);
    }

    [Fact]
    public async Task The_sample_is_capped_and_spans_the_whole_list()
    {
        var sample = await Facts(new FakeWikipedia(FinalsSearch), new TableFactsOptions { MaxFacts = 9, MaxTables = 1 })
            .FindAsync("World Cup finals", "English", default);

        var years = sample!.Text.Split('\n').Where(l => l.StartsWith("[F")).Select(l => int.Parse(l.Split(' ')[2])).ToList();
        Assert.Equal(9, years.Count);
        // Thirds of a chronological list are eras: three from before 1966, three from 1966–1994, three after.
        Assert.Equal(3, years.Count(y => y < 1966));
        Assert.Equal(3, years.Count(y => y > 1994));
    }

    [Fact]
    public async Task Two_quizzes_on_one_topic_read_different_rows()
    {
        var options = new TableFactsOptions { MaxFacts = 6, MaxTables = 1 };
        var first = await Facts(new FakeWikipedia(FinalsSearch), options, seed: 1).FindAsync("World Cup finals", "English", default);
        var second = await Facts(new FakeWikipedia(FinalsSearch), options, seed: 2).FindAsync("World Cup finals", "English", default);

        Assert.NotEqual(first!.Text, second!.Text);
    }

    [Fact]
    public async Task The_character_cap_wins_over_the_row_count()
    {
        var sample = await Facts(new FakeWikipedia(FinalsSearch), new TableFactsOptions { MaxFacts = 30, MaxChars = 600 })
            .FindAsync("World Cup finals", "English", default);

        Assert.True(sample!.Text.Length <= 600, $"{sample.Text.Length} characters");
    }

    [Fact]
    public async Task The_biggest_table_gets_the_biggest_share()
    {
        var sample = await Facts(new FakeWikipedia(FinalsSearch), new TableFactsOptions { MaxFacts = 20, MaxTables = 2 })
            .FindAsync("World Cup finals", "English", default);

        var sections = sample!.Text.Split("\n\n");
        Assert.Equal(2, sections.Length);
        Assert.True(sections[0].Count(c => c == '\n') > sections[1].Count(c => c == '\n'));
    }

    [Fact]
    public void A_table_naming_the_topic_comes_before_a_bigger_one()
    {
        // *President of Kosovo*: "First Lady/Gentleman" is bigger than "Presidents".
        static IReadOnlyList<IReadOnlyList<string>> Rows(int n) =>
            Enumerable.Range(1, n).Select(i => (IReadOnlyList<string>)new[] { $"Name {i}", $"{1990 + i}" }).ToList();
        var tables = new[]
        {
            new WikiTable("First Lady/Gentleman", new[] { "Spouse", "Years" }, Rows(12)),
            new WikiTable("Presidents", new[] { "President", "Took office" }, Rows(6)),
        };
        var facts = Facts(new FakeWikipedia(FinalsSearch), new TableFactsOptions { MaxTables = 1 });

        var sample = facts.Sample("presidents of Kosovo", "President of Kosovo", null, tables)!;

        Assert.StartsWith("Table from \"President of Kosovo\" — Presidents:", sample.Text);
    }

    // ── Misses and failures ──────────────────────────────────────────────────────────────────

    [Fact]
    public async Task No_list_article_is_no_facts_and_no_page_fetched()
    {
        var wikipedia = new FakeWikipedia(new[] { "Photosynthesis", "C4 carbon fixation" });

        Assert.Null(await Facts(wikipedia).FindAsync("Photosynthesis", "English", default));
        Assert.Single(wikipedia.Requests); // the search only
    }

    [Fact]
    public async Task A_failing_page_is_no_facts_not_an_error() =>
        Assert.Null(await Facts(new FakeWikipedia(FinalsSearch, HttpStatusCode.TooManyRequests)).FindAsync("World Cup finals", "English", default));

    [Fact]
    public async Task A_page_over_the_size_limit_is_not_read() =>
        Assert.Null(await Facts(new FakeWikipedia(FinalsSearch), new TableFactsOptions { MaxPageBytes = 10_000 })
            .FindAsync("World Cup finals", "English", default));

    [Fact]
    public async Task A_slow_page_is_cut_off_by_the_timeout() =>
        Assert.Null(await Facts(new FakeWikipedia(FinalsSearch, delay: TimeSpan.FromSeconds(5)), new TableFactsOptions { TimeoutSeconds = 1 })
            .FindAsync("World Cup finals", "English", default));

    [Fact]
    public async Task A_language_with_no_list_prefix_gets_nothing()
    {
        var wikipedia = new FakeWikipedia(FinalsSearch);

        Assert.Null(await Facts(wikipedia).FindAsync("Finales de la Copa Mundial", "Spanish", default));
        Assert.Empty(wikipedia.Requests);
    }

    [Fact]
    public async Task Switched_off_asks_nothing()
    {
        var wikipedia = new FakeWikipedia(FinalsSearch);

        Assert.Null(await Facts(wikipedia, new TableFactsOptions { Enabled = false }).FindAsync("World Cup finals", "English", default));
        Assert.Empty(wikipedia.Requests);
    }

    [Fact]
    public async Task A_page_is_read_once_and_kept()
    {
        var wikipedia = new FakeWikipedia(FinalsSearch);
        var cache = new MemoryCache(new MemoryCacheOptions());

        await Facts(wikipedia, cache: cache).FindAsync("World Cup finals", "English", default);
        await Facts(wikipedia, cache: cache).FindAsync("World Cup finals", "English", default);

        Assert.Single(wikipedia.Requests, r => r.Contains("/rest.php/"));
    }
}
