using System.Text.RegularExpressions;

namespace QuizAPI.Services.Facts
{
    /// <summary>
    /// A fact as one sentence in one language — the pack's <c>statement</c> template, filled.
    ///
    /// <para><b>The sentence is written by code, never by the model.</b> It is what a grounded
    /// generation reads (docs/quiz/fact-grounding.md) and what the parser's quote check matches a
    /// question's <c>sourceQuote</c> against, so it has to be the same words every time and carry
    /// the fact's names and numbers exactly as the reviewed pack holds them. Research on giving
    /// models structured facts agrees: a compact, explicit line per fact keeps the model closest to
    /// the data, and a wrong fact in the material does far more harm than a missing one — which is
    /// why only reviewed packs are rendered.</para>
    ///
    /// <para>Entity and quantity packs fill the template the way the fact quiz does
    /// (<see cref="Names"/>: <c>{subject}</c>, <c>{value}</c>, hand-written forms). A record pack's
    /// template names its fields — <c>"In {year}, {winner} beat {runnerUp} {score} …"</c> — and a
    /// record missing any field it names in that language gives no sentence: it is left out, never
    /// written with a gap.</para>
    /// </summary>
    public static class FactStatements
    {
        private static readonly Regex Field = new(@"\{([A-Za-z][A-Za-z0-9]*)\}", RegexOptions.Compiled);

        /// <summary>The fact's sentence in <paramref name="language"/>, or null when the pack can't say it there.</summary>
        public static string? Render(FactPack pack, Fact fact, string language)
        {
            if (!pack.Templates.TryGetValue(language, out var templates)
                || !templates.TryGetValue(FactStyles.Statement, out var statement)
                || statement.Count == 0
                || !fact.Labels.TryGetValue(language, out var labels))
                return null;

            var template = statement[0];
            if (pack.IsRecord) return Record(template, labels);

            if (pack.IsQuantity ? !fact.Amount.HasValue : labels.Value is null) return null;
            return new Names(pack, language).Fill(template, fact);
        }

        private static string? Record(string template, FactLabels labels)
        {
            var complete = true;
            var text = Field.Replace(template, m =>
            {
                var name = m.Groups[1].Value;
                string? word = name == "subject"
                    ? labels.Subject
                    : labels.Fields is not null && labels.Fields.TryGetValue(name, out var w) ? w : null;
                if (string.IsNullOrWhiteSpace(word)) complete = false;
                return word ?? string.Empty;
            });
            return complete ? text : null;
        }
    }
}
