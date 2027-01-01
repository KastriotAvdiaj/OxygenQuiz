using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using QuizAPI.Controllers.Quizzes.Services.QuizServices;
using QuizAPI.DTOs.Quiz;
using QuizAPI.Hubs;
using QuizAPI.Models;
using QuizAPI.Models.Quiz;
using QuizAPI.Services.QuizSessionServices;
using Xunit;

namespace QuizAPI.Tests.Multiplayer;

/// <summary>
/// A player suggesting a quiz (docs/quiz/multiplayer.md §4.6). Ana hosts, Ben suggests his own
/// Draft: Ana may pick it because he suggested it, and only then.
/// </summary>
public class QuizHubSuggestionTests
{
    private const string Room = "SUGG01";
    private const int BensDraft = 7;

    private readonly Mock<IQuizService> _quizzes = new();
    private readonly HubHarness _h;

    public QuizHubSuggestionTests()
    {
        _h = new HubHarness(s => s.AddSingleton(_quizzes.Object));
        // CanHostQuizAsync stays false: nobody here may host the Draft on their own account.
        var ben = _h.Account("ben");
        _quizzes.Setup(q => q.CanSuggestQuizAsync(BensDraft, ben)).ReturnsAsync(true);
        _quizzes.Setup(q => q.GetFormatAsync(BensDraft)).ReturnsAsync(QuizFormat.Classic);
        _quizzes.Setup(q => q.GetSummaryAsync(BensDraft)).ReturnsAsync(new QuizSummaryDTO { Title = "Ben's draft", QuestionCount = 5 });
    }

    private QuizHub Ana => _h.As("ana", "ana-1");
    private QuizHub Ben => _h.As("ben", "ben-1");

    private async Task OpenLobby()
    {
        await Ana.CreateSession(Room, "Ana's lobby", 4);
        await Ben.JoinSession(Room);
    }

    private Task AnaPicks() => Ana.SelectQuiz(Room, new SelectedQuizView { Id = BensDraft.ToString() });

    [Fact]
    public async Task A_suggestion_is_a_chat_line_with_the_quiz_and_the_host_can_pick_it()
    {
        await OpenLobby();

        await Ben.SuggestQuiz(Room, BensDraft);
        await AnaPicks();

        _h.Group.Verify(c => c.ChatMessageReceived(It.Is<LobbyChatMessage>(m =>
            m.Username == "ben" && m.SuggestedQuiz!.Id == "7" && m.SuggestedQuiz.Title == "Ben's draft")), Times.Once);
        _h.Group.Verify(c => c.QuizSelected(It.Is<SelectedQuizView>(q => q.Id == "7")), Times.Once);
    }

    [Fact]
    public async Task Without_the_suggestion_the_host_cant_pick_a_players_draft()
    {
        await OpenLobby();

        var ex = await Assert.ThrowsAsync<HubException>(AnaPicks);

        Assert.Equal("You can't host this quiz.", ex.Message);
    }

    [Fact]
    public async Task The_suggestion_leaves_with_the_player_who_made_it()
    {
        await OpenLobby();
        await Ben.SuggestQuiz(Room, BensDraft);
        await Ben.LeaveSession(Room);

        await Assert.ThrowsAsync<HubException>(AnaPicks);
    }

    [Fact]
    public async Task A_quiz_deleted_or_held_since_it_was_suggested_cant_be_picked()
    {
        await OpenLobby();
        await Ben.SuggestQuiz(Room, BensDraft);
        _quizzes.Setup(q => q.CanSuggestQuizAsync(BensDraft, It.IsAny<Guid>())).ReturnsAsync(false);

        await Assert.ThrowsAsync<HubException>(AnaPicks);
    }

    [Fact]
    public async Task The_suggestion_outlives_its_line_in_the_chat_buffer()
    {
        await OpenLobby();
        await Ben.SuggestQuiz(Room, BensDraft);
        for (var i = 0; i < 60; i++)
            await Ben.SendLobbyMessage(Room, $"line {i}");

        await AnaPicks();

        Assert.Equal("7", (await _h.Sessions.GetSessionAsync(Room))!.SelectedQuizId);
    }

    [Fact]
    public async Task A_player_cant_suggest_someone_elses_private_quiz_or_a_solo_only_one()
    {
        await OpenLobby();

        var notTheirs = await Assert.ThrowsAsync<HubException>(() => Ben.SuggestQuiz(Room, 99));
        _quizzes.Setup(q => q.IsSoloOnlyAsync(BensDraft)).ReturnsAsync(true);
        var soloOnly = await Assert.ThrowsAsync<HubException>(() => Ben.SuggestQuiz(Room, BensDraft));

        Assert.Equal("You can't suggest this quiz.", notTheirs.Message);
        Assert.Equal(WhatHappensNextRules.SoloOnlyMessage, soloOnly.Message);
        _h.Group.Verify(c => c.ChatMessageReceived(It.IsAny<LobbyChatMessage>()), Times.Never);
    }

    [Fact]
    public async Task Someone_who_isnt_in_the_lobby_cant_suggest_to_it()
    {
        await OpenLobby();
        await _h.As("cat", "cat-1").CreateSession("OTHER1", "Cat's lobby", 4);

        await Assert.ThrowsAsync<HubException>(() => _h.As("cat", "cat-1").SuggestQuiz(Room, BensDraft));
    }
}
