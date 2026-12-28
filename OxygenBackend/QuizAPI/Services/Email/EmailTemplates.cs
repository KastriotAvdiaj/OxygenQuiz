using System.Net;
using System.Text;

namespace QuizAPI.Services.Email
{
    /// <summary>
    /// Every email this app sends, in one frame with three moods (docs/auth/email-design.md):
    /// <see cref="Question"/> asks to confirm a signup as a quiz question, <see cref="Tiles"/> puts
    /// answer tiles over an ordinary action, and <see cref="Action"/> / <see cref="Message"/> are
    /// plain — for news nobody should be joked with about.
    ///
    /// <para><b>Everything interpolated is HTML-encoded.</b> The templates this replaced pasted
    /// <c>user.Username</c> straight into the markup, and a username is chosen by the user. A
    /// display name of <c>&lt;a href="…"&gt;click here&lt;/a&gt;</c> would have injected an
    /// attacker's link into a password-reset email — DKIM-signed by our own domain, so it passes
    /// every check a recipient's mail client makes. That is a phishing primitive, not a formatting
    /// bug, and encoding is the fix rather than validating usernames at signup.</para>
    ///
    /// <para><b>Why tables and inline styles</b>, in 2026: Outlook on Windows still renders mail
    /// through Word's HTML engine, which ignores most modern layout. A table with inline styles is
    /// the only construction that survives every mainstream client. There are no images, so nothing
    /// breaks when a client blocks remote content by default — which most do. It fits a phone by
    /// being fluid, not by media queries, which Gmail's apps drop for non-Google accounts.</para>
    /// </summary>
    public static class EmailTemplates
    {
        // The app's light theme (src/global.css) as literals: email has no CSS variables.
        private const string Primary = "#2563eb";
        private const string PrimaryEdge = "#1a45a4";
        private const string Page = "#e4e8f6";
        private const string Ink = "#020817";
        private const string Quiet = "#55627a";

        /// <summary>DynaPuff where the client loads web fonts (Apple Mail, mostly), else the next
        /// roundest face installed. Gmail and Outlook.com never load it.</summary>
        private const string Display = "DynaPuff,'Arial Rounded MT Bold','Trebuchet MS',Arial,sans-serif";
        private const string Body = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

        /// <summary>
        /// Not interpolated, so CSS braces stay single. Outlook on Windows falls back to Times New
        /// Roman when a stack starts with a font it doesn't have, whatever follows — so it is kept
        /// from the web font and told its faces outright.
        /// </summary>
        private const string Head = """
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <meta name="color-scheme" content="light">
              <meta name="supported-color-schemes" content="light">
              <title>Oxygen Quiz</title>
              <!--[if !mso]><!-->
              <link href="https://fonts.googleapis.com/css2?family=DynaPuff:wght@600;700&amp;display=swap" rel="stylesheet">
              <!--<![endif]-->
              <!--[if mso]>
              <style>
                td, p, a { font-family: 'Segoe UI', Arial, sans-serif !important; }
                .display { font-family: 'Trebuchet MS', Arial, sans-serif !important; }
              </style>
              <![endif]-->
            </head>
            """;

        /// <summary>
        /// An action under a blue header with a row of answer tiles, the last one lit.
        /// </summary>
        /// <param name="preheader">
        /// The grey line an inbox shows after the subject. Without one, clients scrape the first
        /// text in the body — usually "Hi Kastriot," — and waste the most valuable line in the
        /// whole message. It is hidden in the rendered email.
        /// </param>
        /// <param name="tiles">Decoration, hidden from screen readers: one or two characters each,
        /// four at most to fit a phone.</param>
        public static (string Html, string Text) Tiles(
            string recipientName,
            string preheader,
            IReadOnlyList<string> tiles,
            string headline,
            string intro,
            string buttonLabel,
            string url,
            string footer)
        {
            var html = Frame(preheader, $"""
                <tr>
                  <td align="center" bgcolor="{Primary}" style="background:{Primary};border-radius:20px 20px 0 0;padding:26px 24px 30px 24px;">
                    <p class="display" style="margin:0 0 24px 0;font-family:{Display};font-size:18px;line-height:24px;font-weight:600;color:#ffffff;">Oxygen Quiz</p>
                    {TileRow(tiles)}
                    <h1 class="display" style="margin:24px 0 0 0;font-family:{Display};font-size:32px;line-height:39px;font-weight:700;color:#ffffff;">{Encode(headline)}</h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding:28px 28px 26px 28px;font-family:{Body};">
                    {Greeting(recipientName)}
                    {Paragraph(intro)}
                    {Button(Encode(buttonLabel), url)}
                    {FallbackLink(url)}
                    {Footer(footer)}
                  </td>
                </tr>
                """);

            return (html, ActionText(recipientName, intro, url, footer));
        }

