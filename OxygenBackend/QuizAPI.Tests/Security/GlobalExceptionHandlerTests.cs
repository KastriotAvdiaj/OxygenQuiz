using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;
using QuizAPI.Exceptions;
using QuizAPI.Middleware;
using Xunit;

namespace QuizAPI.Tests.Security;

/// <summary>
/// What the client is allowed to show. It hides every 5xx behind a generic line unless the body
/// says <c>isCustomMessage</c> (docs/development/error-handling.md); a 503 we raise on purpose is a
/// sentence for the user and must say so, while a crash must not.
/// </summary>
public class GlobalExceptionHandlerTests
{
    private static async Task<(int Status, JsonElement Body)> Handle(Exception ex)
    {
        var ctx = new DefaultHttpContext();
        ctx.Response.Body = new MemoryStream();
        await new GlobalExceptionHandler(NullLogger<GlobalExceptionHandler>.Instance).TryHandleAsync(ctx, ex, default);
        ctx.Response.Body.Position = 0;
        return (ctx.Response.StatusCode, JsonDocument.Parse(ctx.Response.Body).RootElement.Clone());
    }

    [Fact]
    public async Task An_outside_service_being_unavailable_is_a_503_the_user_is_shown()
    {
        var (status, body) = await Handle(new ServiceUnavailableException("Wikimedia Commons is busy right now."));

        Assert.Equal(503, status);
        Assert.Equal("Wikimedia Commons is busy right now.", body.GetProperty("title").GetString());
        Assert.True(body.GetProperty("isCustomMessage").GetBoolean());
    }

    /// <summary>
    /// ffmpeg missing on the machine (found 2026-12-20 on a dev laptop): a server problem the
    /// author can't fix, said plainly as a 503 — never the generic 500, never the server's paths.
    /// </summary>
    [Fact]
    public async Task Missing_ffmpeg_is_a_503_that_says_so_without_the_servers_paths()
    {
        var (status, body) = await Handle(new QuizAPI.Services.Media.VideoToolException(
            "ffprobe isn't installed (An error occurred trying to start process 'ffprobe' with working directory 'C:\\Users\\hp\\source'. The system cannot find the file specified.)."));

        Assert.Equal(503, status);
        var title = body.GetProperty("title").GetString()!;
        Assert.Equal("Videos can't be processed on this server right now: ffmpeg isn't installed.", title);
        Assert.DoesNotContain("Users", title);
        Assert.True(body.GetProperty("isCustomMessage").GetBoolean());

        var (_, other) = await Handle(new QuizAPI.Services.Media.VideoToolException("ffprobe took longer than 120 s."));
        Assert.Equal("This video couldn't be processed. Try another.", other.GetProperty("title").GetString());
    }

    [Fact]
    public async Task A_crash_is_a_generic_500_with_nothing_to_show()
    {
        var (status, body) = await Handle(new InvalidOperationException("Npgsql: relation \"x\" does not exist"));

        Assert.Equal(500, status);
        Assert.Equal("An unexpected error occurred.", body.GetProperty("title").GetString());
        Assert.False(body.TryGetProperty("isCustomMessage", out _));
    }
}
