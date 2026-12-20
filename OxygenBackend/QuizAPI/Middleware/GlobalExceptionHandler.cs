using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using QuizAPI.Exceptions;

namespace QuizAPI.Middleware
{
    public class GlobalExceptionHandler : IExceptionHandler
    {
        private readonly ILogger<GlobalExceptionHandler> _logger;

        public GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger) => _logger = logger;

        public async ValueTask<bool> TryHandleAsync(
            HttpContext ctx, Exception ex, CancellationToken ct)
        {
            var (status, title) = ex switch
            {
                NotFoundException => (StatusCodes.Status404NotFound, ex.Message),
                AppValidationException => (StatusCodes.Status400BadRequest, ex.Message),
                ConflictException => (StatusCodes.Status409Conflict, ex.Message),
                ForbiddenException => (StatusCodes.Status403Forbidden, ex.Message),
                QuotaExceededException => (StatusCodes.Status429TooManyRequests, ex.Message),
                UnauthorizedException => (StatusCodes.Status401Unauthorized, ex.Message),
                ServiceUnavailableException => (StatusCodes.Status503ServiceUnavailable, ex.Message),
                // ffmpeg/ffprobe missing or stuck: the server's problem, said plainly. Its own
                // message carries process paths, so it goes to the log only.
                QuizAPI.Services.Media.VideoToolException => (StatusCodes.Status503ServiceUnavailable,
                    ex.Message.Contains("isn't installed", StringComparison.Ordinal)
                        ? "Videos can't be processed on this server right now: ffmpeg isn't installed."
                        : "This video couldn't be processed. Try another."),
                _ => (StatusCodes.Status500InternalServerError, "An unexpected error occurred.")
            };

            // Log the real exception; only leak generic text to the client on 500.
            if (status == StatusCodes.Status500InternalServerError || ex is QuizAPI.Services.Media.VideoToolException)
                _logger.LogError(ex, "Unhandled exception");

            ctx.Response.StatusCode = status;
            var problem = new ProblemDetails { Status = status, Title = title };
            // A 503 from here is a sentence we wrote ("Wikimedia Commons is busy…"), not the server
            // falling over. The client hides every other 5xx behind a generic line, so this one says
            // it's meant to be read — the existing explicit override (docs/development/error-handling.md).
            if (ex is ServiceUnavailableException or QuizAPI.Services.Media.VideoToolException) problem.Extensions["isCustomMessage"] = true;
            await ctx.Response.WriteAsJsonAsync(problem, ct);

            return true; // handled
        }
    }
}