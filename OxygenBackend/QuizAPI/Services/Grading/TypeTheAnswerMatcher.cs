using System.Globalization;
using System.Text;
using QuizAPI.Models;

namespace QuizAPI.Services.Grading
{
    /// <summary>
    /// The single source of truth for whether a typed answer is correct.
    ///
    /// Three call sites used to decide this independently — the live grader
    /// (<c>AnswerGradingService</c>, which both singleplayer and multiplayer route through) and the
    /// question preview (<c>TestQuestionService</c>). They had drifted: neither honoured
    /// <see cref="TypeTheAnswerQuestion.AllowPartialMatch"/> at all, despite the builder showing a
    /// switch that promises it. Anything that changes what counts as correct belongs here, so
    /// "test this question" can never disagree with playing it for real.
    ///
    /// Deliberately pure and stateless: no database, no clock, no logging — which is what makes it
    /// cheap to unit-test, and correctness of grading is exactly the thing worth testing.
    ///
    /// See docs/quiz/typed-answer-matching.md.
    /// </summary>
    public static class TypeTheAnswerMatcher
    {
        /// <summary>
        /// Articles stripped from the front of an answer during normalisation. Deliberately short
        /// and only leading — "the Beatles" and "Beatles" are the same answer, but a word like
        /// "the" in the *middle* of an answer is carrying meaning ("Lord of the Rings") and must
        /// survive. Covers the languages currently seeded; add to it as the catalog grows.
        /// </summary>
        private static readonly string[] LeadingArticles =
            { "the", "a", "an", "le", "la", "les", "el", "los", "las", "der", "die", "das", "un", "une" };

        /// <summary>
        /// True when <paramref name="submitted"/> should be accepted for <paramref name="question"/>.
        ///
        /// Order of operations:
        ///   1. **Normalise** both sides (see <see cref="Normalise"/>). Always on, no toggle —
        ///      a player who types "Café" for "Cafe", or a stray double space, has not given a
        ///      wrong answer, and there's no reason to make an author opt into forgiving that.
        ///   2. **Exact match** against the normalised <c>CorrectAnswer</c>, then each
        ///      <c>AcceptableAnswers</c> entry.
        ///   3. Only if <c>AllowPartialMatch</c> is on, **whole-word containment**: the expected
        ///      answer appearing as a complete word (or run of words) inside what the player typed.
        ///   4. **One typo** in a longer answer, unless the question is case-sensitive
        ///      (<see cref="IsOneTypoFrom"/>, docs/adr/0055-one-typo-in-a-longer-answer-is-forgiven.md).
        ///
        /// Empty input is never correct, even under partial match — every string contains the empty
        /// string, so without this guard an empty submission would match everything.
        /// </summary>
        public static bool IsCorrect(TypeTheAnswerQuestion question, string? submitted)
        {
            if (question is null) return false;

            return IsMatch(
                question.CorrectAnswer,
                question.AcceptableAnswers,
                question.IsCaseSensitive,
                question.AllowPartialMatch,
                submitted);
        }

        /// <summary>
        /// The same decision as <see cref="IsCorrect"/>, over plain values instead of a
        /// <see cref="TypeTheAnswerQuestion"/>. This is the core; <see cref="IsCorrect"/> is a thin
        /// adapter over it.
        ///
        /// It exists so that grading text that is <i>not</i> a typed-answer question — an
        /// Associations Guess against a Column or Final solution — goes through exactly the same
        /// normalisation and matching rather than a second implementation that could drift from
        /// this one (the drift this class was created to end). See docs/quiz/associations.md.
        /// </summary>
        public static bool IsMatch(
            string? correct,
            IEnumerable<string>? acceptable,
            bool caseSensitive,
            bool allowPartialMatch,
            string? submitted)
        {
            var answer = Normalise(submitted, caseSensitive);
            if (answer.Length == 0) return false;

            var expectedAnswers = Expected(correct, acceptable, caseSensitive);

            foreach (var expected in expectedAnswers)
            {
                if (string.Equals(expected, answer, StringComparison.Ordinal))
                    return true;
            }

            // "the Eiffel Tower" is accepted when the expected answer is "Eiffel".
            //
            // One-directional on purpose: typing "Eiff" for "Eiffel" stays wrong, because accepting
            // prefixes of the answer would let a player guess a letter at a time.
            if (allowPartialMatch && expectedAnswers.Any(expected => ContainsAsWords(answer, expected)))
                return true;

            // Last, so it can only turn a wrong into a right. A case-sensitive question is about how
            // the answer is written, so it takes no typo.
            return !caseSensitive && expectedAnswers.Any(expected => IsOneTypoFrom(expected, answer));
        }

