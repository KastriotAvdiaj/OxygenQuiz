using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using QuizAPI.Models.Ai;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Ai;
using QuizAPI.Services.Ai.Sources;
using Xunit;

namespace QuizAPI.Tests.Ai;

/// <summary>
/// The call that tells a broad topic from one subject (docs/quiz/ai-quiz-generation-flow.md §2f).
/// What matters here is what it does around the model: it reads the reply strictly, never fails a
/// generation, leaves a ledger row for the money it spent, and doesn't spend twice on one topic.
/// </summary>
public class TopicPlannerTests
{
    private const string Broad =
        """{"kind":"broad","subtopics":["Solar System","French Revolution","Amazon River"]}""";

    /// <summary>A broad reply naming <paramref name="count"/> subjects: "A1", "A2", … for prefix "A".</summary>
    private static string Pool(int count, string prefix = "A") =>
        $$"""{"kind":"broad","subtopics":[{{string.Join(",", Enumerable.Range(1, count).Select(i => $"\"{prefix}{i}\""))}}]}""";

    /// <param name="User">Who the plan is for — passed to every call, as the generation passes it.</param>
    private sealed record Harness(
        TopicPlanner Planner, Mock<IQuizAiProvider> Model, List<AiGenerationUsage> Rows, List<string> Prompts, Guid? User);

    private static Harness Build(
        string reply = Broad,
        bool signedIn = true,
        int? remaining = 2,
        bool overBudget = false,
        bool aiEnabled = true,
        bool broadEnabled = true,
        string? effort = "none",
        Exception? throws = null,
        Func<string, string>? replyFor = null,
        Guid? userId = null,
        IMemoryCache? cache = null)
    {
        var prompts = new List<string>();
        var model = new Mock<IQuizAiProvider>();
        model.SetupGet(m => m.Model).Returns("test-model");
        var withEffort = model.Setup(m => m.CompleteJsonAsync(
            It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<AiCallOptions>(), It.IsAny<CancellationToken>()));
        var plain = model.Setup(m => m.CompleteJsonAsync(
            It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<CancellationToken>()));
        if (throws is not null)
        {
            withEffort.ThrowsAsync(throws);
            plain.ThrowsAsync(throws);
        }
        else
        {
            AiProviderResult Answer(string p)
            {
                prompts.Add(p);
                return new AiProviderResult(replyFor?.Invoke(p) ?? reply, new AiTokenUsage(400, 60));
            }
            withEffort.ReturnsAsync((string p, int? _, AiCallOptions _, CancellationToken _) => Answer(p));
            plain.ReturnsAsync((string p, int? _, CancellationToken _) => Answer(p));
        }

        var rows = new List<AiGenerationUsage>();
        var usages = new Mock<IAiGenerationUsageRepository>();
        usages.Setup(u => u.AddAsync(It.IsAny<AiGenerationUsage>(), It.IsAny<CancellationToken>()))
              .Callback((AiGenerationUsage row, CancellationToken _) => rows.Add(row))
              .Returns(Task.CompletedTask);

        var quota = new Mock<IAiQuotaService>();
        quota.Setup(q => q.GetStatusAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
             .ReturnsAsync(new AiQuotaStatus(remaining is null ? null : 2, 0, remaining, DateTime.UtcNow));
        quota.Setup(q => q.IsOverBudgetAsync(It.IsAny<CancellationToken>())).ReturnsAsync(overBudget);

        Guid? user = signedIn ? userId ?? Guid.NewGuid() : null;

        var source = new SourceOptions { Enabled = true };
        source.Broad.Enabled = broadEnabled;
        source.Broad.PlanReasoningEffort = effort;
        // Pinned, so these tests are about the draw and not about today's defaults.
        source.Broad.SubtopicsToAsk = 30;
        source.Broad.SubtopicsPerQuiz = 10;
        source.Broad.PlanMaxOutputTokens = 900;

        var planner = new TopicPlanner(
            model.Object, usages.Object, quota.Object,
            cache ?? new MemoryCache(new MemoryCacheOptions()),
            Options.Create(new AiOptions
            {
                Enabled = aiEnabled, InputCostPerMillionUsd = 0.15m, OutputCostPerMillionUsd = 0.60m,
            }),
            Options.Create(source),
            NullLogger<TopicPlanner>.Instance,
            new Random(7));

        return new Harness(planner, model, rows, prompts, user);
    }

    [Fact]
    public async Task A_broad_reply_becomes_a_plan_with_its_subtopics()
    {
        var h = Build();

        var plan = await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);

        Assert.Equal(TopicKind.Broad, plan!.Kind);
        // A pool smaller than one quiz draws is drawn whole — in the draw's order, not the model's.
        Assert.Equal(["Amazon River", "French Revolution", "Solar System"], plan.Subtopics.Order());
    }

