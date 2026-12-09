using Microsoft.Extensions.Logging.Abstractions;
using QuizAPI.Services.Ai.Sources;
using QuizAPI.Services.Facts;
using Xunit;

namespace QuizAPI.Tests.Facts;

/// <summary>
/// Fact packs as source material for a grounded generation (docs/quiz/fact-grounding.md, ADR 0051):
/// which packs a topic reaches, which facts it gets, and how they read. In-memory packs for the
/// rules; the shipped packs for "every one of them can be said".
/// </summary>
public class FactPackGroundingTests
{
    /// <summary>A record pack of <paramref name="count"/> finals, the first the most popular.</summary>
    private static FactPack Finals(int count = 20, string slug = "world-cup-finals") => new()
    {
        Slug = slug,
        Kind = FactKinds.Record,
        Source = FactSources.OpenFootball,
        SourceUrl = "https://github.com/openfootball/worldcup.json",
        Licence = "Public domain",
        Title = new() { ["English"] = "World Cup finals", ["Albanian"] = "Finalet e Kupës së Botës" },
        Topics = new()
        {
            ["English"] = new() { "world cup", "football", "fifa" },
            ["Albanian"] = new() { "kampionati boteror", "futboll" },
        },
        Templates = new()
        {
            ["English"] = new() { [FactStyles.Statement] = new Wordings(new[] { "In {year}, {winner} beat {runnerUp} {score} in the World Cup final." }) },
            ["Albanian"] = new() { [FactStyles.Statement] = new Wordings(new[] { "Në {year}, {winner} mundi {runnerUp} {score} në finalen e Kupës së Botës." }) },
        },
        Facts = Enumerable.Range(0, count).Select(i => new Fact
        {
            Subject = $"WC{1930 + 4 * i}",
            Sitelinks = 1000 - i,
            Fields = new() { ["year"] = $"{1930 + 4 * i}" },
            Labels = new()
            {
                ["English"] = new FactLabels
                {
                    Subject = $"{1930 + 4 * i} FIFA World Cup",
                    Fields = new() { ["year"] = $"{1930 + 4 * i}", ["winner"] = $"Winner{i}", ["runnerUp"] = $"RunnerUp{i}", ["score"] = "2–1" },
                },
                ["Albanian"] = new FactLabels
                {
                    Subject = $"Kupa e Botës {1930 + 4 * i}",
                    // Albanian names missing for the last few — those records aren't said in Albanian.
                    Fields = i < count - 3
                        ? new() { ["year"] = $"{1930 + 4 * i}", ["winner"] = $"Fituesi{i}", ["runnerUp"] = $"Humbësi{i}", ["score"] = "2–1" }
                        : new() { ["year"] = $"{1930 + 4 * i}" },
                },
            },
        }).ToList(),
    };

    /// <summary>An entity pack that grounds on "ballon d'or".</summary>
    private static FactPack BallonDor() => new()
    {
        Slug = "ballon-dor",
        Kind = FactKinds.Entity,
        Title = new() { ["English"] = "Ballon d'Or winners" },
        Topics = new() { ["English"] = new() { "ballon d'or", "football" } },
        Templates = new() { ["English"] = new() { [FactStyles.Statement] = new Wordings(new[] { "{subject} was won by {value}." }) } },
        Facts = Enumerable.Range(0, 12).Select(i => new Fact
        {
            Subject = $"Q{100 + i}",
            Value = $"Q{200 + i}",
            Sitelinks = 50 - i,
            Labels = new() { ["English"] = new FactLabels { Subject = $"Ballon d'Or {2000 + i}", Value = $"Player{i}" } },
        }).ToList(),
    };

    private sealed class Catalog(params FactPack[] packs) : IFactPackCatalog
    {
        public IReadOnlyList<FactPack> All { get; } = packs;
        public FactPack? Find(string slug) => All.FirstOrDefault(p => p.Slug == slug);
    }

    private static FactPackGrounding Grounding(FactPackGroundingOptions? options = null, int seed = 7, params FactPack[] packs) =>
        new(new Catalog(packs.Length > 0 ? packs : new[] { Finals(), BallonDor() }), options ?? new FactPackGroundingOptions(), new Random(seed));

    private static List<string> FactLines(FactPackSample sample) =>
        sample.Text.Split('\n').Where(l => l.StartsWith("[F", StringComparison.Ordinal)).ToList();

    // ── Which packs a topic reaches ──────────────────────────────────────────────────────────