        /// <summary>
        /// The email as a one-question quiz: answer A is the button, answer B is the way out. B is
        /// deliberately not a link — there is nothing to press for "this wasn't me".
        /// </summary>
        /// <param name="preheader">See <see cref="Tiles"/>.</param>
        public static (string Html, string Text) Question(
            string preheader,
            string question,
            string lead,
            string yesLabel,
            string url,
            string noText,
            string footer)
        {
            // Both answers are the same row: a lettered square, then the words.
            static string Answer(string letter, string square, string letterColor, string words) => $"""
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td width="36" align="center" bgcolor="{square}" class="display" style="width:36px;background:{square};border-radius:10px;font-family:{Display};font-size:18px;line-height:36px;font-weight:600;color:{letterColor};">{letter}</td>
                    <td width="14" style="width:14px;font-size:1px;line-height:1px;">&nbsp;</td>
                    <td align="left">{words}</td>
                  </tr>
                </table>
                """;

            var yes = Answer("A", "#ffffff", Primary,
                $"<span class=\"display\" style=\"font-family:{Display};font-size:18px;line-height:24px;font-weight:600;color:#ffffff;\">{Encode(yesLabel)}</span>");
            var no = Answer("B", "#e9edf5", Quiet,
                $"<span style=\"font-family:{Body};font-size:15px;line-height:22px;color:{Quiet};\">{Encode(noText)}</span>");

            var html = Frame(preheader, $"""
                <tr>
                  <td style="padding:26px 28px;font-family:{Body};">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="left" class="display" style="font-family:{Display};font-size:18px;line-height:24px;font-weight:600;color:{Primary};">Oxygen Quiz</td>
                        <td align="right" class="display" style="font-family:{Display};font-size:14px;line-height:24px;font-weight:600;color:{Quiet};">Question 1 of 1</td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top:14px;">
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                            <tr><td height="10" bgcolor="{Primary}" style="height:10px;background:{Primary};border-radius:5px;font-size:1px;line-height:10px;">&nbsp;</td></tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                    <h1 class="display" style="margin:32px 0 10px 0;font-family:{Display};font-size:32px;line-height:39px;font-weight:700;color:{Ink};text-align:center;word-break:break-word;">{Encode(question)}</h1>
                    <p style="margin:0 0 26px 0;font-size:16px;line-height:25px;color:{Quiet};text-align:center;">{Encode(lead)}</p>
                    {Button(yes, url, "14px 16px")}
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;border-collapse:separate;">
                      <tr><td style="padding:12px 14px;border:2px dashed #cbd5e1;border-radius:14px;">{no}</td></tr>
                    </table>
                    {FallbackLink(url)}
                    {Footer(footer)}
                  </td>
                </tr>
                """);

            var text = new StringBuilder()
                .AppendLine(question).AppendLine()
                .AppendLine(lead).AppendLine()
                .AppendLine($"A) {yesLabel}:")
                .AppendLine(url).AppendLine()
                .AppendLine($"B) {noText}").AppendLine()
                .AppendLine(footer).AppendLine()
                .AppendLine("— Oxygen Quiz")
                .ToString();

            return (html, text);
        }

        /// <summary>
        /// A plain action — no tiles, no jokes. For bad or worrying news: an account about to be
        /// deleted, an address changed by someone who may not be the owner.
        /// </summary>
        /// <param name="preheader">See <see cref="Tiles"/>.</param>
        public static (string Html, string Text) Action(
            string recipientName,
            string preheader,
            string headline,
            string intro,
            string buttonLabel,
            string url,
            string footer)
        {
            var html = Frame(preheader, $"""
                <tr>
                  <td style="padding:26px 28px;font-family:{Body};">
                    {Wordmark}
                    <h1 class="display" style="margin:26px 0 18px 0;font-family:{Display};font-size:27px;line-height:34px;font-weight:600;color:{Ink};">{Encode(headline)}</h1>
                    {Greeting(recipientName)}
                    {Paragraph(intro)}
                    {Button(Encode(buttonLabel), url)}
                    {FallbackLink(url)}
                    {Footer(footer)}
                  </td>
                </tr>
                """);

            return (html, ActionText(recipientName, intro, url, footer));
        }

        /// <summary>
        /// A message with no button — a reply to someone who wrote to us (a copyright notice's
        /// outcome, docs/media/copyright.md). As plain as <see cref="Action"/>.
        /// </summary>
        public static (string Html, string Text) Message(
            string recipientName, string preheader, IReadOnlyList<string> paragraphs, string footer)
        {
            var html = Frame(preheader, $"""
                <tr>
                  <td style="padding:26px 28px;font-family:{Body};">
                    {Wordmark}
                    <div style="height:18px;line-height:18px;font-size:1px;">&nbsp;</div>
                    {Greeting(recipientName)}
                    {string.Concat(paragraphs.Select(Paragraph))}
                    {Footer(footer)}
                  </td>
                </tr>
                """);

            var text = new StringBuilder().AppendLine($"Hi {recipientName},").AppendLine();
            foreach (var p in paragraphs) text.AppendLine(p).AppendLine();
            text.AppendLine(footer).AppendLine().AppendLine("— Oxygen Quiz");
            return (html, text.ToString());
        }

        // ── The shared pieces. Each encodes what it is given, except where it says otherwise. ──

        private static string Encode(string value) => WebUtility.HtmlEncode(value);

