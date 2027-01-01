using Microsoft.AspNetCore.SignalR;
using Moq;
using QuizAPI.Services.QuizSessionServices;
using Xunit;

namespace QuizAPI.Tests.Multiplayer;

/// <summary>"Ben is typing…" in the lobby chat (docs/quiz/multiplayer.md §4.5).</summary>
public class QuizHubTypingTests
{
    private const string Room = "TYPE01";
    private readonly HubHarness _h = new();

    [Fact]
    public async Task Typing_is_told_to_the_others_and_not_to_the_one_typing()
    {
        await _h.As("ana", "ana-1").CreateSession(Room, "Ana's lobby", 4);
        await _h.As("ben", "ben-1").JoinSession(Room);

        await _h.As("ben", "ben-1").Typing(Room);

        _h.Others.Verify(c => c.PlayerTyping("ben"), Times.Once);
        _h.Group.Verify(c => c.PlayerTyping(It.IsAny<string>()), Times.Never);
    }

    [Fact]
    public async Task Someone_outside_the_lobby_cant_type_in_it()
    {
        await _h.As("ana", "ana-1").CreateSession(Room, "Ana's lobby", 4);
        await _h.As("cat", "cat-1").CreateSession("OTHER1", "Cat's lobby", 4);

        await Assert.ThrowsAsync<HubException>(() => _h.As("cat", "cat-1").Typing(Room));

        _h.Others.Verify(c => c.PlayerTyping(It.IsAny<string>()), Times.Never);
    }

    [Fact]
    public async Task Nobody_types_during_a_match()
    {
        await _h.As("ana", "ana-1").CreateSession(Room, "Ana's lobby", 4);
        (await _h.Sessions.GetSessionAsync(Room))!.QuizState = QuizState.QuestionActive;

        await Assert.ThrowsAsync<HubException>(() => _h.As("ana", "ana-1").Typing(Room));
    }
}