    [Theory]
    [InlineData("World Cup finals")]
    [InlineData("the history of the FIFA World Cup")]
    [InlineData("Famous footballers")] // "footballers": five-letter prefix, as article titles are compared
    public void A_topic_containing_a_packs_phrase_reaches_it(string topic)
    {
        var sample = Grounding(packs: Finals()).Sample(topic, "English");

        Assert.NotNull(sample);
        Assert.Equal("world-cup-finals", Assert.Single(sample!.Packs).Slug);
    }

    [Fact]
    public void Every_word_of_a_phrase_must_be_there()
    {
        // "cup" alone is not "world cup": a quiz about the Stanley Cup reaches nothing.
        Assert.Null(Grounding().Sample("Stanley Cup champions", "English"));
    }

    [Fact]
    public void Diacritics_and_inflection_dont_stop_an_Albanian_topic()
    {
        var sample = Grounding().Sample("Kampionati Botëror i Futbollit", "Albanian");

        Assert.Equal("world-cup-finals", Assert.Single(sample!.Packs).Slug);
    }

    [Fact]
    public void Phrases_are_per_language()
    {
        // The Albanian phrases don't route an English topic, and a pack with no Albanian topics
        // (Ballon d'Or here) never grounds an Albanian quiz.
        Assert.Null(Grounding().Sample("kampionati boteror", "English"));
        Assert.Null(Grounding(packs: BallonDor()).Sample("futboll", "Albanian"));
    }

    [Fact]
    public void A_broad_topic_reaches_packs_through_its_subtopics()
    {
        var sample = Grounding().Sample("Sports trivia", "English", new[] { "Olympic Games", "FIFA World Cup" });

        Assert.Equal("world-cup-finals", Assert.Single(sample!.Packs).Slug);
    }

    [Fact]
    public void A_wide_topic_reaches_several_packs_longest_phrase_first()
    {
        var sample = Grounding().Sample("football ballon d'or", "English");

        // "ballon d'or" is three words ("ballon", "d", "or"), "football" one: the longer phrase is the more specific match.
        Assert.Equal(new[] { "ballon-dor", "world-cup-finals" }, sample!.Packs.Select(p => p.Slug));
    }

    [Fact]
    public void No_more_packs_than_allowed()
    {
        var packs = Enumerable.Range(0, 5).Select(i => Finals(slug: $"finals-{i}")).ToArray();

        var sample = Grounding(new FactPackGroundingOptions { MaxPacks = 3 }, packs: packs).Sample("football", "English");

        Assert.Equal(3, sample!.Packs.Count);
        Assert.Equal(3, sample.Packs.Select(p => p.Slug).Distinct().Count());
    }

    [Fact]
    public void Packs_that_match_equally_take_turns()
    {
        // Five packs all reached by "football", three used: which three varies, so a pack is
        // never starved because its name sorts last or it has fewer facts.
        var packs = Enumerable.Range(0, 5).Select(i => Finals(count: 10 + i, slug: $"finals-{i}")).ToArray();
        var options = new FactPackGroundingOptions { MaxPacks = 3 };

        var drawn = Enumerable.Range(1, 20)
            .SelectMany(seed => Grounding(options, seed, packs).Sample("football", "English")!.Packs.Select(p => p.Slug))
            .ToHashSet();

        Assert.Equal(5, drawn.Count);
    }

    [Fact]
    public void A_pack_marked_quiz_only_grounds_nothing()
    {
        var pack = Finals();
        pack.Uses = new() { FactUses.Quiz };

        Assert.Null(Grounding(packs: pack).Sample("world cup", "English"));
    }

    [Fact]
    public void Switched_off_samples_nothing() =>
        Assert.Null(Grounding(new FactPackGroundingOptions { Enabled = false }).Sample("world cup", "English"));

    // ── Which facts ──────────────────────────────────────────────────────────────────────────

    [Fact]
    public void A_sample_is_capped_and_numbered_from_one()
    {
        var sample = Grounding(new FactPackGroundingOptions { MaxFacts = 9 }).Sample("world cup", "English")!;

        var lines = FactLines(sample);
        Assert.Equal(9, sample.Count);
        Assert.Equal(9, lines.Count);
        Assert.Equal(Enumerable.Range(1, 9).Select(n => $"[F{n}]"), lines.Select(l => l[..(l.IndexOf(']') + 1)]));
        Assert.Equal(9, sample.Packs.Single().Facts);
    }

    [Fact]
    public void A_sample_mixes_famous_middling_and_obscure_facts()
    {
        // 20 finals in three popularity thirds; 6 facts must take two from each.
        var sample = Grounding(new FactPackGroundingOptions { MaxFacts = 6 }).Sample("world cup", "English")!;

        var years = FactLines(sample).Select(l => int.Parse(l.Split(' ')[2].TrimEnd(','))).ToList();
        var indexes = years.Select(y => (y - 1930) / 4).ToList();
        Assert.Equal(2, indexes.Count(i => i < 7));
        Assert.Equal(2, indexes.Count(i => i is >= 7 and < 14));
        Assert.Equal(2, indexes.Count(i => i >= 14));
    }

