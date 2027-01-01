using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using QuizAPI.DTOs.Messages;
using QuizAPI.DTOs.Moderation;
using QuizAPI.Middleware;
using QuizAPI.Models.Moderation;
using QuizAPI.Exceptions;
using QuizAPI.Services.CurrentUserService;
using QuizAPI.Services.Messages;
using QuizAPI.Services.Moderation;
using QuizAPI.Services.Permissions;

namespace QuizAPI.Controllers.Moderation
{
    /// <summary>The permissions moderation adds (seeded to Admin and SuperAdmin).</summary>
    public static class ModerationPermissions
    {
        public const string Manage = "moderation:manage";
        public const string Pick = "quiz:pick";
        /// <summary>Not checked here — at quiz creation and edit (<see cref="QuizAPI.Common.QuizHouse"/>).</summary>
        public const string AutoPick = QuizAPI.Common.QuizHouse.AutoPickPermission;
    }

    /// <summary>
    /// Reports from viewers, and authors' answers to them (docs/media/moderation.md). Signed-in only:
    /// a guest report has no one to hold to it.
    /// </summary>
    [ApiController]
    [Route("api/reports")]
    [Authorize]
    public sealed class ContentReportsController(
        IContentReportService reports, IReportFixService fixes, IPermissionService permissions, ICurrentUserService current) : ControllerBase
    {
        private Guid UserId => current.UserId ?? throw new UnauthorizedException("Sign in to report.");

        /// <summary>Report a question or a quiz. One open report per person per item.</summary>
        [HttpPost]
        public async Task<ActionResult<ReportReceiptDTO>> Submit([FromBody] SubmitReportCM cm, CancellationToken ct) =>
            StatusCode(StatusCodes.Status201Created, await reports.SubmitAsync(UserId, cm, ct));

        /// <summary>Open wrong-answer reports on the caller's own questions and quizzes.</summary>
        [HttpGet("received")]
        public async Task<ActionResult<List<ReportTargetDTO>>> Received(CancellationToken ct) =>
            Ok(await reports.ListReceivedAsync(UserId, ct));

        /// <summary>Answer them: Fixed, or Not a mistake with a reason. Reporters are told.</summary>
        [HttpPost("respond")]
        public async Task<ActionResult> Respond([FromBody] RespondToReportsCM cm, CancellationToken ct) =>
            Ok(new { resolved = await reports.RespondAsync(UserId, cm, ct) });

        private Task<bool> IsModeratorAsync() => permissions.HasPermissionAsync(UserId, ModerationPermissions.Manage);

        /// <summary>
        /// What needs fixing — upheld reports nobody has marked fixed — in a quiz (<c>?quizId=</c>, its
        /// owner or a moderator) and/or among questions (<c>?questionIds=1,2</c>, their author or a
        /// moderator). Permission here; the service decides which rows (CLAUDE.md).
        /// </summary>
        [HttpGet("needs-fixing")]
        public async Task<ActionResult<List<NeedsFixingDTO>>> NeedsFixing(
            [FromQuery] int? quizId, [FromQuery] string? questionIds, CancellationToken ct)
        {
            var ids = (questionIds ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(x => int.TryParse(x, out var n) ? n : 0).Where(n => n > 0).Distinct().Take(200).ToList();
            return Ok(await fixes.ListAsync(UserId, await IsModeratorAsync(), quizId, ids, ct));
        }

        /// <summary>Mark a question or quiz fixed after editing it; a quiz held for it may come back.</summary>
        [HttpPost("fixed")]
        public async Task<ActionResult<MarkFixedResultDTO>> MarkFixed([FromBody] MarkFixedCM cm, CancellationToken ct) =>
            Ok(await fixes.MarkFixedAsync(UserId, await IsModeratorAsync(), cm, ct));

        /// <summary>Undo a mistaken <i>Mark as fixed</i> — minutes, not days (ReportFixService.UndoWindow).</summary>
        [HttpPost("fixed/undo")]
        public async Task<ActionResult> UndoFixed([FromBody] UndoFixedCM cm, CancellationToken ct) =>
            Ok(new { restored = await fixes.UndoFixedAsync(UserId, await IsModeratorAsync(), cm, ct) });
    }

    /// <summary>
    /// The admin report page's data and every action on it. Permission checks here; the service
    /// decides on which rows (CLAUDE.md, "Permission checks in the controller").
    /// </summary>
    [ApiController]
    [Route("api/moderation")]
    [Authorize]
    public sealed class ModerationController(
        IModerationService moderation, ICopyrightNoticeService copyright, IMessageReportService messages, IPermissionService permissions, ICurrentUserService current) : ControllerBase
    {
        private async Task<Guid> RequireAsync(string permission)
        {
            var userId = current.UserId ?? throw new UnauthorizedException("Sign in.");
            if (!await permissions.HasPermissionAsync(userId, permission))
                throw new ForbiddenException("You don't have permission to moderate.");
            return userId;
        }

        /// <summary>One lane: Urgent, NeedsAttention, WithAuthor or Resolved.</summary>
        [HttpGet("reports")]
        public async Task<ActionResult<List<ReportTargetDTO>>> Lane([FromQuery] string lane = "Urgent", CancellationToken ct = default)
        {
            await RequireAsync(ModerationPermissions.Manage);
            if (!Enum.TryParse<ReportLane>(lane, true, out var parsed))
                throw new AppValidationException("Unknown lane.");
            return Ok(await moderation.ListLaneAsync(parsed, ct));
        }

        /// <summary>How many targets wait in each open lane — the tab badges.</summary>
        [HttpGet("reports/counts")]
        public async Task<ActionResult<Dictionary<string, int>>> Counts(CancellationToken ct)
        {
            var me = await RequireAsync(ModerationPermissions.Manage);
            var counts = await moderation.LaneCountsAsync(ct);
            // The copyright notices' tab sits beside the lanes on the same page.
            counts["Copyright"] = await copyright.CountOpenAsync(ct);
            counts["Messages"] = await messages.CountOpenAsync(me, ct);
            return Ok(counts);
        }

        /// <summary>Copyright notices: <c>open</c> (oldest first, with the linked quiz's media) or <c>resolved</c>.</summary>
        [HttpGet("copyright-notices")]
        public async Task<ActionResult<List<CopyrightNoticeDTO>>> CopyrightNotices([FromQuery] string status = "open", CancellationToken ct = default)
        {
            await RequireAsync(ModerationPermissions.Manage);
            if (!Enum.TryParse<CopyrightNoticeStatus>(status, true, out var parsed) || !Enum.IsDefined(parsed))
                throw new AppValidationException("Unknown status.");
            return Ok(await copyright.ListAsync(parsed, ct));
        }

        /// <summary>Remove the media a notice is about, or reject it with a reason. The claimant is emailed.</summary>
        [HttpPost("copyright-notices/{id:guid}/resolve")]
        public async Task<IActionResult> ResolveCopyrightNotice(Guid id, [FromBody] ResolveCopyrightNoticeCM cm, CancellationToken ct)
        {
            await copyright.ResolveAsync(await RequireAsync(ModerationPermissions.Manage), id, cm, ct);
            return NoContent();
        }

        /// <summary>Reported private messages: <c>open</c> (oldest first, with the copied lines) or <c>resolved</c>.</summary>
        [HttpGet("message-reports")]
        public async Task<ActionResult<List<MessageReportDTO>>> MessageReports([FromQuery] string status = "open", CancellationToken ct = default)
        {
            var me = await RequireAsync(ModerationPermissions.Manage);
            if (!Enum.TryParse<ReportStatus>(status, true, out var parsed) || !Enum.IsDefined(parsed))
                throw new AppValidationException("Unknown status.");
            return Ok(await messages.ListAsync(me, parsed, ct));
        }

        /// <summary>Uphold (the sender is warned) or reject. Both tell the reporter and delete the copy.</summary>
        [HttpPost("message-reports/{id:guid}/resolve")]
        public async Task<IActionResult> ResolveMessageReport(Guid id, [FromBody] ResolveMessageReportDTO dto, CancellationToken ct)
        {
            await messages.ResolveAsync(await RequireAsync(ModerationPermissions.Manage), id, dto, ct);
            return NoContent();
        }

        [HttpPost("resolve")]
        public async Task<ActionResult> Resolve([FromBody] ResolveReportsCM cm, CancellationToken ct)
        {
            var me = await RequireAsync(ModerationPermissions.Manage);
            return Ok(new { resolved = await moderation.ResolveAsync(me, cm, ct) });
        }

        [HttpPost("questions/{id:int}/hide-media")]
        public async Task<IActionResult> HideMedia(int id, CancellationToken ct)
        {
            await moderation.SetMediaHiddenAsync(await RequireAsync(ModerationPermissions.Manage), id, true, ct);
            return NoContent();
        }

        [HttpPost("questions/{id:int}/show-media")]
        public async Task<IActionResult> ShowMedia(int id, CancellationToken ct)
        {
            await moderation.SetMediaHiddenAsync(await RequireAsync(ModerationPermissions.Manage), id, false, ct);
            return NoContent();
        }

        [HttpPost("quizzes/{id:int}/hold")]
        public async Task<IActionResult> Hold(int id, CancellationToken ct)
        {
            await moderation.SetQuizHeldAsync(await RequireAsync(ModerationPermissions.Manage), id, true, ct);
            return NoContent();
        }

        [HttpPost("quizzes/{id:int}/release")]
        public async Task<IActionResult> Release(int id, CancellationToken ct)
        {
            await moderation.SetQuizHeldAsync(await RequireAsync(ModerationPermissions.Manage), id, false, ct);
            return NoContent();
        }

        /// <summary>Remove a file everywhere and block re-upload. Not undoable.</summary>
        [HttpPost("media/{assetId:guid}/remove")]
        public async Task<IActionResult> RemoveMedia(Guid assetId, CancellationToken ct)
        {
            await moderation.RemoveMediaAsync(await RequireAsync(ModerationPermissions.Manage), assetId, ct);
            return NoContent();
        }

        [HttpPost("quizzes/{id:int}/pick")]
        public async Task<IActionResult> Pick(int id, CancellationToken ct)
        {
            await moderation.SetQuizPickedAsync(await RequireAsync(ModerationPermissions.Pick), id, true, ct);
            return NoContent();
        }

        [HttpPost("quizzes/{id:int}/unpick")]
        public async Task<IActionResult> Unpick(int id, CancellationToken ct)
        {
            await moderation.SetQuizPickedAsync(await RequireAsync(ModerationPermissions.Pick), id, false, ct);
            return NoContent();
        }
    }

    /// <summary>
    /// The public half of the takedown channel (docs/media/copyright.md): a rights holder sends a
    /// notice without an account. Limited per IP — it is an anonymous write.
    /// </summary>
    [ApiController]
    [Route("api/copyright-notices")]
    [AllowAnonymous]
    public sealed class CopyrightNoticesController(ICopyrightNoticeService copyright) : ControllerBase
    {
        [HttpPost]
        [EnableRateLimiting(RateLimitingExtensions.CopyrightNoticePolicy)]
        public async Task<ActionResult<CopyrightNoticeReceiptDTO>> Submit([FromBody] SubmitCopyrightNoticeCM cm, CancellationToken ct) =>
            StatusCode(StatusCodes.Status201Created, await copyright.SubmitAsync(cm, ct));
    }
}