        /// <summary>The shortest answer a typo is forgiven in: below it, one letter often makes another
        /// answer (Monet/Manet, Iran/Iraq).</summary>
        private const int MinLengthForTypo = 6;

        /// <summary>
        /// Is <paramref name="answer"/> the expected answer with one slip of the keyboard — a letter
        /// wrong, missing, extra, or two neighbours swapped? The whole answer is compared, both sides
        /// already normalised.
        ///
        /// Never for an answer with a digit (1998 is not 1999), for a different first letter (Gambia /
        /// Zambia, affect / effect — and people rarely miss the first key), or in a script without
        /// spaces, where one character is a word.
        /// </summary>
        private static bool IsOneTypoFrom(string expected, string answer)
        {
            if (expected.Length < MinLengthForTypo
                || Math.Abs(expected.Length - answer.Length) > 1
                || expected[0] != answer[0]
                || expected.Any(char.IsDigit)
                || IsSpacelessScript(expected))
                return false;

            // Past the first difference, one of the four slips must explain all that is left.
            var i = 0;
            while (i < expected.Length && i < answer.Length && expected[i] == answer[i]) i++;

            var left = expected.AsSpan(i);
            var typed = answer.AsSpan(i);

            if (left.Length > typed.Length) return left[1..].SequenceEqual(typed);
            if (left.Length < typed.Length) return left.SequenceEqual(typed[1..]);
            if (left.Length == 0) return true;

            return left[1..].SequenceEqual(typed[1..])
                || (left.Length > 1 && left[0] == typed[1] && left[1] == typed[0]
                    && left[2..].SequenceEqual(typed[2..]));
        }

        /// <summary>
        /// Whole-word containment: is <paramref name="expected"/> present in
        /// <paramref name="haystack"/> as a complete word or run of words?
        ///
        /// This replaced a raw <c>string.Contains</c>, which had no notion of word boundaries and
        /// so accepted "concatenate" for "cat", "Bart" for "art" and "13" for "3". With partial
        /// match on, that made short answers guessable by typing a long enough sentence.
        ///
        /// Both inputs are already normalised, so tokens are single-space separated.
        ///
        /// **Scripts without spaces** (Chinese, Japanese, Thai …) normalise to a single token, and
        /// word-boundary matching would be meaningless there — for those, substring containment is
        /// the correct behaviour, so an expected answer written in such a script falls back to it.
        /// That keeps partial match working for those languages at the cost of the
        /// "cat"/"concatenate" problem remaining *within* a token, which is unavoidable without
        /// per-language segmentation. The fallback is gated on the script itself, not on the token
        /// count: gating it on "both sides are one token" made it fire for every single-word
        /// space-delimited answer too, which is exactly the case whole-word matching exists for.
        /// </summary>
        private static bool ContainsAsWords(string haystack, string expected)
        {
            if (expected.Length == 0) return false;

            var expectedTokens = expected.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var haystackTokens = haystack.Split(' ', StringSplitOptions.RemoveEmptyEntries);

            if (expectedTokens.Length == 0) return false;

            // Space-less script: the token split tells us nothing, so fall back to substring.
            if (expectedTokens.Length == 1
                && haystackTokens.Length == 1
                && IsSpacelessScript(expectedTokens[0]))
                return haystackTokens[0].Contains(expectedTokens[0], StringComparison.Ordinal);

            if (expectedTokens.Length > haystackTokens.Length) return false;

            // Contiguous run: "eiffel tower" must appear as adjacent words, so "eiffel is a tower"
            // does not match.
            for (var start = 0; start <= haystackTokens.Length - expectedTokens.Length; start++)
            {
                var matched = true;
                for (var offset = 0; offset < expectedTokens.Length; offset++)
                {
                    if (!string.Equals(haystackTokens[start + offset], expectedTokens[offset], StringComparison.Ordinal))
                    {
                        matched = false;
                        break;
                    }
                }
                if (matched) return true;
            }

            return false;
        }

