using Microsoft.Extensions.Options;
using Moq;
using QuizAPI.Services.Ai.Sources;
using Xunit;

namespace QuizAPI.Tests.Ai;

/// <summary>
/// Where table facts enter grounding (docs/quiz/table-facts.md, ADR 0051): beside an article, beside a
/// broad topic's articles, or alone when no article could be used. The article source and the table
/// facts are faked; <c>WikipediaTableFactsTests</c> and <c>WikiTablesTests</c> cover those.
/// </summary>
public class QuizGroundingTableFactsTests
{
    private const string Article = "The FIFA World Cup is an international association football competition.";
    private static readonly GroundingAnswers NoAnswers = new("English", null);

    private const string ListUrl = "https://en.wikipedia.org/wiki/List_of_FIFA_World_Cup_finals";

    private static FactSample Sample(int count) => new(
        "Table from \"List of FIFA World Cup finals\" — Finals:\n" + string.Join('\n', Enumerable.Range(1, count).Select(i => $"[F{i}] Year: {1930 + 4 * i} · Winners: Team {i}")),
        count,
        new[] { new FactSourceRef("wikipedia", "List of FIFA World Cup finals", ListUrl, "CC BY-SA 4.0", count) });

    /// <param name="facts">How many rows the topic's list gives; 0 is none.</param>
    private static Mock<ITopicFacts> Lists(int facts = 12)
    {
        var lists = new Mock<ITopicFacts>();
        lists.Setup(p => p.FindAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
             .ReturnsAsync(facts > 0 ? Sample(facts) : null);
        return lists;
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

    private static QuizGrounding Grounding(Mock<IQuizSourceProvider> source, Mock<ITopicFacts>? lists, ITopicPlanner? planner = null) =>
        new(new[] { source.Object }, Options.Create(new SourceOptions { Enabled = true }), facts: null, planner: planner, topicFacts: lists?.Object);

    [Fact]
    public async Task Facts_follow_the_article_they_were_found_beside()
    {
        var result = await Grounding(Source(Found), Lists(12)).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(GroundingStatus.Grounded, result.Status);
        Assert.Equal("wikipedia", result.Source!.Provider);
        Assert.StartsWith(Article + "\n\nTable from \"List of FIFA World Cup finals\" — Finals:\n[F1]", result.Source.Text);
        Assert.Equal(12, result.Source.FactCount);
        Assert.Equal("List of FIFA World Cup finals", Assert.Single(result.Source.FactSources).Title);
    }

    [Fact]
    public async Task A_topic_with_no_list_is_an_article_alone()
    {
        var result = await Grounding(Source(Found), Lists(0)).GroundAsync("Photosynthesis", NoAnswers, default);

        Assert.Equal(Article, result.Source!.Text);
        Assert.Equal(0, result.Source.FactCount);
    }

    [Fact]
    public async Task Without_the_sampler_nothing_changes()
    {
        var result = await Grounding(Source(Found), lists: null).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(Article, result.Source!.Text);
        Assert.Empty(result.Source.FactSources);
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
        var result = await Grounding(Source(lookup), Lists(12)).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(GroundingStatus.Grounded, result.Status);
        Assert.Equal(GroundedSource.FactsProvider, result.Source!.Provider);
        Assert.True(result.Source.IsFactsOnly);
        // The author's topic, not the list's title: the list is credited in FactSources.
        Assert.Equal("World Cup finals", result.Source.Title);
        Assert.Equal(ListUrl, result.Source.Url);
        Assert.StartsWith("Table from \"List of FIFA World Cup finals\"", result.Source.Text);
    }

    [Theory]
    [MemberData(nameof(NoArticle))]
    public async Task Too_few_facts_alone_is_still_from_memory(string reason, SourceLookup lookup)
    {
        // Under MinFactsAlone (8): three facts are not a quiz.
        var result = await Grounding(Source(lookup), Lists(3)).GroundAsync(
            "World Cup finals", new GroundingAnswers(null, null, AcceptFromMemory: true), default);

        Assert.Equal(GroundingStatus.Ungrounded, result.Status);
        Assert.Equal(reason, result.Reason);
    }

    [Fact]
    public async Task A_search_outage_is_no_question_when_the_list_was_read()
    {
        var result = await Grounding(Source(SourceLookup.Unavailable), Lists(12)).GroundAsync("World Cup finals", NoAnswers, default);

        Assert.Equal(GroundingStatus.Grounded, result.Status);
        Assert.Equal(GroundedSource.FactsProvider, result.Source!.Provider);
        // Still said, for the logs and the record of what happened.
        Assert.Equal(new[] { "wikipedia" }, result.Unreachable);
    }

    [Fact]
    public async Task A_source_outage_with_no_list_still_asks()
    {
        var result = await Grounding(Source(SourceLookup.Unavailable), Lists(0)).GroundAsync("Photosynthesis", NoAnswers, default);

        Assert.Equal(GroundingStatus.SourceUnavailable, result.Status);
    }

    [Fact]
    public async Task None_of_these_turns_down_the_articles_not_the_facts()
    {
        var result = await Grounding(Source(Found), Lists(12))
            .GroundAsync("World Cup finals", new GroundingAnswers("English", null, Declined: true), default);

        Assert.Equal(GroundedSource.FactsProvider, result.Source!.Provider);
    }

    [Fact]
    public async Task An_unsure_search_still_asks_which_article()
    {
        var unsure = SourceLookup.NeedsDisambiguation(new[] { new SourceCandidate("FIFA World Cup", 9000), new SourceCandidate("FIFA Women's World Cup", 8000) });

        var result = await Grounding(Source(unsure), Lists(12)).GroundAsync("World Cup", NoAnswers, default);

        // The facts would be added after the pick; the author's question comes first.
        Assert.Equal(GroundingStatus.NeedsArticle, result.Status);
    }

    [Fact]
    public async Task A_broad_topic_gets_its_lists_rows_after_its_articles()
    {
        var subtopics = new[] { "FIFA World Cup", "Olympic Games", "Tour de France" };
        var planner = new Mock<ITopicPlanner>();
        planner.Setup(p => p.PlanAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
               .ReturnsAsync(new TopicPlan(TopicKind.Broad, subtopics));
        var lists = Lists(12);

        var source = Source(Found);
        source.Setup(p => p.LookupAsync(It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
              .ReturnsAsync((string topic, string? _, CancellationToken _) => SourceLookup.Selected(topic, null, $"{topic} is a long article.", 5000));

        var result = await Grounding(source, lists, planner.Object).GroundAsync("Sports", NoAnswers, default);

        Assert.True(result.Source!.IsCompound);
        Assert.Equal(12, result.Source.FactCount);
        lists.Verify(p => p.FindAsync("Sports", "English", It.IsAny<CancellationToken>()));
    }
}
