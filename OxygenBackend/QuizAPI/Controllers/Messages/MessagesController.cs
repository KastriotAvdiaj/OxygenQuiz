using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using QuizAPI.DTOs.Messages;
using QuizAPI.Middleware;
using QuizAPI.Services.CurrentUserService;
using QuizAPI.Services.Messages;

namespace QuizAPI.Controllers.Messages
{
    /// <summary>
    /// The caller's messages with friends (docs/auth/messages.md). Every route acts as the signed-in
    /// account; the id in a path is always the OTHER person.
    /// </summary>
    [ApiController]
    [Authorize]
    [Route("api/messages")]
    public class MessagesController(IMessageService service, IMessageReportService reports, ICurrentUserService current) : ControllerBase
    {
        private Guid UserId => current.UserId ?? throw new InvalidOperationException("User ID not found or invalid");

        /// <summary>Whether the caller may use messages, and who has written something unread.</summary>
        [HttpGet]
        public async Task<ActionResult<MessagesOverviewDTO>> Overview(CancellationToken ct) =>
            Ok(await service.GetOverviewAsync(UserId, ct));

        /// <summary>The newest messages with someone, or those older than <paramref name="before"/>.</summary>
        [HttpGet("{userId:guid}")]
        public async Task<ActionResult<ConversationDTO>> Get(Guid userId, [FromQuery] string? before, CancellationToken ct) =>
            Ok(await service.GetAsync(UserId, userId, before, ct));

        [HttpPost("{userId:guid}")]
        [EnableRateLimiting(RateLimitingExtensions.MessagePolicy)]
        public async Task<ActionResult<MessageDTO>> Send(Guid userId, [FromBody] SendMessageDTO dto, CancellationToken ct) =>
            Ok(await service.SendAsync(UserId, userId, dto.Text, ct));

        /// <summary>The caller is writing to them. Sent every couple of seconds while they type.</summary>
        [HttpPost("{userId:guid}/typing")]
        public async Task<IActionResult> Typing(Guid userId, CancellationToken ct)
        {
            await service.TypingAsync(UserId, userId, ct);
            return NoContent();
        }

        /// <summary>Everything up to this message has been seen.</summary>
        [HttpPut("{userId:guid}/read")]
        public async Task<IActionResult> MarkRead(Guid userId, [FromBody] MarkReadDTO dto, CancellationToken ct)
        {
            await service.MarkReadAsync(UserId, userId, dto.UpTo, ct);
            return NoContent();
        }

        /// <summary>The caller's birth year, asked before their first message. Can't be changed.</summary>
        [HttpPut("birth-year")]
        public async Task<IActionResult> SetBirthYear([FromBody] BirthYearDTO dto, CancellationToken ct)
        {
            await service.SetBirthYearAsync(UserId, dto.BirthYear, ct);
            return NoContent();
        }

        /// <summary>Show a message, and the few before it, to the moderators.</summary>
        [HttpPost("reports")]
        public async Task<IActionResult> Report([FromBody] ReportMessageDTO dto, CancellationToken ct)
        {
            await reports.ReportAsync(UserId, dto, ct);
            return StatusCode(StatusCodes.Status201Created);
        }
    }
}
