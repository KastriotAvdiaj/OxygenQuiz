using QuizAPI.Services.Email;
using Xunit;

namespace QuizAPI.Tests.Email;

/// <summary>
/// What every email promises whatever its design (docs/auth/email-design.md): nothing a user typed
/// becomes markup, the link works in both parts, and nothing depends on images.
/// </summary>
public class EmailTemplatesTests
{
    private const string Hostile = "<a href=\"https://evil.example\">click</a>";
    private const string Url = "https://oxygenquiz.com/x?token=a&b=c";

    private static (string Html, string Text) Build(string template, string value) => template switch
    {
        "Tiles" => EmailTemplates.Tiles(value, value, [value, "✓"], value, value, value, Url, value),
        "Question" => EmailTemplates.Question(value, value, value, value, Url, value, value),
        "Action" => EmailTemplates.Action(value, value, value, value, value, Url, value),
        "Message" => EmailTemplates.Message(value, value, [value, value], value),
        _ => throw new ArgumentOutOfRangeException(nameof(template)),
    };

    [Theory]
    [InlineData("Tiles"), InlineData("Question"), InlineData("Action"), InlineData("Message")]
    public void Nothing_passed_in_becomes_markup(string template)
    {
        var (html, _) = Build(template, Hostile);

        Assert.DoesNotContain("<a href=\"https://evil.example\"", html);
        Assert.Contains("&lt;a href=&quot;https://evil.example&quot;&gt;", html);
    }

    [Theory]
    [InlineData("Tiles"), InlineData("Question"), InlineData("Action")]
    public void The_link_is_encoded_in_html_and_raw_in_text(string template)
    {
        var (html, text) = Build(template, "Kastriot");

        // The button and the copyable fallback.
        Assert.Equal(2, html.Split("href=\"https://oxygenquiz.com/x?token=a&amp;b=c\"").Length - 1);
        Assert.Contains(Url, text);
    }

    [Theory]
    [InlineData("Tiles"), InlineData("Question"), InlineData("Action"), InlineData("Message")]
    public void There_are_no_images_and_outlook_is_kept_from_the_web_font(string template)
    {
        var (html, _) = Build(template, "Kastriot");

        Assert.DoesNotContain("<img", html);
        Assert.Matches(@"<!--\[if !mso\]><!-->\s*<link [^>]*DynaPuff[^>]*>\s*<!--<!\[endif\]-->", html);
    }

    [Fact]
    public void The_questions_way_out_is_words_in_both_parts_not_a_link()
    {
        var (html, text) = EmailTemplates.Question("p", "Kastriot, is this your email?", "lead", "Yes", Url,
            "I never signed up.", "footer");

        Assert.Contains(">I never signed up.</span>", html);
        Assert.Contains("B) I never signed up.", text);
    }
}