    [Fact]
    public async Task The_prompt_names_the_topic_the_language_and_says_json()
    {
        var h = Build();

        await h.Planner.PlanAsync("History's most significant events", "Albanian", h.User, default);

        var prompt = Assert.Single(h.Prompts);
        Assert.Contains("History's most significant events", prompt);
        Assert.Contains("Albanian Wikipedia", prompt);
        // JSON mode refuses a prompt without the word (OpenAiCompatibleQuizAiProvider asserts it).
        Assert.Contains("json", prompt);
        Assert.StartsWith(TopicPlanner.Marker, prompt);
    }

    [Fact]
    public async Task The_call_carries_its_own_reasoning_effort_and_a_small_ceiling()
    {
        var h = Build();

        await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);

        h.Model.Verify(m => m.CompleteJsonAsync(
            It.IsAny<string>(), 900, It.Is<AiCallOptions>(c => c.ReasoningEffort == "none" && c.Image == null),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task With_no_effort_configured_the_vendors_own_is_kept()
    {
        var h = Build(effort: " ");

        await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);

        h.Model.Verify(m => m.CompleteJsonAsync(It.IsAny<string>(), 900, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Every_call_leaves_a_ledger_row_that_takes_no_quiz_slot()
    {
        var h = Build();

        await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);

        var row = Assert.Single(h.Rows);
        // The slot count reads Topic and Source rows only, so this mode is what keeps it free.
        Assert.Equal(AiGenerationMode.TopicPlan, row.Mode);
        Assert.Equal(AiGenerationStatus.Succeeded, row.Status);
        Assert.Equal(400, row.InputTokens);
        Assert.Equal(60, row.OutputTokens);
        Assert.Equal(400 / 1_000_000m * 0.15m + 60 / 1_000_000m * 0.60m, row.EstimatedCostUsd);
    }

    [Fact]
    public async Task The_same_topic_is_planned_once()
    {
        var h = Build(reply: Pool(30));

        await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);
        var again = await h.Planner.PlanAsync("  general knowledge ", "English", h.User, default);

        Assert.Equal(TopicKind.Broad, again!.Kind);
        Assert.Single(h.Prompts);
        Assert.Single(h.Rows);
    }

    [Fact]
    public async Task The_same_words_in_another_language_are_planned_again()
    {
        var h = Build();

        await h.Planner.PlanAsync("Sport", "English", h.User, default);
        await h.Planner.PlanAsync("Sport", "Albanian", h.User, default);

        Assert.Equal(2, h.Prompts.Count);
    }

    [Fact]
    public async Task An_unusable_reply_is_no_plan_is_not_cached_and_is_still_paid_for()
    {
        var h = Build(reply: "Sure! Here are some ideas…");

        Assert.Null(await h.Planner.PlanAsync("General Knowledge", "English", h.User, default));
        Assert.Null(await h.Planner.PlanAsync("General Knowledge", "English", h.User, default));

        // Two tries per plan, each with its own row; then the topic is one subject.
        Assert.Equal(4, h.Prompts.Count);
        Assert.Equal(4, h.Rows.Count);
        Assert.All(h.Rows, r =>
        {
            Assert.Equal(AiGenerationStatus.Released, r.Status);
            Assert.Equal(AiErrorCodes.ModelOutputInvalid, r.ErrorCode);
        });
    }

    [Fact]
    public async Task An_unusable_reply_is_asked_for_once_more()
    {
        // A runaway list, cut off at the ceiling: the JSON never closes.
        var calls = 0;
        var h = Build(replyFor: _ => ++calls == 1 ? """{"kind":"broad","subtopics":["Eiffel Tower","Moirang",""" : Broad);

        var plan = await h.Planner.PlanAsync("Famous landmarks", "English", h.User, default);

        Assert.Equal(TopicKind.Broad, plan!.Kind);
        Assert.Equal(2, h.Prompts.Count);
        Assert.Equal(new[] { AiGenerationStatus.Released, AiGenerationStatus.Succeeded }, h.Rows.Select(r => r.Status));
    }

    [Fact]
    public async Task The_kind_is_also_read_from_type()
    {
        // What DeepSeek V4.1 Flash wrote for the kind in 15 of 119 replies (2027-01-02).
        var h = Build(reply: Broad.Replace("\"kind\"", "\"type\""));

        Assert.Equal(TopicKind.Broad, (await h.Planner.PlanAsync("Movies", "English", h.User, default))!.Kind);
        Assert.Single(h.Prompts);
    }

    [Fact]
    public async Task A_provider_failure_is_no_plan_never_an_error()
    {
        var h = Build(throws: new AiProviderException(AiErrorCodes.ProviderTimeout, "slow"));

        Assert.Null(await h.Planner.PlanAsync("General Knowledge", "English", h.User, default));
        Assert.Empty(h.Rows);
    }

    [Theory]
    [InlineData(false, 2, false, true, true)]   // no user given: no owner for the row
    [InlineData(true, 0, false, true, true)]    // no generation left today: a plan would be unusable
    [InlineData(true, 2, true, true, true)]     // the spending cap is reached
    [InlineData(true, 2, false, false, true)]   // AI is switched off
    [InlineData(true, 2, false, true, false)]   // broad topics are switched off
    public async Task Nothing_is_spent_when_a_plan_could_not_be_used(
        bool signedIn, int remaining, bool overBudget, bool aiEnabled, bool broadEnabled)
    {
        var h = Build(signedIn: signedIn, remaining: remaining, overBudget: overBudget,
            aiEnabled: aiEnabled, broadEnabled: broadEnabled);

        Assert.Null(await h.Planner.PlanAsync("General Knowledge", "English", h.User, default));

        Assert.Empty(h.Prompts);
        Assert.Empty(h.Rows);
    }

    [Fact]
    public async Task Staff_with_no_daily_limit_are_planned_for()
    {
        var h = Build(remaining: null);

        Assert.NotNull(await h.Planner.PlanAsync("General Knowledge", "English", h.User, default));
    }

    // ── A pool, and a different draw each time ───────────────────────────────────────────────

    [Fact]
    public void The_pool_is_asked_for_as_wide_subjects_not_single_famous_examples()
    {
        // 2026-11-15: pools of "Mount Everest" and "Photosynthesis" gave every quiz that drew
        // them the same handful of facts.
        var prompt = TopicPlanner.BuildPrompt("General knowledge", "English", 60);

        Assert.Contains("exactly 60 subtopics", prompt);
        Assert.Contains("as WIDE as the topic allows", prompt);
        Assert.Contains("\"Mountain\" rather than \"Mount Everest\"", prompt);
        Assert.Contains("only when the topic itself asks for those", prompt);
    }

    [Fact]
    public void A_set_of_things_is_asked_for_by_its_members_and_with_wikipedias_qualifiers()
    {
        // 2026-12-10: "Pixar films" was read from the composer's, the directors' and Disney's
        // articles, and from "Ratatouille" — the dish — and "Soul", the idea in religion.
        var prompt = TopicPlanner.BuildPrompt("Pixar films", "English", 30);

        Assert.Contains("every subtopic is one MEMBER of that set", prompt);
        Assert.Contains("\"Ratatouille (film)\", not \"Ratatouille\"", prompt);
        Assert.Contains("\"anchor\": string | null", prompt);
        Assert.Contains("\"Pixar\" for \"Pixar films\"", prompt);
    }

    [Fact]
    public async Task The_anchor_comes_with_every_draw_from_the_pool()
    {
        var h = Build(reply: """{"kind":"broad","subtopics":["Toy Story","Up (2009 film)","Coco (2017 film)"],"anchor":"Pixar"}""");

        var first = await h.Planner.PlanAsync("Pixar films", "English", h.User, default);
        var second = await h.Planner.PlanAsync("Pixar films", "English", h.User, default);

        Assert.Equal("Pixar", first!.Anchor);
        Assert.Equal("Pixar", second!.Anchor);
    }

    [Theory]
    [InlineData("""{"kind":"broad","subtopics":["A","B"],"anchor":"Pixar"}""", "Pixar")]
    [InlineData("""{"kind":"broad","subtopics":["A","B"],"anchor":"  Beatles "}""", "Beatles")]
    [InlineData("""{"kind":"broad","subtopics":["A","B"],"anchor":null}""", null)]
    [InlineData("""{"kind":"broad","subtopics":["A","B"],"anchor":""}""", null)]
    [InlineData("""{"kind":"broad","subtopics":["A","B"],"anchor":7}""", null)]
    [InlineData("""{"kind":"broad","subtopics":["A","B"]}""", null)]
    public void The_anchor_is_read_when_there_is_one(string reply, string? anchor) =>
        Assert.Equal(anchor, TopicPlanner.Parse(reply, 10)!.Anchor);

    [Fact]
    public async Task The_model_is_asked_for_a_pool_and_a_quiz_draws_part_of_it()
    {
        var h = Build(reply: Pool(30));

        var plan = await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);

        Assert.Contains("list exactly 30 subtopics", Assert.Single(h.Prompts));
        Assert.Equal(10, plan!.Subtopics.Count);
        Assert.Equal(10, plan.Subtopics.Distinct().Count());
        // A draw, not the head of the list: the model names its favourites first, every time.
        Assert.NotEqual(Enumerable.Range(1, 10).Select(i => $"A{i}"), plan.Subtopics);
    }

    [Fact]
    public async Task The_next_quiz_on_the_topic_draws_what_the_last_ones_did_not()
    {
        // The bug: two General Knowledge quizzes written from the same eight articles.
        var h = Build(reply: Pool(30));

        var first = await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);
        var second = await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);
        var third = await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);

        var all = first!.Subtopics.Concat(second!.Subtopics).Concat(third!.Subtopics).ToList();
        Assert.Equal(30, all.Distinct().Count());
        Assert.Single(h.Prompts);   // three quizzes, one model call
    }

    [Fact]
    public async Task When_the_pool_runs_low_a_new_one_is_asked_for_without_what_was_used()
    {
        var h = Build(replyFor: p => p.Contains("do NOT use any of these") ? Pool(30, "B") : Pool(30));

        for (var i = 0; i < 3; i++) await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);
        var fourth = await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);

        Assert.Equal(2, h.Prompts.Count);
        Assert.Contains("\"A1\"", h.Prompts[1]);
        Assert.Contains("\"A30\"", h.Prompts[1]);
        Assert.All(fourth!.Subtopics, s => Assert.StartsWith("B", s));
        Assert.Equal(2, h.Rows.Count);   // each call is on the ledger
    }

    [Fact]
    public async Task If_a_new_pool_cannot_be_had_the_old_one_starts_over()
    {
        // The same thirty again (a model that ignores the instruction), or no reply at all: the
        // author still gets a broad quiz, from subjects they have had before.
        var h = Build(reply: Pool(30));

        for (var i = 0; i < 3; i++) await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);
        var fourth = await h.Planner.PlanAsync("General Knowledge", "English", h.User, default);

        Assert.Equal(TopicKind.Broad, fourth!.Kind);
        Assert.Equal(10, fourth.Subtopics.Count);
        Assert.All(fourth.Subtopics, s => Assert.StartsWith("A", s));
    }

    [Fact]
    public async Task One_authors_draws_do_not_use_up_anothers()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var ana = Build(reply: Pool(30), cache: cache, userId: Guid.NewGuid());
        var ben = Build(reply: Pool(30), cache: cache, userId: Guid.NewGuid());

        for (var i = 0; i < 3; i++) await ana.Planner.PlanAsync("General Knowledge", "English", ana.User, default);
        var bens = await ben.Planner.PlanAsync("General Knowledge", "English", ben.User, default);

        // Ana has been through the whole pool; Ben shares it (no second call) and has all of it left.
        Assert.Equal(10, bens!.Subtopics.Count);
        Assert.Empty(ben.Prompts);
    }

    [Fact]
    public async Task A_single_subject_is_never_drawn_from()
    {
        var h = Build(reply: """{"kind":"single","subtopics":[]}""");

        var first = await h.Planner.PlanAsync("Photosynthesis", "English", h.User, default);
        var second = await h.Planner.PlanAsync("Photosynthesis", "English", h.User, default);

        Assert.Equal(TopicKind.Single, first!.Kind);
        Assert.Equal(TopicKind.Single, second!.Kind);
        Assert.Single(h.Prompts);
    }

    // ── Reading the reply ────────────────────────────────────────────────────────────────────

    [Theory]
    [InlineData("""{"kind":"single","subtopics":[]}""")]
    [InlineData("""{"kind":"Single"}""")]
    // "single" wins over whatever came with it.
    [InlineData("""{"kind":"single","subtopics":["Photosynthesis"]}""")]
    public void Single_is_single(string reply) =>
        Assert.Equal(TopicKind.Single, TopicPlanner.Parse(reply, 10)!.Kind);

    [Fact]
    public void A_fenced_or_chatty_reply_still_holds_its_object()
    {
        var plan = TopicPlanner.Parse("Here you go:\n```json\n" + Broad + "\n```", 10);

        Assert.Equal(3, plan!.Subtopics.Count);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not json at all")]
    [InlineData("""{"kind":"wide","subtopics":["A","B"]}""")]
    [InlineData("""{"subtopics":["A","B"]}""")]
    [InlineData("""{"kind":"broad"}""")]
    [InlineData("""{"kind":"broad","subtopics":"Solar System"}""")]
    // One article is what "single" already does, so a one-name "broad" is not a plan.
    [InlineData("""{"kind":"broad","subtopics":["Solar System"]}""")]
    [InlineData("""{"kind":"broad","subtopics":[1,2,3]}""")]
    [InlineData("""["Solar System","French Revolution"]""")]
    public void Anything_else_is_no_plan(string? reply) => Assert.Null(TopicPlanner.Parse(reply, 10));

    [Fact]
    public void Unclear_carries_its_question_and_finished_topics()
    {
        var plan = TopicPlanner.Parse("""
            {"kind":"unclear","subtopics":[],"question":" The causes of what? ",
             "suggestions":[" The causes of the First World War ","the causes of the first world war","",7,"B","C","D","E"]}
            """, 10);

        Assert.Equal(TopicKind.Unclear, plan!.Kind);
        Assert.Equal("The causes of what?", plan.Question);
        Assert.Equal(["The causes of the First World War", "B", "C", "D"], plan.Suggestions);
    }

    [Fact]
    public void Unclear_with_nothing_else_still_asks()
    {
        var plan = TopicPlanner.Parse("""{"kind":"unclear"}""", 10);

        Assert.Equal(TopicKind.Unclear, plan!.Kind);
        Assert.Null(plan.Question);
        Assert.Empty(plan.Suggestions);
    }

    [Fact]
    public void Subtopics_are_trimmed_deduplicated_capped_and_must_look_like_titles()
    {
        var sentence = new string('x', TopicPlanner.MaxSubtopicLength + 1);
        var reply = $$"""
            {"kind":"broad","subtopics":[" Solar System ","solar system","",42,"{{sentence}}","Amazon River","Mount Everest","Olympic Games"]}
            """;

        var plan = TopicPlanner.Parse(reply, max: 3);

        Assert.Equal(["Solar System", "Amazon River", "Mount Everest"], plan!.Subtopics);
    }
}
