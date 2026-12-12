using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace QuizAPI.Services.Email
{
    /// <summary>
    /// Sends through Brevo's transactional API (<c>POST /v3/smtp/email</c>).
    ///
    /// <para><b>API rather than SMTP relay</b>, which Brevo also offers. Three reasons: Hetzner
    /// blocks outbound SMTP ports on new accounts until you ask them not to, and a blocked port 587
    /// looks exactly like a misconfiguration; <c>System.Net.Mail.SmtpClient</c> is documented as
    /// obsolete for new work, so SMTP would mean taking a MailKit dependency; and an HTTP status
    /// with a JSON body says what went wrong, where an SMTP code makes you guess. This also reuses
    /// the <c>AddHttpClient</c> pattern already in Program.cs.</para>
    /// </summary>
    public sealed class BrevoEmailSender : IEmailSender, IEmailDiagnostics
    {
        private readonly HttpClient _http;
        private readonly EmailOptions _options;
        private readonly IConfiguration _configuration;
        private readonly ILogger<BrevoEmailSender> _logger;

        public BrevoEmailSender(
            HttpClient http, IOptions<EmailOptions> options, IConfiguration configuration,
            ILogger<BrevoEmailSender> logger)
        {
            _http = http;
            _options = options.Value;
            _configuration = configuration;
            _logger = logger;
        }

        /// <summary>
        /// <b>Never throws on a delivery failure, and that is load-bearing rather than sloppy.</b>
        ///
        /// <para>Two callers make it so. <c>SignupAsync</c> sends the verification mail after the
        /// user row is committed — a throw there would 500 a signup that actually succeeded, and the
        /// account would exist with no way to tell the user so. And
        /// <c>RequestPasswordResetAsync</c> must answer 200 whether or not the address is known: a
        /// throw would make it 500 for a *known* address whose send failed and 200 for an unknown
        /// one, which quietly rebuilds the account-enumeration oracle the endpoint was carefully
        /// designed to avoid (docs/auth/password-reset.md §3).</para>
        ///
        /// <para>So a failure is logged at Error with the provider's own response and swallowed.
        /// The token has already been stored, so the user can simply ask again once the cause is
        /// fixed. <c>LoggingEmailSender</c> never throws either, which is why nothing downstream was
        /// ever written to expect it to.</para>
        /// </summary>
        public Task SendAsync(
            string toEmail, string subject, string htmlBody, string? textBody = null,
            CancellationToken ct = default) =>
            TrySendAsync(toEmail, subject, htmlBody, textBody, ct);

        /// <summary>
        /// The send itself, reporting what happened instead of only logging it — for the admin's
        /// email check, which has to say "the key is wrong" rather than nothing. Never throws, for
        /// <see cref="SendAsync"/>'s reasons.
        /// </summary>
        internal async Task<EmailSendResult> TrySendAsync(
            string toEmail, string subject, string htmlBody, string? textBody, CancellationToken ct)
        {
            var payload = new
            {
                sender = new { email = _options.FromAddress, name = _options.FromName },
                to = new[] { new { email = toEmail } },
                subject,
                htmlContent = htmlBody,
                textContent = string.IsNullOrWhiteSpace(textBody) ? null : textBody,
            };

            try
            {
                using var content = new StringContent(
                    JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                using var response = await _http.PostAsync("v3/smtp/email", content, ct);

                if (response.IsSuccessStatusCode)
                {
                    // Successes are logged too, and that is the point rather than noise. This path
                    // spent months doing nothing while looking healthy, and a sender that only
                    // speaks up on failure gives you no way to tell "sent fine" from "never ran" —
                    // silence means both. At a few messages a day the cost is nothing. The
                    // messageId is Brevo's own, so a line here can be matched against an entry in
                    // their dashboard when a user swears they got nothing.
                    var accepted = await response.Content.ReadAsStringAsync(ct);
                    _logger.LogInformation(
                        "[Email] Sent \"{Subject}\" to {Recipient}. Brevo accepted: {Response}",
                        subject, Mask(toEmail), accepted.Trim());
                    return new EmailSendResult(Provider, true, ReadString(accepted, "messageId"), null);
                }

                // Brevo puts a machine-readable {code, message} in the body, and it is the
                // difference between "the key is wrong", "this IP is not authorized" and "the
                // sender domain is not verified" — three problems that otherwise look identical
                // from outside. Log it verbatim rather than a tidy summary.
                var body = await response.Content.ReadAsStringAsync(ct);
                _logger.LogError(
                    "[Email] Brevo rejected a message to {Recipient}: {Status} {Body}. " +
                    "401/403 usually means the API key or the authorized-IP list; 400 with " +
                    "'sender' in it usually means the From domain is not verified yet.",
                    Mask(toEmail), (int)response.StatusCode, body);
                return new EmailSendResult(
                    Provider, false, null,
                    $"Brevo refused it ({(int)response.StatusCode}): {ReadString(body, "message") ?? body.Trim()}");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex,
                    "[Email] Sending to {Recipient} failed. The message is lost; the user can " +
                    "request another.", Mask(toEmail));
                return new EmailSendResult(
                    Provider, false, null,
                    ex is TaskCanceledException && !ct.IsCancellationRequested
                        ? "Brevo didn't answer in time."
                        : $"Couldn't reach Brevo: {ex.Message}");
            }
        }

        private const string Provider = "brevo";

        public Task<EmailSendResult> SendTestAsync(string toEmail, CancellationToken ct = default)
        {
            var (html, text) = TestEmail.Build(AppLinks.FrontendBaseUrl(_configuration), DateTimeOffset.UtcNow);
            return TrySendAsync(toEmail, TestEmail.Subject, html, text, ct);
        }

        /// <summary>
        /// Brevo's events for one message (<c>GET /v3/smtp/statistics/events?messageId=</c>), oldest
        /// first. They arrive seconds to a minute after the send, so an empty list is "not yet", not
        /// "lost". Throws when Brevo can't be asked — the caller is an admin who wants to know.
        /// </summary>
        public async Task<EmailDelivery?> GetDeliveryAsync(string messageId, CancellationToken ct = default)
        {
            var url = $"v3/smtp/statistics/events?messageId={Uri.EscapeDataString(messageId)}&days=7&sort=asc&limit=50";
            using var response = await _http.GetAsync(url, ct);
            var body = await response.Content.ReadAsStringAsync(ct);
            if (!response.IsSuccessStatusCode)
                throw new InvalidOperationException(
                    $"Brevo refused the delivery lookup ({(int)response.StatusCode}): {ReadString(body, "message") ?? body.Trim()}");

            var events = new List<EmailEvent>();
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
            if (doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty("events", out var list)
                && list.ValueKind == JsonValueKind.Array)
            {
                foreach (var e in list.EnumerateArray())
                {
                    var name = e.TryGetProperty("event", out var ev) ? ev.GetString() : null;
                    if (string.IsNullOrEmpty(name)) continue;
                    var at = e.TryGetProperty("date", out var d) && DateTimeOffset.TryParse(d.GetString(), out var parsed)
                        ? parsed
                        : DateTimeOffset.MinValue;
                    var reason = e.TryGetProperty("reason", out var r) ? r.GetString() : null;
                    events.Add(new EmailEvent(name, at, string.IsNullOrWhiteSpace(reason) ? null : reason));
                }
            }
            return Summarise(events.OrderBy(e => e.At).ToList());
        }

        /// <summary>
        /// The furthest a message got, from Brevo's event names. Arrival wins over everything — a
        /// message deferred and then delivered is delivered — and a hard failure over "still trying".
        /// </summary>
        internal static EmailDelivery Summarise(IReadOnlyList<EmailEvent> events)
        {
            bool Any(params string[] names) =>
                events.Any(e => names.Contains(e.Event, StringComparer.OrdinalIgnoreCase));

            var opened = Any("opened", "uniqueOpened", "clicks", "loadedByProxy");
            var status =
                Any("delivered") || opened ? "Delivered"
                : Any("hardBounces", "hard_bounce", "bounces") ? "Bounced"
                : Any("blocked") ? "Blocked"
                : Any("invalid", "invalid_email") ? "Invalid"
                : Any("spam") ? "Spam"
                : Any("error") ? "Error"
                : Any("deferred", "softBounces", "soft_bounce") ? "Deferred"
                : "Pending";
            return new EmailDelivery(status, opened, events);
        }

        private static string? ReadString(string json, string property)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                return doc.RootElement.ValueKind == JsonValueKind.Object
                    && doc.RootElement.TryGetProperty(property, out var value)
                    && value.ValueKind == JsonValueKind.String
                        ? value.GetString()
                        : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }

        /// <summary>
        /// <c>k****@gmail.com</c>. Enough to tell two recipients apart in a log and to recognise
        /// your own test address; not a list of every user's email sitting in container logs that
        /// get shipped, grepped and pasted into chat threads. Brevo's own dashboard holds the full
        /// address if an investigation genuinely needs it — and its tracking-anonymization setting
        /// exists to limit that too, which would be inconsistent to enable while dumping the same
        /// addresses here.
        /// </summary>
        private static string Mask(string email)
        {
            if (string.IsNullOrWhiteSpace(email)) return "(none)";

            var at = email.IndexOf('@');
            if (at <= 0) return "***";

            return $"{email[0]}***{email[at..]}";
        }
    }
}
