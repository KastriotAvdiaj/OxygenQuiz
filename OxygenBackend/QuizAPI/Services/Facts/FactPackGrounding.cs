using System.Text;
using Microsoft.Extensions.Options;
using QuizAPI.Services.Ai.Sources;

namespace QuizAPI.Services.Facts
{
    /// <summary>One pack a generation drew facts from — what the review names, links and credits.</summary>
    /// <param name="Url">The pack's query or dataset (<see cref="FactPack.LinkUrl"/>): the attribution.</param>
    /// <param name="Facts">How many of its facts went into the material.</param>
    public sealed record GroundedFactPack(string Slug, string Title, string? Url, string Source, string? Licence, int Facts);

    /// <summary>The facts a generation reads, as one block of text, and the packs they came from.</summary>
    /// <param name="Text">A heading per pack and one <c>[F1] sentence</c> line per fact.</param>
    public sealed record FactPackSample(string Text, int Count, IReadOnlyList<GroundedFactPack> Packs);

    public interface IFactPackGrounding
    {
        /// <summary>
        /// A sample of the facts from every pack <paramref name="topic"/> (or one of
        /// <paramref name="subtopics"/>, for a broad topic) reaches in <paramref name="language"/> —
        /// or null when it reaches none, or none has a fact to say in that language.
        /// </summary>
        FactPackSample? Sample(string topic, string language, IReadOnlyList<string>? subtopics = null);
    }

    /// <summary>
    /// Reviewed facts as source material for a grounded generation (docs/quiz/fact-grounding.md,
    /// ADR 0051). The answer to "one article per question": a topic like "World Cup finals" has no
    /// single article that holds twenty finals' winners and scores, and a pack does.
    ///
    /// <para><b>Which packs.</b> A pack names the words that reach it, by language
    /// (<see cref="FactPack.Topics"/>). A phrase matches when every one of its words is in the
    /// topic, compared the way article titles are (<see cref="TitleMatch"/>: no diacritics, the
    /// first five letters of a long word, function words ignored) — so "Kampionati Botëror i
    /// Futbollit" reaches the pack whose phrase is "kampionati boteror". The longest matching phrase
    /// ranks a pack — "Premier League" beats "football" — packs that match equally well come in a
    /// random order, and at most <see cref="FactPackGroundingOptions.MaxPacks"/> are used. Words, not
    /// a model and not embeddings: with a handful of packs a list a person wrote is exact, free and
    /// testable; routing by embeddings is the step to take when there are hundreds.</para>
    ///
    /// <para><b>Which facts.</b> Chosen here, never by the model, and differently every time: each
    /// pack's usable facts are ranked by popularity (sitelinks), cut into thirds, and drawn from the
    /// thirds in turn at random — so a sample mixes the famous with the obscure, and two quizzes on
    /// one topic don't open with the same final. The budget is split evenly between the packs.</para>
    ///
    /// <para><b>How they read.</b> One line per fact, numbered — <c>[F3] In 2010, Spain beat the
    /// Netherlands 1–0 …</c> — under a heading naming the pack. The sentence is the pack's own
    /// statement template filled by code (<see cref="FactStatements"/>), so the quote a question
    /// copies is found word for word in the material, like a sentence of an article.</para>
    ///
    /// <para>Pure apart from the catalogue and the <see cref="Random"/>; no network, so it can't be
    /// slow or down — a pack that matches is always there.</para>
    /// </summary>
    public sealed class FactPackGrounding : IFactPackGrounding
    {
        private readonly IFactPackCatalog _catalog;
        private readonly FactPackGroundingOptions _options;
        private readonly Random _random;

        public FactPackGrounding(IFactPackCatalog catalog, IOptions<SourceOptions> options)
            : this(catalog, options.Value.FactPacks, Random.Shared) { }

        /// <summary>For tests: a fixed seed.</summary>
        public FactPackGrounding(IFactPackCatalog catalog, FactPackGroundingOptions options, Random random)
        {
            _catalog = catalog;
            _options = options;
            _random = random;
        }