        /// <summary>
        /// True when the token is written in a script that does not delimit words with spaces, so
        /// splitting on spaces cannot recover word boundaries. Covers Han, kana, Thai, Lao, Khmer
        /// and Myanmar. Korean is deliberately absent — Hangul is space-delimited.
        ///
        /// A single character is enough: a mixed token ("iPhone14の") still can't be segmented on
        /// spaces, so substring is the only workable behaviour for it.
        /// </summary>
        private static bool IsSpacelessScript(string token)
        {
            foreach (var ch in token)
            {
                if (ch is (>= '぀' and <= 'ヿ')   // Hiragana + Katakana
                    or (>= '㐀' and <= '䶿')      // CJK Unified Ideographs Extension A
                    or (>= '一' and <= '鿿')      // CJK Unified Ideographs
                    or (>= '豈' and <= '﫿')      // CJK Compatibility Ideographs
                    or (>= '฀' and <= '໿')      // Thai + Lao
                    or (>= 'ក' and <= '៿')      // Khmer
                    or (>= 'က' and <= '႟'))     // Myanmar
                    return true;
            }

            return false;
        }

        /// <summary>
        /// Reduce an answer to the form comparisons happen on:
        ///
        ///   • trim, and collapse internal whitespace runs to one space
        ///   • strip diacritics — "Café" and "Cafe" are the same answer
        ///   • drop punctuation — "Mother's Day"/"Mothers Day", "U.S.A."/"USA"
        ///   • lower-case, unless the question is case-sensitive
        ///   • drop a single leading article
        ///
        /// Case sensitivity is honoured throughout: a case-sensitive question still normalises
        /// spacing, accents and punctuation (none of which are what "case-sensitive" means) but
        /// keeps the case. Article stripping stays case-insensitive so "The Beatles" is handled on
        /// a case-sensitive question too.
        ///
        /// Everything here is a formatting concern, which is why it is unconditional. Deciding
        /// whether an answer is *close enough* — typos — is a different question, asked after this
        /// (<see cref="IsOneTypoFrom"/>).
        /// </summary>
        private static string Normalise(string? value, bool caseSensitive)
        {
            if (string.IsNullOrWhiteSpace(value)) return string.Empty;

            // FormD splits "é" into "e" + combining accent, so the accents can be dropped by
            // category and the base letters kept.
            var decomposed = value.Trim().Normalize(NormalizationForm.FormD);

            var builder = new StringBuilder(decomposed.Length);
            var lastWasSpace = false;

            foreach (var ch in decomposed)
            {
                if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark)
                    continue; // a stripped accent

                if (char.IsWhiteSpace(ch))
                {
                    // Collapse runs, and never lead with a space.
                    if (!lastWasSpace && builder.Length > 0) builder.Append(' ');
                    lastWasSpace = true;
                    continue;
                }

                // Punctuation and symbols are dropped rather than turned into spaces, so "U.S.A."
                // becomes "usa" rather than "u s a".
                if (char.IsPunctuation(ch) || char.IsSymbol(ch))
                    continue;

                builder.Append(caseSensitive ? ch : char.ToLowerInvariant(ch));
                lastWasSpace = false;
            }

            var normalised = builder.ToString().Trim().Normalize(NormalizationForm.FormC);
            return StripLeadingArticle(normalised);
        }

        private static string StripLeadingArticle(string value)
        {
            var firstSpace = value.IndexOf(' ');
            if (firstSpace <= 0) return value; // one word — never strip it to nothing

            var firstWord = value[..firstSpace];
            foreach (var article in LeadingArticles)
            {
                if (string.Equals(firstWord, article, StringComparison.OrdinalIgnoreCase))
                    return value[(firstSpace + 1)..];
            }

            return value;
        }

        /// <summary>
        /// The accepted answers, normalised, with blanks dropped. An empty alternative would match
        /// everything under partial match, and authors do leave empty rows behind in the builder's
        /// "other accepted answers" list.
        /// </summary>
        private static List<string> Expected(string? correct, IEnumerable<string>? acceptable, bool caseSensitive)
        {
            var results = new List<string>();

            var primary = Normalise(correct, caseSensitive);
            if (primary.Length > 0) results.Add(primary);

            if (acceptable is null) return results;

            foreach (var alternative in acceptable)
            {
                var normalised = Normalise(alternative, caseSensitive);
                if (normalised.Length > 0) results.Add(normalised);
            }

            return results;
        }
    }
}
