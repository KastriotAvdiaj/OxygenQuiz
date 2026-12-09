using Microsoft.Extensions.Options;
using Moq;
using QuizAPI.Services.Ai.Sources;
using QuizAPI.Services.Facts;
using Xunit;

namespace QuizAPI.Tests.Ai;

/// <summary>
/// Where fact-pack facts enter grounding (docs/quiz/fact-grounding.md, ADR 0051): beside an article,
/// beside a broad topic's articles, or alone when no article could be used. The article source and
/// the pack sampler are faked; <c>FactPackGroundingTests</c> covers the sampler itself.
/// </summary>
public class QuizGroundingFactPackTests
{
    private const string Article = "The FIFA World Cup is an international association football competition.";
    private static readonly GroundingAnswers NoAnswers = new("English", null);

    private static FactPackSample Sample(int count) => new(
        "Facts — World Cup finals:\n" + string.Join('\n', Enumerable.Range(1, count).Select(i => $"[F{i}] Final number {i}.")),
        count,
        new[] { new GroundedFactPack("world-cup-finals", "World Cup finals", "https://github.com/openfootball/worldcup.json", "openfootball", "Public domain", count) });

    /// <param name="facts">How many facts the topic reaches; 0 is none.</param>
    private static Mock<IFactPackGrounding> Packs(int facts = 12)
    {
        var packs = new Mock<IFactPackGrounding>();
        packs.Setup(p => p.Sample(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<string>?>()))
             .Returns(facts > 0 ? Sample(facts) : null);
        return packs;
    }

