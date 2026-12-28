namespace QuizAPI.Services.Email
{
    /// <summary>
    /// What one send did. Unlike <see cref="IEmailSender.SendAsync"/>, which swallows every failure
    /// on purpose (see <see cref="BrevoEmailSender.SendAsync"/>), this says what happened.
    /// </summary>
    /// <param name="Provider">"brevo", or "log" when no provider is configured.</param>
    /// <param name="Accepted">The provider took the message for delivery. Not that it arrived.</param>
    /// <param name="MessageId">The provider's id, for <see cref="IEmailDiagnostics.GetDeliveryAsync"/>.</param>
    /// <param name="Error">Why it wasn't accepted, in the provider's own words where it gave any.</param>
    public sealed record EmailSendResult(string Provider, bool Accepted, string? MessageId, string? Error);

    /// <summary>One thing that happened to a message after it was accepted, as the provider reports it.</summary>
    public sealed record EmailEvent(string Event, DateTimeOffset At, string? Reason);

    /// <summary>
    /// Where a message has got to. <see cref="Status"/> is the furthest it went:
    /// <list type="bullet">
    /// <item><c>Pending</c> — accepted, nothing reported yet (events take seconds to a minute).</item>
    /// <item><c>Delivered</c> — the recipient's mail server took it. Not that it is in the inbox:
    /// a spam folder is a delivery too, and no provider can see past it.</item>
    /// <item><c>Deferred</c> — the recipient's server said "later"; the provider keeps retrying.</item>
    /// <item><c>Bounced</c>, <c>Blocked</c>, <c>Invalid</c>, <c>Spam</c>, <c>Error</c> — it won't arrive.
    /// <c>Blocked</c> is the provider refusing (an address on its blocklist); <c>Spam</c> is the
    /// recipient marking it so.</item>
    /// </list>
    /// </summary>
    public sealed record EmailDelivery(string Status, bool Opened, IReadOnlyList<EmailEvent> Events);

    /// <summary>
    /// The admin's email check (System checks → Email): send one of our emails and follow it. The
    /// senders implement it beside <see cref="IEmailSender"/>, since each knows its own provider.
    /// See docs/auth/email-verification.md, "Checking that email arrives".
    /// </summary>
    public interface IEmailDiagnostics
    {
        /// <summary>Sends exactly as real mail goes out, but reports what happened.</summary>
        Task<EmailSendResult> SendTestAsync(string toEmail, EmailContent message, CancellationToken ct = default);

        /// <summary>Null when the provider keeps no record of deliveries (the log sender).</summary>
        Task<EmailDelivery?> GetDeliveryAsync(string messageId, CancellationToken ct = default);
    }
}