        /// <summary>The page, the white card and the line under it. <paramref name="rows"/> is markup.
        /// The conditional table is Outlook's: it ignores <c>max-width</c>.</summary>
        private static string Frame(string preheader, string rows) => $"""
            <!DOCTYPE html>
            <html lang="en">
            {Head}
            <body style="margin:0;padding:0;background:{Page};">
              <div style="display:none;max-height:0;overflow:hidden;opacity:0;">{Encode(preheader)}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{Page}" style="background:{Page};">
                <tr>
                  <td align="center" style="padding:28px 12px;">
                    <!--[if mso]><table role="presentation" width="520" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:520px;background:#ffffff;border-radius:20px;border-collapse:separate;text-align:left;">
                      {rows}
                    </table>
                    <!--[if mso]></td></tr></table><![endif]-->
                    <p style="margin:18px 0 0 0;font-family:{Body};font-size:12px;line-height:18px;color:{Quiet};text-align:center;">Oxygen Quiz &middot; oxygenquiz.com</p>
                  </td>
                </tr>
              </table>
            </body>
            </html>
            """;

        private const string Wordmark =
            $"<p class=\"display\" style=\"margin:0;font-family:{Display};font-size:18px;line-height:24px;font-weight:600;color:{Primary};\">Oxygen Quiz</p>";

        private static string Greeting(string recipientName) =>
            $"<p style=\"margin:0 0 8px 0;font-size:16px;line-height:25px;color:{Ink};word-break:break-word;\">Hi {Encode(recipientName)},</p>";

        private static string Paragraph(string text) =>
            $"<p style=\"margin:0 0 14px 0;font-size:16px;line-height:25px;color:{Ink};white-space:pre-line;word-break:break-word;\">{Encode(text)}</p>";

        /// <summary>The app's lifted button: the edge is a bottom border, since shadows don't survive
        /// email. <paramref name="label"/> is markup, already encoded.</summary>
        private static string Button(string label, string url, string padding = "14px 24px") => $"""
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;border-collapse:separate;">
              <tr>
                <td align="center" bgcolor="{Primary}" style="background:{Primary};border-radius:14px;border-bottom:5px solid {PrimaryEdge};mso-padding-alt:{padding};">
                  <a href="{Encode(url)}" class="display" style="display:block;padding:{padding};font-family:{Display};font-size:18px;line-height:24px;font-weight:600;color:#ffffff;text-decoration:none;">{label}</a>
                </td>
              </tr>
            </table>
            """;

        private static string FallbackLink(string url) =>
            $"<p style=\"margin:22px 0 0 0;font-size:13px;line-height:20px;color:{Quiet};\">Button not working? Copy this link into your browser:<br>" +
            $"<a href=\"{Encode(url)}\" style=\"color:{Primary};text-decoration:underline;word-break:break-all;\">{Encode(url)}</a></p>";

        private static string Footer(string text) => $"""
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;">
              <tr><td style="padding-top:18px;border-top:1px solid #e2e8f0;font-family:{Body};font-size:13px;line-height:20px;color:{Quiet};word-break:break-word;">{Encode(text)}</td></tr>
            </table>
            """;

        /// <summary>64px tiles that shrink together on a narrow phone.</summary>
        private static string TileRow(IReadOnlyList<string> tiles)
        {
            var width = tiles.Count * 64 + (tiles.Count - 1) * 12;
            var cells = new StringBuilder();
            for (var i = 0; i < tiles.Count; i++)
            {
                if (i > 0) cells.Append("<td style=\"font-size:1px;line-height:1px;\">&nbsp;</td>");
                var (face, edge, ink) = i == tiles.Count - 1
                    ? ("#ffffff", "#b9cdfb", Primary)
                    : ("#1d4ed8", PrimaryEdge, "#dbe6ff");
                var share = 6400 / width;
                cells.Append($"<td width=\"{share}%\" align=\"center\" bgcolor=\"{face}\" class=\"display\" style=\"width:{share}%;background:{face};border-radius:14px;border-bottom:5px solid {edge};font-family:{Display};font-size:26px;line-height:58px;font-weight:700;color:{ink};\">{Encode(tiles[i])}</td>");
            }

            return $"""
                <!--[if mso]><table role="presentation" width="{width}" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
                <table role="presentation" aria-hidden="true" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:{width}px;table-layout:fixed;border-collapse:separate;">
                  <tr>{cells}</tr>
                </table>
                <!--[if mso]></td></tr></table><![endif]-->
                """;
        }

        // The plain-text alternative is not a courtesy. A message with no text part looks more
        // like bulk mail to spam filters, and the URL has to be readable to anyone whose client
        // does not render HTML at all. Raw values here, deliberately — encoding is an HTML
        // concern and "&amp;" in a pasted URL is a broken link.
        private static string ActionText(string recipientName, string intro, string url, string footer) =>
            new StringBuilder()
                .AppendLine($"Hi {recipientName},").AppendLine()
                .AppendLine(intro).AppendLine()
                .AppendLine(url).AppendLine()
                .AppendLine(footer).AppendLine()
                .AppendLine("— Oxygen Quiz")
                .ToString();
    }
}
