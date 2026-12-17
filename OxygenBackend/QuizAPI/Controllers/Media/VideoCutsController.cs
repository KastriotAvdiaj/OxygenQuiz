using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using QuizAPI.DTOs.Media;
using QuizAPI.Exceptions;
using QuizAPI.Middleware;
using QuizAPI.Services.CurrentUserService;
using QuizAPI.Services.Media;
using QuizAPI.Services.Media.Stock;
using QuizAPI.Services.Media.Stock.Video;
using QuizAPI.Services.Roles;

namespace QuizAPI.Controllers.Media
{
    /// <summary>
    /// The video behind a what-happens-next question (docs/media/video-cuts.md): upload a source
    /// video, ask for a cut of it, poll the cut. The question save then attaches the cut by id.
    ///
    /// <para>The upload itself bypasses this API where storage allows (a signed R2 URL), so a
    /// 200 MB file never passes Cloudflare's request limit or the VPS. Starting an upload counts
    /// against <c>media-upload</c> like any other.</para>
    /// </summary>
    [ApiController]
    [Route("api/media")]
    [Authorize(Roles = RoleRules.VideoQuestionRoles)]
    public sealed class VideoCutsController(IVideoCutService videos, IStockVideoService stock, ICurrentUserService current) : ControllerBase
    {
        private Guid UserId => current.UserId ?? throw new UnauthorizedException("Sign in to upload.");

        /// <summary>Where to PUT the source video. Refused over 200 MB, and at 3 waiting sources.</summary>
        [HttpPost("video-sources")]
        [EnableRateLimiting(RateLimitingExtensions.MediaUploadPolicy)]
        public async Task<ActionResult<VideoSourceUploadDTO>> StartSource(VideoSourceUploadCM request, CancellationToken ct) =>
            Ok(await videos.StartSourceUploadAsync(UserId, request, ct));

        /// <summary>
        /// The bytes, when storage can't take them directly (disk: development and the E2E stack).
        /// A raw body, so the browser's PUT is the same call whichever URL it was given. 404 where
        /// storage signs URLs.
        /// </summary>
        [HttpPut("video-sources/{uploadId:guid}/content")]
        [DisableRequestSizeLimit]
        public async Task<IActionResult> PutSource(Guid uploadId, CancellationToken ct)
        {
            await videos.ReceiveSourceThroughApiAsync(UserId, uploadId, Request.Body,
                Request.ContentType ?? "video/mp4", ct);
            return NoContent();
        }

        /// <summary>The upload is done: checked by ffprobe (a video, ≤ 3 minutes) and recorded.</summary>
        [HttpPost("video-sources/{uploadId:guid}/complete")]
        public async Task<ActionResult<VideoSourceDTO>> CompleteSource(Guid uploadId, CancellationToken ct) =>
            Ok(await videos.CompleteSourceUploadAsync(UserId, uploadId, ct));

        /// <summary>Asks for a cut. 202: it is cut in the background — poll it, or save the question
        /// now and it is attached when ready.</summary>
        [HttpPost("video-cuts")]
        public async Task<ActionResult<VideoCutDTO>> RequestCut(VideoCutCM request, CancellationToken ct) =>
            StatusCode(StatusCodes.Status202Accepted, await videos.RequestCutAsync(UserId, request, ct));

        /// <summary>The free video libraries, in the editor's order, and whether each is set up here.</summary>
        [HttpGet("video-stock/providers")]
        public ActionResult<IReadOnlyList<StockProviderDTO>> StockProviders() => Ok(stock.Providers());

        /// <summary>Search one free video library (docs/media/free-video-sources.md). Cached per
        /// (library, query, page); limited with image searches.</summary>
        [HttpGet("video-stock/search")]
        [EnableRateLimiting(RateLimitingExtensions.MediaSearchPolicy)]
        public async Task<ActionResult<StockVideoSearchResultDTO>> SearchStock(
            [FromQuery] string provider, [FromQuery] string? q, [FromQuery] int page = 1, CancellationToken ct = default) =>
            Ok(await stock.SearchAsync(provider, q, page, ct));

        /// <summary>Import one by provider and id as a source to cut — never by URL. Counts as an upload.</summary>
        [HttpPost("video-stock/import")]
        [EnableRateLimiting(RateLimitingExtensions.MediaUploadPolicy)]
        public async Task<ActionResult<StockVideoImportDTO>> ImportStock(StockVideoImportCM cm, CancellationToken ct) =>
            Ok(await stock.ImportAsync(UserId, cm, ct));

        [HttpGet("video-cuts/{id:guid}")]
        public async Task<ActionResult<VideoCutDTO>> GetCut(Guid id, CancellationToken ct) =>
            await videos.GetCutAsync(UserId, id, ct) is { } cut ? Ok(cut) : throw new NotFoundException("No such video.");
    }
}
