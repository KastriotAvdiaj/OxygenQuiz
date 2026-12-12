using System.Net;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using QuizAPI.Services.Email;
using Xunit;

namespace QuizAPI.Tests.Email;

/// <summary>
/// The admin's email check (docs/auth/email-verification.md, "Checking that email arrives"). Real
/// email swallows its failures on purpose, so a wrong key looked like silence; the check has to
/// say what Brevo said — and still never throw where real email is sent.
/// </summary>
public class EmailCheckTests
{
    private sealed class FakeBrevo(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public List<(HttpRequestMessage Request, string Body)> Seen { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Seen.Add((request, request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct)));
            return answer(request);
        }
    }

    private static HttpResponseMessage Json(HttpStatusCode status, string json) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static BrevoEmailSender Sender(HttpMessageHandler handler) =>
        new(new HttpClient(handler) { BaseAddress = new Uri("https://api.brevo.com/") },
            Options.Create(new EmailOptions { FromAddress = "no-reply@oxygenquiz.com" }),
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["App:FrontendBaseUrl"] = "https://oxygenquiz.com",
            }).Build(),
            NullLogger<BrevoEmailSender>.Instance);

    [Fact]
    public async Task An_accepted_test_returns_brevos_message_id()
    {
        var brevo = new FakeBrevo(_ => Json(HttpStatusCode.Created, """{"messageId":"<20261212.1@smtp-relay.mailin.fr>"}"""));

        var result = await Sender(brevo).SendTestAsync("kastriot@example.com");

        Assert.Equal(new EmailSendResult("brevo", true, "<20261212.1@smtp-relay.mailin.fr>", null), result);
        var (request, body) = Assert.Single(brevo.Seen);
        Assert.Equal("/v3/smtp/email", request.RequestUri!.AbsolutePath);
        using var sent = System.Text.Json.JsonDocument.Parse(body);
        Assert.Equal("kastriot@example.com", sent.RootElement.GetProperty("to")[0].GetProperty("email").GetString());
        Assert.Equal(TestEmail.Subject, sent.RootElement.GetProperty("subject").GetString());
    }

    [Fact]
    public async Task A_refused_test_says_what_brevo_said()
    {
        var brevo = new FakeBrevo(_ => Json(HttpStatusCode.Unauthorized, """{"code":"unauthorized","message":"Key not found"}"""));

        var result = await Sender(brevo).SendTestAsync("kastriot@example.com");

        Assert.False(result.Accepted);
        Assert.Equal("Brevo refused it (401): Key not found", result.Error);
    }

    [Fact]
    public async Task An_unreachable_brevo_is_reported_not_thrown()
    {
        var brevo = new FakeBrevo(_ => throw new HttpRequestException("Name or service not known"));

        var result = await Sender(brevo).SendTestAsync("kastriot@example.com");

        Assert.False(result.Accepted);
        Assert.Equal("Couldn't reach Brevo: Name or service not known", result.Error);
    }

    [Fact]
    public async Task Real_email_still_never_throws()
    {
        // Signup and password reset rely on it (BrevoEmailSender.SendAsync).
        var brevo = new FakeBrevo(_ => throw new HttpRequestException("down"));

        await Sender(brevo).SendAsync("kastriot@example.com", "Confirm your email", "<p>Hi</p>", "Hi");
    }

    [Fact]
    public async Task Delivery_asks_brevo_for_that_message_and_reads_its_events()
    {
        var brevo = new FakeBrevo(_ => Json(HttpStatusCode.OK, """
            {"events":[
              {"email":"k@example.com","date":"2026-12-12T19:58:03+01:00","messageId":"<a@b>","event":"delivered"},
              {"email":"k@example.com","date":"2026-12-12T19:58:01+01:00","messageId":"<a@b>","event":"requests"},
              {"email":"k@example.com","date":"2026-12-12T19:58:02+01:00","messageId":"<a@b>","event":"deferred","reason":"Greylisted"}
            ]}
            """));

        var delivery = await Sender(brevo).GetDeliveryAsync("<a@b>");

        Assert.Equal("Delivered", delivery!.Status);
        Assert.Equal(["requests", "deferred", "delivered"], delivery.Events.Select(e => e.Event));
        Assert.Equal("Greylisted", delivery.Events[1].Reason);
        var (request, _) = Assert.Single(brevo.Seen);
        Assert.Equal("/v3/smtp/statistics/events", request.RequestUri!.AbsolutePath);
        Assert.Contains("messageId=%3Ca%40b%3E", request.RequestUri.Query);
    }

    [Fact]
    public async Task A_delivery_lookup_brevo_refuses_is_an_error_not_an_empty_answer()
    {
        var brevo = new FakeBrevo(_ => Json(HttpStatusCode.Unauthorized, """{"message":"Key not found"}"""));

        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => Sender(brevo).GetDeliveryAsync("<a@b>"));

        Assert.Contains("Key not found", error.Message);
    }

    [Theory]
    [InlineData(new string[0], "Pending", false)]
    [InlineData(new[] { "requests" }, "Pending", false)]
    [InlineData(new[] { "requests", "deferred" }, "Deferred", false)]
    [InlineData(new[] { "requests", "softBounces" }, "Deferred", false)]
    [InlineData(new[] { "requests", "deferred", "delivered" }, "Delivered", false)]
    [InlineData(new[] { "requests", "delivered", "opened" }, "Delivered", true)]
    [InlineData(new[] { "requests", "hardBounces" }, "Bounced", false)]
    [InlineData(new[] { "requests", "blocked" }, "Blocked", false)]
    [InlineData(new[] { "requests", "invalid" }, "Invalid", false)]
    [InlineData(new[] { "requests", "delivered", "spam" }, "Delivered", false)]
    [InlineData(new[] { "requests", "error" }, "Error", false)]
    public void The_status_is_the_furthest_the_message_got(string[] events, string status, bool opened)
    {
        var delivery = BrevoEmailSender.Summarise(events.Select(e => new EmailEvent(e, DateTimeOffset.UtcNow, null)).ToList());

        Assert.Equal(status, delivery.Status);
        Assert.Equal(opened, delivery.Opened);
    }

    [Fact]
    public async Task With_no_provider_the_check_says_nothing_was_sent()
    {
        var sender = new LoggingEmailSender(NullLogger<LoggingEmailSender>.Instance);

        var result = await sender.SendTestAsync("kastriot@example.com");

        Assert.Equal("log", result.Provider);
        Assert.False(result.Accepted);
        Assert.Contains("Email:Brevo:ApiKey is blank", result.Error);
        Assert.Null(await sender.GetDeliveryAsync("anything"));
    }
}
