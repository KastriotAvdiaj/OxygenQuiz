namespace QuizAPI.Services.Email
{
    /// <summary>One email the admin's check can preview and send.</summary>
    /// <param name="Id">What the request names it by.</param>
    /// <param name="When">When a real one goes out, as an admin reads it.</param>
    public sealed record EmailSample(string Id, string Name, string When, EmailContent Content);

    /// <summary>
    /// Every email in <see cref="Emails"/> with made-up details, for System checks → Email.
    ///
    /// <para>The links are real pages with a token that was never issued, so they open the right
    /// page but can't change an account. The subject says it is a test: the check
    /// sends to any address, and "your account is about to be deleted" must not frighten whoever
    /// opens it.</para>
    /// </summary>
    public static class EmailSamples
    {
        /// <summary>The plain "it works" message, and what is sent when no email is named.</summary>
        public const string Default = "test";
        public const string SubjectPrefix = "[Test] ";

        private const string Name = "Alex";
        private const string NoToken = "sample-link-not-a-real-token";

        public static IReadOnlyList<EmailSample> All(string siteUrl, DateTimeOffset now)
        {
            siteUrl = siteUrl.TrimEnd('/');
            return
            [
                // Its own subject already says it is a test.
                new(Default, "Test message", "Only from this page. The quickest check that email works.",
                    TestMessage(siteUrl, now)),
                Sample("confirm-signup", "Confirm signup", "When someone creates an account.",
                    Emails.ConfirmSignup(Name, $"{siteUrl}/confirm-email?token={NoToken}")),
                Sample("reset-password", "Reset password", "When someone asks for a new password.",
                    Emails.ResetPassword(Name, $"{siteUrl}/reset-password?token={NoToken}")),
                Sample("confirm-new-address", "New address", "To the new address, when someone changes their email.",
                    Emails.ConfirmNewAddress(Name, $"{siteUrl}/confirm-email-change?token={NoToken}")),
                Sample("address-changed", "Address changed", "To the old address, once the new one is confirmed.",
                    Emails.AddressChanged(Name, "a***@example.com", siteUrl)),
                Sample("account-closing", "Account closing", "Once, before a closed account is deleted for good.",
                    Emails.AccountClosing(Name, 7, siteUrl)),
                Sample("copyright-removed", "Media removed", "To a rights holder, when their copyright notice was right.",
                    Emails.CopyrightRemoved(Name, $"{siteUrl}/q/1/sample-quiz", "CN-SAMPLE", null, $"{siteUrl}/copyright")),
                Sample("copyright-rejected", "Media kept", "To a rights holder, when their copyright notice was turned down.",
                    Emails.CopyrightRejected(Name, $"{siteUrl}/q/1/sample-quiz", "CN-SAMPLE",
                        "The link doesn't show which picture is yours.", $"{siteUrl}/copyright")),
            ];
        }

        private static EmailSample Sample(string id, string name, string when, EmailContent content) =>
            new(id, name, when, content with { Subject = SubjectPrefix + content.Subject });

        private static EmailContent TestMessage(string siteUrl, DateTimeOffset sentAt)
        {
            var (html, text) = EmailTemplates.Tiles(
                recipientName: "there",
                preheader: "Your email check worked: this message arrived.",
                tiles: ["3", "2", "1", "GO"],
                headline: "It works!",
                intro: $"This is a test from Oxygen Quiz's email check, sent at {sentAt:yyyy-MM-dd HH:mm} UTC. "
                    + "If you are reading it, email from the site reaches this inbox. Nothing else needs doing.",
                buttonLabel: "Open Oxygen Quiz",
                url: siteUrl,
                footer: "An administrator sent this from the dashboard's System checks. You can ignore it.");
            return new EmailContent("Oxygen Quiz — test email", html, text);
        }
    }
}