    private static Mock<IQuizSourceProvider> Source(SourceLookup lookup)
    {
        var provider = new Mock<IQuizSourceProvider>();
        provider.SetupGet(p => p.Name).Returns("wikipedia");
        provider.Setup(p => p.SupportsLanguage(It.IsAny<string?>())).Returns(true);
        provider.Setup(p => p.LookupAsync(It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(lookup);
        provider.Setup(p => p.FetchAsync(It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((string title, string? _, CancellationToken _) => SourceLookup.Selected(title, null, Article, 5000));
        return provider;
    }

    private static readonly SourceLookup Found =
        SourceLookup.Selected("FIFA World Cup", "https://en.wikipedia.org/wiki/FIFA_World_Cup", Article, 9000);

    private static QuizGrounding Grounding(Mock<IQuizSourceProvider> source, Mock<IFactPackGrounding>? packs, ITopicPlanner? planner = null) =>
        new(new[] { source.Object }, Options.Create(new SourceOptions { Enabled = true }), facts: null, planner: planner, factPacks: packs?.Object);

    [Fact]
    public async Task Facts_follow_the_article_they_were_found_beside()
    {
        var result = await Grounding(Source(Found), Packs(12)).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(GroundingStatus.Grounded, result.Status);
        Assert.Equal("wikipedia", result.Source!.Provider);
        Assert.StartsWith(Article + "\n\nFacts — World Cup finals:\n[F1]", result.Source.Text);
        Assert.Equal(12, result.Source.FactPackFacts);
        Assert.Equal("world-cup-finals", Assert.Single(result.Source.FactPacks).Slug);
    }

    [Fact]
    public async Task A_topic_that_reaches_no_pack_is_an_article_alone()
    {
        var result = await Grounding(Source(Found), Packs(0)).GroundAsync("Photosynthesis", NoAnswers, default);

        Assert.Equal(Article, result.Source!.Text);
        Assert.Equal(0, result.Source.FactPackFacts);
    }

    [Fact]
    public async Task Without_the_sampler_nothing_changes()
    {
        var result = await Grounding(Source(Found), packs: null).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(Article, result.Source!.Text);
        Assert.Empty(result.Source.FactPacks);
    }

    public static TheoryData<string, SourceLookup> NoArticle => new()
    {
        { "not-found", SourceLookup.NotFound },
        { "too-thin", SourceLookup.TooThin("Stub", null, 40) },
    };

    [Theory]
    [MemberData(nameof(NoArticle))]
    public async Task With_no_usable_article_the_facts_are_the_material(string _, SourceLookup lookup)
    {
        var result = await Grounding(Source(lookup), Packs(12)).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(GroundingStatus.Grounded, result.Status);
        Assert.Equal(GroundedSource.FactPacksProvider, result.Source!.Provider);
        Assert.True(result.Source.IsFactPacksOnly);
        Assert.Equal("World Cup finals", result.Source.Title);
        // One pack: the source links to it, as an article's source links to the article.
        Assert.Equal("https://github.com/openfootball/worldcup.json", result.Source.Url);
        Assert.StartsWith("Facts — World Cup finals:", result.Source.Text);
    }

    [Theory]
    [MemberData(nameof(NoArticle))]
    public async Task Too_few_facts_alone_is_still_from_memory(string reason, SourceLookup lookup)
    {
        // Under MinFactsAlone (8): three facts are not a quiz.
        var result = await Grounding(Source(lookup), Packs(3)).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(GroundingStatus.Ungrounded, result.Status);
        Assert.Equal(reason, result.Reason);
    }

    [Fact]
    public async Task A_source_outage_is_no_question_when_the_packs_have_the_topic()
    {
        var result = await Grounding(Source(SourceLookup.Unavailable), Packs(12)).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(GroundingStatus.Grounded, result.Status);
        Assert.Equal(GroundedSource.FactPacksProvider, result.Source!.Provider);
        // Still said, for the logs and the record of what happened.
        Assert.Equal(new[] { "wikipedia" }, result.Unreachable);
    }

    [Fact]
    public async Task A_source_outage_with_no_pack_still_asks()
    {
        var result = await Grounding(Source(SourceLookup.Unavailable), Packs(0)).GroundAsync("Photosynthesis", NoAnswers, default);

        Assert.Equal(GroundingStatus.SourceUnavailable, result.Status);
    }

    [Fact]
    public async Task None_of_these_turns_down_the_articles_not_the_facts()
    {
        var result = await Grounding(Source(Found), Packs(12))
            .GroundAsync("World Cup finals", new GroundingAnswers("English", null, Declined: true), default);

        Assert.Equal(GroundedSource.FactPacksProvider, result.Source!.Provider);
    }

    [Fact]
    public async Task An_unsure_search_still_asks_which_article()
    {
        var unsure = SourceLookup.NeedsDisambiguation(new[] { new SourceCandidate("FIFA World Cup", 9000), new SourceCandidate("FIFA Women's World Cup", 8000) });

        var result = await Grounding(Source(unsure), Packs(12)).GroundAsync("World Cup", NoAnswers, default);

        // The facts would be added after the pick; the author's question comes first.
        Assert.Equal(GroundingStatus.NeedsArticle, result.Status);
    }

    [Fact]
    public async Task A_broad_topic_reaches_packs_through_its_planned_subtopics()
    {
        var subtopics = new[] { "FIFA World Cup", "Olympic Games", "Tour de France" };
        var planner = new Mock<ITopicPlanner>();
        planner.Setup(p => p.PlanAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
               .ReturnsAsync(new TopicPlan(TopicKind.Broad, subtopics));
        var packs = Packs(12);

        var source = Source(Found);
        source.Setup(p => p.LookupAsync(It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
              .ReturnsAsync((string topic, string? _, CancellationToken _) => SourceLookup.Selected(topic, null, $"{topic} is a long article.", 5000));

        var result = await Grounding(source, packs, planner.Object).GroundAsync("Sports", NoAnswers, default);

        Assert.True(result.Source!.IsCompound);
        Assert.Equal(12, result.Source.FactPackFacts);
        packs.Verify(p => p.Sample("Sports", "English", It.Is<IReadOnlyList<string>?>(s => s != null && s.SequenceEqual(subtopics))));
    }
}
