using System.Reflection;
using Microsoft.Extensions.Configuration;
using Moq;
using QuizAPI.Controllers.Admin;
using QuizAPI.Exceptions;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Email;
using Xunit;

namespace QuizAPI.Tests.Email;

/// <summary>
/// The emails System checks can preview and send (docs/auth/email-verification.md, "Checking that
/// email arrives"): all of them, marked as tests, and sent as previewed.
/// </summary>
public class EmailSamplesTests
{
    private static readonly IReadOnlyList<EmailSample> Samples =
        EmailSamples.All("https://oxygenquiz.com/", DateTimeOffset.UtcNow);

    [Fact]
    public void Every_email_the_app_sends_has_a_sample()
    {
        // One method in Emails is one email; the plain test message is the sample without one.
        var emails = typeof(Emails).GetMethods(BindingFlags.Public | BindingFlags.Static)
            .Count(m => m.ReturnType == typeof(EmailContent));

        Assert.Equal(emails + 1, Samples.Count);
        Assert.Equal(Samples.Count, Samples.Select(s => s.Content.Subject).Distinct().Count());
        Assert.Equal(Samples.Count, Samples.Select(s => s.Id).Distinct().Count());
    }

    [Fact]
    public void Every_subject_says_it_is_a_test()
    {
        Assert.All(Samples, s => Assert.Contains("test", s.Content.Subject, StringComparison.OrdinalIgnoreCase));
    }

    private static (EmailCheckController Controller, Mock<IEmailDiagnostics> Mail) Controller()
    {
        var mail = new Mock<IEmailDiagnostics>();
        mail.Setup(m => m.SendTestAsync(It.IsAny<string>(), It.IsAny<EmailContent>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new EmailSendResult("brevo", true, "<1@brevo>", null));
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["App:FrontendBaseUrl"] = "https://oxygenquiz.com",
        }).Build();
        return (new EmailCheckController(mail.Object, new Mock<IAuditService>().Object, configuration), mail);
    }

    [Theory]
    [InlineData("account-closing", "[Test] Your Oxygen Quiz account is about to be deleted")]
    [InlineData(null, "Oxygen Quiz — test email")]
    public async Task The_named_email_is_the_one_sent(string? sample, string subject)
    {
        var (controller, mail) = Controller();

        await controller.Send(new SendTestEmailCM { To = " k@example.com ", Sample = sample }, CancellationToken.None);

        mail.Verify(m => m.SendTestAsync(
            "k@example.com", It.Is<EmailContent>(c => c.Subject == subject), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task An_unknown_name_is_refused_and_nothing_is_sent()
    {
        var (controller, mail) = Controller();

        await Assert.ThrowsAsync<AppValidationException>(() =>
            controller.Send(new SendTestEmailCM { To = "k@example.com", Sample = "nope" }, CancellationToken.None));

        mail.VerifyNoOtherCalls();
    }
}