    [Fact]
    public void Two_generations_on_one_topic_read_different_facts()
    {
        var options = new FactPackGroundingOptions { MaxFacts = 6 };
        var first = FactLines(Grounding(options, seed: 1).Sample("world cup", "English")!).Select(l => l[(l.IndexOf(']') + 2)..]);
        var second = FactLines(Grounding(options, seed: 2).Sample("world cup", "English")!).Select(l => l[(l.IndexOf(']') + 2)..]);

        Assert.NotEqual(first.Order(), second.Order());
    }

    [Fact]
    public void The_budget_is_split_between_packs()
    {
        var sample = Grounding(new FactPackGroundingOptions { MaxFacts = 10 }).Sample("football ballon d'or", "English")!;

        Assert.Equal(new[] { 5, 5 }, sample.Packs.Select(p => p.Facts));
        Assert.Equal(10, sample.Count);
    }

    [Fact]
    public void The_character_cap_wins_over_the_fact_count()
    {
        var sample = Grounding(new FactPackGroundingOptions { MaxFacts = 30, MaxChars = 300 }).Sample("world cup", "English")!;

        Assert.True(sample.Text.Length <= 300, $"{sample.Text.Length} characters");
        Assert.True(sample.Count is > 0 and < 30);
    }

    [Fact]
    public void A_record_missing_a_field_in_the_language_is_left_out()
    {
        // The last three finals have no Albanian names for winner and runner-up.
        var sample = Grounding(new FactPackGroundingOptions { MaxFacts = 100 }).Sample("futboll", "Albanian")!;

        Assert.Equal(17, sample.Count);
        Assert.DoesNotContain("{", sample.Text);
    }

    // ── How they read ────────────────────────────────────────────────────────────────────────

    [Fact]
    public void Each_fact_is_the_packs_own_sentence_under_a_heading()
    {
        var sample = Grounding(new FactPackGroundingOptions { MaxFacts = 3 }).Sample("world cup", "English")!;

        Assert.StartsWith("Facts — World Cup finals:\n[F1] In ", sample.Text);
        Assert.All(FactLines(sample), l => Assert.Matches(@"^\[F\d+\] In \d{4}, Winner\d+ beat RunnerUp\d+ 2–1 in the World Cup final\.$", l));
    }

    [Fact]
    public void A_pack_is_credited_with_its_source_and_licence()
    {
        var pack = Grounding().Sample("world cup", "English")!.Packs.Single();

        Assert.Equal("World Cup finals", pack.Title);
        Assert.Equal("https://github.com/openfootball/worldcup.json", pack.Url);
        Assert.Equal("openfootball", pack.Source);
        Assert.Equal("Public domain", pack.Licence);
    }

    [Fact]
    public void Entity_packs_are_said_with_their_statement_template()
    {
        var sample = Grounding(packs: BallonDor()).Sample("ballon d'or", "English")!;

        Assert.All(FactLines(sample), l => Assert.Matches(@"^\[F\d+\] Ballon d'Or \d{4} was won by Player\d+\.$", l));
    }

    // ── The shipped packs ────────────────────────────────────────────────────────────────────

    public static IEnumerable<object[]> ShippedGroundingPacks() =>
        new FactPackCatalog(NullLogger<FactPackCatalog>.Instance).All
            .Where(p => p.Grounds && p.Topics.Count > 0)
            .Select(p => new object[] { p.Slug });

    [Theory]
    [MemberData(nameof(ShippedGroundingPacks))]
    public void Every_shipped_grounding_pack_can_say_most_of_its_facts_in_each_topic_language(string slug)
    {
        var pack = new FactPackCatalog(NullLogger<FactPackCatalog>.Instance).Find(slug)!;

        foreach (var language in pack.Topics.Keys)
        {
            var said = pack.Facts.Select(f => FactStatements.Render(pack, f, language)).OfType<string>().ToList();
            Assert.True(said.Count >= pack.Facts.Count / 2, $"{slug} says {said.Count} of {pack.Facts.Count} facts in {language}");
            Assert.All(said, s => Assert.DoesNotContain("{", s));
            // A topic phrase of the pack's own must reach it.
            var phrase = pack.Topics[language][0];
            Assert.Contains(FactPackGrounding.Match(new[] { pack }, language, new[] { phrase }), m => m.Pack.Slug == slug);
        }
    }
}
