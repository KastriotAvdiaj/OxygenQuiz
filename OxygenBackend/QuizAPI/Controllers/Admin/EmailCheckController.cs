using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using QuizAPI.Exceptions;
using QuizAPI.Middleware;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Email;

namespace QuizAPI.Controllers.Admin
{
    /// <summary>
    /// The admin's email check (System checks → Email): preview any email the app sends, send it for real
    /// and follow it to
    /// the recipient's mail server. Every real email swallows its failures on purpose
    /// (<see cref="BrevoEmailSender.SendAsync"/>), so a wrong key or an unverified sender looks
    /// like silence from inside the app; this is where it says so. See
    /// docs/auth/email-verification.md, "Checking that email arrives".
    /// </summary>
    [ApiController]
    [Route("api/admin/email-check")]
    [Authorize(Roles = "Admin,SuperAdmin")]
    public class EmailCheckController : ControllerBase
    {
        private readonly IEmailDiagnostics _email;
        private readonly IAuditService _audit;
        private readonly IConfiguration _configuration;

        public EmailCheckController(IEmailDiagnostics email, IAuditService audit, IConfiguration configuration)
        {
            _email = email;
            _audit = audit;
            _configuration = configuration;
        }

        /// <summary>Every email the app sends, with sample details, as it would arrive.</summary>
        [HttpGet("samples")]
        [ProducesResponseType(typeof(IEnumerable<EmailSampleDTO>), StatusCodes.Status200OK)]
        public ActionResult<IEnumerable<EmailSampleDTO>> List() =>
            Ok(Samples().Select(s => new EmailSampleDTO(s.Id, s.Name, s.When, s.Content.Subject, s.Content.Html)));

        /// <summary>
        /// Sends one of the samples, or the plain test message when none is named. 200 either way — "Brevo refused it: the key is invalid" is the
        /// answer to the question being asked, not a failed request.
        /// </summary>
        [HttpPost]
        [EnableRateLimiting(RateLimitingExtensions.EmailCheckPolicy)]
        [ProducesResponseType(typeof(EmailSendResult), StatusCodes.Status200OK)]
        public async Task<ActionResult<EmailSendResult>> Send([FromBody] SendTestEmailCM request, CancellationToken ct)
        {
            var id = request.Sample ?? EmailSamples.Default;
            var sample = Samples().FirstOrDefault(s => s.Id == id)
                ?? throw new AppValidationException("There is no email by that name.");

            var result = await _email.SendTestAsync(request.To.Trim(), sample.Content, ct);
            await _audit.LogAsync(
                AuditActions.TestEmailSent, "Email", result.MessageId,
                newValue: new { Sample = id, result.Provider, result.Accepted, result.Error }, ct: ct);
            return Ok(result);
        }

        private IReadOnlyList<EmailSample> Samples() =>
            EmailSamples.All(AppLinks.FrontendBaseUrl(_configuration), DateTimeOffset.UtcNow);

        /// <summary>
        /// Where a sent message has got to, from the provider's events. 404 when the configured
        /// sender keeps no record (no provider); 502 when the provider can't be asked.
        /// </summary>
        [HttpGet("delivery")]
        [ProducesResponseType(typeof(EmailDelivery), StatusCodes.Status200OK)]
        public async Task<IActionResult> Delivery([FromQuery, Required, MaxLength(300)] string messageId, CancellationToken ct)
        {
            try
            {
                var delivery = await _email.GetDeliveryAsync(messageId, ct);
                return delivery is null ? NotFound() : Ok(delivery);
            }
            catch (Exception ex) when (ex is InvalidOperationException or HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
            {
                return StatusCode(StatusCodes.Status502BadGateway, new { message = ex.Message });
            }
        }
    }

    public sealed class SendTestEmailCM
    {
        [Required, EmailAddress, MaxLength(254)]
        public string To { get; set; } = string.Empty;

        /// <summary>An <see cref="EmailSample.Id"/>; null is the plain test message.</summary>
        [MaxLength(50)]
        public string? Sample { get; set; }
    }

    public sealed record EmailSampleDTO(string Id, string Name, string When, string Subject, string Html);
}
