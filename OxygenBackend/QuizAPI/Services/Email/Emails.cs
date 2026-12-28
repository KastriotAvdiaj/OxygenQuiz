namespace QuizAPI.Services.Email
{
    /// <summary>A finished message: what <see cref="IEmailSender.SendAsync"/> needs besides an address.</summary>
    public sealed record EmailContent(string Subject, string Html, string Text);

    /// <summary>
    /// The words of every email the app sends, one method each. The services call these and so does
    /// the admin's email check (<see cref="EmailSamples"/>), so what an admin previews is what a user
    /// gets. Which look each one uses, and why: docs/auth/email-design.md.
    /// </summary>
    public static class Emails
    {
        public static EmailContent ConfirmSignup(string username, string link) => Build(
            "Confirm your Oxygen Quiz email",
            EmailTemplates.Question(
                preheader: "One click to confirm your address.",
                question: $"{username}, is this your email?",
                lead: "Answer correctly to finish setting up your account.",
                yesLabel: "Yes, confirm my email",
                url: link,
                noText: "I never signed up. Then just ignore this email.",
                footer: "You have 24 hours to answer. After that the link expires."));

        public static EmailContent ResetPassword(string username, string link) => Build(
            "Reset your Oxygen Quiz password",
            EmailTemplates.Tiles(
                recipientName: username,
                preheader: "Your reset link is valid for one hour.",
                tiles: ["●", "●", "●", "?"],
                headline: "Forgot the answer?",
                intro: "Someone asked to reset the password on your Oxygen Quiz account. " +
                       "If that was you, choose a new one here.",
                buttonLabel: "Choose a new password",
                url: link,
                footer: "This link expires in 1 hour and can only be used once. If it wasn't you, " +
                        "ignore this email — your password has not changed."));

        public static EmailContent ConfirmNewAddress(string username, string link) => Build(
            "Confirm your new Oxygen Quiz email",
            EmailTemplates.Tiles(
                recipientName: username,
                preheader: "Confirm your new address. The link is valid for one hour.",
                tiles: ["A", "→", "B", "✓"],
                headline: "Same you, new address",
                intro: "You asked to move your Oxygen Quiz account to this email address. " +
                       "Confirm it and this is where we'll write to you from now on.",
                buttonLabel: "Confirm new email",
                url: link,
                footer: "This link expires in 1 hour and can only be used once. If you didn't " +
                        "ask for this, ignore this email — nothing changes unless it is clicked."));

        /// <summary>Sent to the <i>old</i> address, so it reaches the owner of a stolen account.</summary>
        public static EmailContent AddressChanged(string username, string maskedNewEmail, string siteUrl) => Build(
            "Your Oxygen Quiz email was changed",
            EmailTemplates.Action(
                recipientName: username,
                preheader: "The email on your account was just changed.",
                headline: "Your email address was changed",
                intro: $"The email address on your Oxygen Quiz account was changed to " +
                       $"{maskedNewEmail}. If you did this, there is nothing to do. If you " +
                       "didn't, someone has your password — sign in and change it, or contact us.",
                buttonLabel: "Review your account",
                url: $"{siteUrl}/settings/account",
                footer: "You're receiving this at your previous address so that you hear about " +
                        "the change even if it wasn't you."));

        /// <summary>
        /// The button is the login page, because logging in IS the recovery — there is no token to
        /// mint and nothing to click that a stolen mail could abuse. Worth noticing: this is the one
        /// email we send whose link needs no secret at all.
        /// </summary>
        public static EmailContent AccountClosing(string username, int daysLeft, string siteUrl)
        {
            var inDays = daysLeft == 1 ? "1 day" : $"{daysLeft} days";
            return Build(
                "Your Oxygen Quiz account is about to be deleted",
                EmailTemplates.Action(
                    recipientName: username,
                    preheader: $"{inDays} left to keep your account.",
                    headline: $"Your account closes in {inDays}",
                    intro: $"You asked us to close your Oxygen Quiz account. In {inDays} " +
                           "we permanently delete the personal data on it — your quizzes and play " +
                           "history stay, but the account itself can no longer be recovered. " +
                           "If you've changed your mind, just log in and it's cancelled.",
                    buttonLabel: "Log in and keep my account",
                    url: $"{siteUrl}/login",
                    footer: "If you still want the account closed, do nothing — this is the only " +
                            "reminder we'll send."));
        }

        public static EmailContent CopyrightRemoved(
            string claimantName, string contentUrl, string reference, string? note, string policyUrl) =>
            CopyrightReply(claimantName, $"Your copyright notice {reference}: the material was removed",
            [
                $"Thank you for your notice about {contentUrl}. We have removed the material you reported, " +
                "and the same file can't be uploaded to Oxygen Quiz again.",
                .. note is null ? Array.Empty<string>() : new[] { note },
            ], reference, policyUrl);

        public static EmailContent CopyrightRejected(
            string claimantName, string contentUrl, string reference, string note, string policyUrl) =>
            CopyrightReply(claimantName, $"Your copyright notice {reference}: nothing was removed",
            [
                $"We reviewed your notice about {contentUrl} and haven't removed anything.",
                note,
                "If you can add what was missing, send a new notice from the copyright page.",
            ], reference, policyUrl);

        private static EmailContent CopyrightReply(
            string claimantName, string subject, IReadOnlyList<string> paragraphs, string reference, string policyUrl) =>
            Build(subject, EmailTemplates.Message(
                claimantName, subject, paragraphs, $"Reference {reference}. Copyright policy: {policyUrl}"));

        private static EmailContent Build(string subject, (string Html, string Text) body) =>
            new(subject, body.Html, body.Text);
    }
}