        public FactPackSample? Sample(string topic, string language, IReadOnlyList<string>? subtopics = null)
        {
            if (!_options.Enabled || string.IsNullOrWhiteSpace(topic) || string.IsNullOrWhiteSpace(language))
                return null;

            var texts = new List<string> { topic };
            if (subtopics is not null) texts.AddRange(subtopics.Where(s => !string.IsNullOrWhiteSpace(s)));

            // Equally good matches in a random order: "football" reaches every football pack
            // equally, and a fixed tie-break would draw the same three every time.
            var reached = Match(_catalog.All, language, texts)
                .GroupBy(m => m.Score)
                .SelectMany(g => g.OrderBy(_ => _random.Next()))
                .Select(m => (m.Pack, Statements: Usable(m.Pack, language)))
                .Where(p => p.Statements.Count > 0)
                .Take(Math.Max(1, _options.MaxPacks))
                .ToList();
            if (reached.Count == 0) return null;

            var perPack = Math.Max(1, _options.MaxFacts / reached.Count);
            var text = new StringBuilder();
            var packs = new List<GroundedFactPack>();
            var number = 0;

            foreach (var (pack, statements) in reached)
            {
                var heading = $"Facts — {Title(pack, language)}:";
                var lines = new List<string>();
                // Room for this pack's heading and the blank line before it.
                var used = text.Length + heading.Length + 2;
                foreach (var statement in Draw(statements, perPack, _random))
                {
                    var line = $"[F{number + lines.Count + 1}] {statement}";
                    if (used + line.Length + 1 > _options.MaxChars) break;
                    lines.Add(line);
                    used += line.Length + 1;
                }
                if (lines.Count == 0) continue;

                if (text.Length > 0) text.Append("\n\n");
                text.Append(heading);
                foreach (var line in lines) text.Append('\n').Append(line);
                number += lines.Count;
                packs.Add(new GroundedFactPack(pack.Slug, Title(pack, language), pack.LinkUrl, pack.Source, pack.Licence, lines.Count));
            }

            return number == 0 ? null : new FactPackSample(text.ToString(), number, packs);
        }

        /// <summary>
        /// The packs any of <paramref name="texts"/> reaches in <paramref name="language"/>, best
        /// first: the longest phrase that matched, then the bigger pack, then the slug — so the
        /// order never depends on file order.
        /// </summary>
        internal static IReadOnlyList<(FactPack Pack, int Score)> Match(
            IEnumerable<FactPack> packs, string language, IReadOnlyList<string> texts)
        {
            var words = texts.Select(TitleMatch.Words).Where(w => w.Count > 0).ToList();
            if (words.Count == 0) return Array.Empty<(FactPack, int)>();

            return packs
                .Where(p => p.Grounds)
                .Select(p => (Pack: p, Score: Score(p, language, words)))
                .Where(x => x.Score > 0)
                .OrderByDescending(x => x.Score)
                .ThenByDescending(x => x.Pack.Facts.Count)
                .ThenBy(x => x.Pack.Slug, StringComparer.Ordinal)
                .ToList();
        }

        private static int Score(FactPack pack, string language, IReadOnlyList<IReadOnlyList<string>> texts)
        {
            var phrases = pack.Topics
                .Where(t => string.Equals(t.Key, language, StringComparison.OrdinalIgnoreCase))
                .SelectMany(t => t.Value);

            var best = 0;
            foreach (var phrase in phrases)
            {
                var needed = TitleMatch.Words(phrase);
                if (needed.Count == 0) continue;
                if (texts.Any(text => needed.All(n => text.Any(w => TitleMatch.Same(n, w)))))
                    best = Math.Max(best, needed.Count);
            }
            return best;
        }

        /// <summary>Every fact the pack can say in the language, most popular first.</summary>
        private static List<string> Usable(FactPack pack, string language) =>
            pack.Facts
                .OrderByDescending(f => f.Sitelinks)
                .ThenBy(f => f.Subject, StringComparer.Ordinal)
                .Select(f => FactStatements.Render(pack, f, language))
                .OfType<string>()
                .Distinct(StringComparer.Ordinal)
                .ToList();

        /// <summary>
        /// Up to <paramref name="count"/> of <paramref name="ranked"/>, drawn from its popularity
        /// thirds in turn — famous, middling, obscure, famous… — each at random. A pack smaller than
        /// the budget is used whole, in a random order.
        /// </summary>
        internal static IEnumerable<string> Draw(IReadOnlyList<string> ranked, int count, Random random)
        {
            if (ranked.Count <= count) return ranked.OrderBy(_ => random.Next()).ToList();

            var third = (int)Math.Ceiling(ranked.Count / 3.0);
            var tiers = Enumerable.Range(0, 3)
                .Select(i => ranked.Skip(i * third).Take(third).OrderBy(_ => random.Next()).ToList())
                .Where(t => t.Count > 0)
                .ToList();

            var drawn = new List<string>(count);
            for (var round = 0; drawn.Count < count; round++)
            {
                var took = false;
                foreach (var tier in tiers)
                {
                    if (round >= tier.Count || drawn.Count >= count) continue;
                    drawn.Add(tier[round]);
                    took = true;
                }
                if (!took) break;
            }
            return drawn;
        }

        private static string Title(FactPack pack, string language) =>
            pack.Title.TryGetValue(language, out var title) ? title
            : pack.Title.TryGetValue("English", out var english) ? english
            : pack.Slug;
    }
}
