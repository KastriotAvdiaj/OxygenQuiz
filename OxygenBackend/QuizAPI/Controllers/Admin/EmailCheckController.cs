using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using QuizAPI.Middleware;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Email;

namespace QuizAPI.Controllers.Admin
{
    /// <summary>
    /// The admin's email check (System checks → Email): send a real test message and follow it to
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

        public EmailCheckController(IEmailDiagnostics email, IAuditService audit)
        {
            _email = email;
            _audit = audit;
        }

        /// <summary>
        /// Sends the test message. 200 either way — "Brevo refused it: the key is invalid" is the
        /// answer to the question being asked, not a failed request.
        /// </summary>
        [HttpPost]
        [EnableRateLimiting(RateLimitingExtensions.EmailCheckPolicy)]
        [ProducesResponseType(typeof(EmailSendResult), StatusCodes.Status200OK)]
        public async Task<ActionResult<EmailSendResult>> Send([FromBody] SendTestEmailCM request, CancellationToken ct)
        {
            var result = await _email.SendTestAsync(request.To.Trim(), ct);
            await _audit.LogAsync(
                AuditActions.TestEmailSent, "Email", result.MessageId,
                newValue: new { result.Provider, result.Accepted, result.Error }, ct: ct);
            return Ok(result);
        }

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
    }
}
