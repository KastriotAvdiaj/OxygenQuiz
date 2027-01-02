using System.Text;
using QuizAPI.ManyToManyTables;
// QuestionType lives in QuizAPI.Models, not QuizAPI.Models.Questions — the file sits under
// Models/Questions/ but the namespace doesn't follow the folder.
using QuizAPI.Models;

namespace QuizAPI.Services.Ai
{
    /// <summary>
    /// Builds the quiz-generation prompt — the only one in the codebase. It replaced the TS
    /// <c>buildPrompt</c> in slice 2.1; the copy-paste path fetches it from
    /// <c>POST /api/quiz/ai-prompt</c>, so both AI paths send the same instructions
    /// (docs/quiz/ai-quiz-generation-flow.md §9, gap 2).
    ///
    /// <para><b>Rules that are not negotiable</b> (docs/quiz/ai-quiz-creation-plan.md §5):</para>
    /// <list type="bullet">
    ///   <item>The prompt never contains an entity id. Names only, and only names that exist.</item>
    ///   <item>Individual <b>questions</b> never carry a category or language — they inherit the
    ///     quiz's. The model may suggest the <b>quiz's</b> category and language when asked, and
    ///     a human confirms both before anything is saved. See the note below.</item>
    ///   <item>The word "json" appears deliberately: JSON mode refuses the request
    ///     without it.</item>
    /// </list>
    ///
    /// <para><b>On quiz-level suggestions.</b> The original design said the model outputs no
    /// category or language at all. That rule existed to stop the AI determining a question's
    /// classification, and that still holds — questions inherit, always. What changed is that a
    /// human's "choice" of the quiz's category can be made by confirming a pre-filled value in
    /// the review step rather than by filling a dropdown before generating. The safety property
    /// is unchanged: the model picks from names we supply, an unmatched name is discarded, no
    /// entity is ever created, and nothing persists without review.</para>
    ///
    /// <para>Rules are numbered programmatically. They used to be hand-numbered, which meant an
    /// optional rule in the middle silently renumbered everything after it.</para>
    /// </summary>
    public sealed class AiPromptBuilder
    {
        public const int MinTimeLimit = 5;
        public const int MaxTimeLimit = 300;
        public const int MaxTitleLength = 80;

        /// <summary>
        /// "Name the subject" had a vocabulary quiz titled with every word it tested (2026-12-22):
        /// a list nobody reads on a card, and the answers told before the first question.
        /// </summary>
        private static readonly string TitleRule =
            $"\"title\": a short title for the quiz, usually 2 to 6 words and never more than {MaxTitleLength} characters. "
            + "Name the theme the questions share, as a book chapter would, and don't pad it with the word \"Quiz\". "
            + "NEVER list the items the questions are about: a quiz on the words canonized, imperative, deplored and accord is \"Advanced English Vocabulary\", not \"Vocabulary: Canonized, Imperative, Deplored, Accord\". "
            + "Players read the title before they start, so it must not contain an answer. "
            + "Write it in the same language as the questions.";

        /// <summary>
        /// Source mode only. Read by <c>parse-ai-output.ts</c>, which drops a question whose quote
        /// is not in the material — see docs/quiz/ai-question-accuracy-plan.md.
        /// </summary>
        public const string SourceQuoteField = "sourceQuote";

        /// <summary>
        /// The "why" a player reads after answering. Asked for in both modes; optional on the way
        /// back in, and the author can edit or delete it in review (docs/quiz/question-explanations.md).
        /// </summary>
        public const string ExplanationField = "explanation";

        /// <summary>
        /// With "Add images" on: a short search phrase for the questions a picture helps, which the
        /// browser runs against Wikimedia Commons (then Pexels) through our import — the model
        /// never supplies a URL or a file (ADR 0003 for media; docs/media/media-pipeline.md).
        /// </summary>
        public const string ImageQueryField = "imageQuery";

        /// <summary>How many questions may ask for an image, at most. Each one is an import and
        /// counts towards the hourly upload limit; a quiz of pictures isn't what the switch is for.</summary>
        public const int MaxImageQueries = 10;

        /// <summary>The longest query we ask for; <c>parse-ai-output.ts</c> drops longer ones.</summary>
        public const int ImageQueryMaxLength = 80;

        /// <summary>
        /// What we ask for, well under the stored cap (<c>QuestionExplanation.MaxLength</c>): a
        /// player reads it in the seconds before the next question, and every character is an
        /// output token on a 15-question reply.
        /// </summary>
        public const int ExplanationTargetLength = 250;

        /// <summary>
        /// The only per-question time limits the app can render.
        ///
        /// <para>Mirrors <c>TIME_LIMIT_OPTIONS</c> in the frontend's
        /// <c>Create-Quiz-Form/constants.ts</c>, and is sent to the model as an enum for the same
        /// reason category, language, difficulty and point system are: the client has a fixed
        /// dropdown for it, so a value outside this set has nowhere to render. Asking for "an
        /// integer between 5 and 300" instead — which this did — meant a fully obedient model
        /// could answer 22 and leave the author staring at an empty select that was silently
        /// holding 22.</para>
        ///
        /// <para><see cref="MinTimeLimit"/> and <see cref="MaxTimeLimit"/> remain the outer bounds
        /// for anything that arrives by another door (data transfer, direct API); this is the
        /// narrower set we actually ask for.</para>
        /// </summary>
        public static readonly int[] AllowedTimeLimits =
            { 5, 10, 15, 20, 30, 45, 60, 90, 120 };

        /// <summary>
        /// Per-type field requirements, keyed by the exact string the model must emit.
        ///
        /// <c>allowPartialMatch</c> is deliberately absent: it is a grading rule the quiz author
        /// owns, not a property of the question's content. Asked without guidance the model set
        /// it arbitrarily, which silently made typed answers guessable. See
        /// docs/quiz/typed-answer-matching.md.
        /// </summary>
        private static readonly IReadOnlyDictionary<string, string> TypeSpecs =
            new Dictionary<string, string>(StringComparer.Ordinal)
            {
                [nameof(QuestionType.MultipleChoice)] =
                    """
                      - "MultipleChoice" also requires:
                          "answerOptions": array of 2 to 4 objects, each { "text": string, "isCorrect": boolean }
                          "allowMultipleSelections": boolean (true only if more than one option is correct)
                        At least one option MUST have "isCorrect": true.
                    """,
                [nameof(QuestionType.TrueFalse)] =
                    """
                      - "TrueFalse" also requires:
                          "correctAnswer": boolean (true or false, not a string)
                    """,
                [nameof(QuestionType.TypeTheAnswer)] =
                    """
                      - "TypeTheAnswer" also requires:
                          "correctAnswer": string (the canonical answer, kept short — a word or short phrase)
                          "acceptableAnswers": array of strings (other spellings/synonyms you would accept; may be empty)
                          "isCaseSensitive": boolean (almost always false)
                    """,
            };

        /// <summary>
        /// Every type the model may be asked for. Derived from <see cref="TypeSpecs"/> rather
        /// than listed again, so adding a question type cannot leave the two out of step —
        /// a type with no spec would otherwise be requested and then not explained.
        /// </summary>
        public static readonly IReadOnlySet<string> SupportedTypes =
            TypeSpecs.Keys.ToHashSet(StringComparer.Ordinal);

        public string Build(AiGenerationRequest request)
        {
            var askForCategory = request.CategoryNames.Count > 0;
            // Only ask the model to choose a language when the user hasn't. An explicit choice
            // is an instruction; asking anyway would invite it to overrule them.
            var askForLanguage = string.IsNullOrWhiteSpace(request.LanguageName)
                                 && request.LanguageNames.Count > 0;

            // Three shapes, two prompts. A grounded Topic request (an article was found for the
            // topic — docs/quiz/ai-quiz-generation-flow.md §2e) is written exactly like Source
            // mode: from the material only, with a verbatim quote per question, so the parser's
            // quote check works on it. Only the opening differs, because the author asked about a
            // subject and the article may cover more than that.
            var grounding = request.Mode == AiGenerationMode.Topic ? request.Grounding : null;
            var isTopic = request.Mode == AiGenerationMode.Topic && grounding is null;
            var material = grounding?.Text ?? request.SourceText;

            // Table facts after the article(s) (docs/quiz/table-facts.md) — named in the opening so
            // the model knows the "[F1]" lines are part of the material.
            var factPages = grounding is { FactCount: > 0 }
                ? string.Join(", ", grounding.FactSources.Select(f => $"\"{f.Title}\""))
                : "";
            var andFacts = grounding is { FactCount: > 0, IsFactsOnly: false }
                ? $", followed by {grounding.FactCount} rows from the tables of the Wikipedia page {factPages}, each on a line starting with a marker such as \"[F1]\""
                : "";

            var sb = new StringBuilder();
            sb.AppendLine(isTopic
                ? $"You are a quiz-generation engine. Produce EXACTLY {request.QuestionCount} quiz question(s) about the SUBJECT given at the end of this message."
                : grounding is { IsFactsOnly: true }
                    // No article fitted, and the topic has a list article: its rows are the material.
                    ? $"You are a quiz-generation engine. The author asked for a quiz about \"{request.Topic?.Trim()}\". Read the SOURCE MATERIAL at the end of this message — {grounding.FactCount} rows from the tables of the Wikipedia page {factPages}, one per line, each starting with a marker such as \"[F1]\" — and produce EXACTLY {request.QuestionCount} quiz question(s) for that quiz based ONLY on it."
                : grounding is { IsCompound: true }
                    // A broad topic (§2f): excerpts of several articles in one text. Still "based ONLY
                    // on it" with a quote per question, so nothing downstream tells it from one article.
                    ? $"You are a quiz-generation engine. The author asked for a quiz about \"{request.Topic?.Trim()}\". Read the SOURCE MATERIAL at the end of this message — excerpts from {grounding.Parts.Count} {SourceName(grounding.Provider)} articles, each under a marker line such as \"[S1] Title\"{andFacts} — and produce EXACTLY {request.QuestionCount} quiz question(s) for that quiz based ONLY on it."
                : grounding is not null
                    ? $"You are a quiz-generation engine. The author asked for a quiz about \"{request.Topic?.Trim()}\". Read the SOURCE MATERIAL at the end of this message — the opening of the {SourceName(grounding.Provider)} article \"{grounding.Title}\"{(grounding.WikidataFacts > 0 ? ", followed by facts about the same subject from Wikidata" : "")}{andFacts} — and produce EXACTLY {request.QuestionCount} quiz question(s) about that subject based ONLY on it."
                    : $"You are a quiz-generation engine. Read the SOURCE MATERIAL at the end of this message and produce EXACTLY {request.QuestionCount} quiz question(s) based ONLY on it.");
            sb.AppendLine();
            sb.AppendLine("OUTPUT RULES — follow these precisely:");
            sb.AppendLine();

            var rules = BuildRules(request, askForCategory, askForLanguage, isTopic);
            for (var i = 0; i < rules.Count; i++)
            {
                sb.AppendLine($"{i + 1}. {rules[i]}");
                sb.AppendLine();
            }

            sb.AppendLine(isTopic ? "SUBJECT:" : "SOURCE MATERIAL:");
            sb.AppendLine("\"\"\"");
            sb.AppendLine(((isTopic ? request.Topic : material) ?? string.Empty).Trim());
            sb.Append("\"\"\"");

            return sb.ToString();
        }

        private static List<string> BuildRules(
            AiGenerationRequest r, bool askForCategory, bool askForLanguage, bool isTopic)
        {
            var typeList = Quoted(r.AllowedTypes);
            var difficultyList = Quoted(r.DifficultyNames);
            var categoryList = Quoted(r.CategoryNames);
            var languageList = Quoted(r.LanguageNames);
            var pointSystems = Quoted(Enum.GetNames<PointSystem>());

            var rules = new List<string>
            {
                "Respond with a SINGLE json object and NOTHING else. No explanation, no commentary, no markdown code fences.",
                "The object must have exactly this shape:\n\n" + ShapeBlock(
                    typeList, difficultyList, pointSystems, categoryList, languageList,
                    askForCategory, askForLanguage, askForQuote: !isTopic, askForImages: r.AddImages),
                TitleRule,
            };

            if (askForCategory)
            {
                rules.Add(
                    $"\"category\" MUST be exactly one of: {categoryList}. Pick the closest fit. "
                    + "If none of them fits, use null — do NOT invent a category name.");
            }

            if (askForLanguage)
            {
                rules.Add(
                    $"\"language\" MUST be exactly one of: {languageList}. Pick the language the "
                    + (isTopic ? "SUBJECT is written in" : "SOURCE MATERIAL is written in")
                    + ", and write every question in that same language. If you can't tell, use null.");
            }

            rules.Add("Depending on \"type\", each question needs these ADDITIONAL fields:\n"
                      + string.Join(Environment.NewLine, r.AllowedTypes.Where(TypeSpecs.ContainsKey).Select(t => TypeSpecs[t])));

            rules.Add($"\"difficulty\" MUST be exactly one of: {difficultyList}. Do not invent difficulty names, do not translate them, do not use any other value.");

            if (!string.IsNullOrWhiteSpace(r.TargetDifficulty))
            {
                // The author's slider. Without it nothing said how hard to make the quiz, each
                // question's rating was the model's whim, and the quiz's own label came from
                // nowhere. The anchors are what make a name mean something: "Hard" alone is
                // relative to nothing, and a model left to it calls a capital-city question hard.
                var target = r.TargetDifficulty.Trim();
                rules.Add(
                    $"The difficulty names above are listed from EASIEST to HARDEST. The author asked for a quiz at the \"{target}\" level. "
                    + $"Write the questions FOR that level: most of them should truly be \"{target}\", a few may sit one level either side so the quiz has some range, and none further away than that. "
                    + "Judge a level by who could answer: the easiest is what most adults know without having studied the subject; the hardest is what only someone who has studied or followed the subject closely would know — a detail, an exact figure, a less famous name, a comparison that has to be worked out; the levels in between are even steps from one to the other. "
                    + "Make a question harder by asking for deeper or less widely known knowledge and by making every wrong option plausible — never by wording it obscurely or asking about trivia nobody could be expected to know. "
                    + "Then rate each question honestly by what it actually asks, not by the level that was requested.");
            }

            rules.Add("Do NOT put a category or a language on an individual question. Those are quiz-level fields only, and any you add to a question will be ignored.");

            rules.Add($"\"timeLimitInSeconds\" MUST be exactly one of these numbers: {string.Join(", ", AllowedTimeLimits)}. Do not use any other number, and do not write it as a string.");

            // "A short time limit" for easy questions is what this said until 2026-11-15, and the
            // model took it at its word: 10–15 seconds on nearly everything, including four-option
            // questions a player could barely finish reading. The time is for reading first, then
            // for thinking; the parser holds the same floor (`readingFloorSeconds`).
            rules.Add("Scale \"pointSystem\" with how hard the question is, so the quiz ramps up: easier recall questions should be \"Standard\", harder reasoning or synthesis questions \"Double\" or \"Quadruple\".");
            rules.Add("\"timeLimitInSeconds\" must leave time to READ the question and every option, and then to think. "
                      + "Use 20 or 30 for an ordinary question, 45 or more when the question or its options are long or the answer has to be worked out or typed. "
                      + "Use 10 or 15 ONLY for a short, simple true/false statement. "
                      + "Never 5, unless the author's additional instructions ask for a speed quiz. When unsure, give more time rather than less.");

            // Language instruction, when the user already made the choice for us.
            if (!askForLanguage && !string.IsNullOrWhiteSpace(r.LanguageName))
            {
                rules.Add($"Write every question and every answer in {r.LanguageName.Trim()}. This applies to the question text, the options, and the accepted answers.");
            }
            else if (!askForLanguage && !isTopic)
            {
                rules.Add("Write every question in the SAME LANGUAGE as the source material.");
            }

            rules.Add(isTopic
                // Topic mode has no source to ground it, so the model is recalling facts and the
                // characteristic failure is a confident wrong answer. This bounds the problem; the
                // human review step is what actually solves it. See plan §8.
                ? "Ask only about well-established, verifiable facts that a reference work would agree on. Do NOT write questions about recent events, current office-holders, current prices or statistics, records, or anything phrased as \"the latest\" or \"the most recent\" — your knowledge has a cutoff and those answers go stale. Prefer durable knowledge. If you are not confident an answer is correct, ask a different question instead."
                : "Base every question strictly on the source material. Do not invent facts that are not present in it. Make sure the answer you mark as correct is actually correct according to the source.");

            if (r.Mode == AiGenerationMode.Topic && r.Grounding is { IsCompound: true } compound)
            {
                // Without this a model writes most of the quiz from the first article it reads,
                // and "General knowledge" becomes a quiz about the Solar System.
                var perArticle = Math.Max(2, (int)Math.Ceiling((double)r.QuestionCount / compound.Parts.Count) + 1);
                rules.Add(
                    $"The SOURCE MATERIAL is {compound.Parts.Count} separate articles. Spread the questions across them: use as many different articles as you can, and take at most {perArticle} question(s) from any one article. "
                    + "Each question must stand on its own and be answerable from ONE article. "
                    + "The marker lines (\"[S1] Title\") only show where an article starts — never mention the markers or the articles in a question, an option or an explanation, and never copy a marker line as a quote. "
                    + "The \"title\" names the quiz the author asked for, not one of the articles.");
            }

            if (r.Mode == AiGenerationMode.Topic && r.Grounding is { FactCount: > 0 } withFacts)
            {
                // Table facts (docs/quiz/table-facts.md). Each row is a record of "Column: value"
                // pairs: the model's job is the wording. It must not "correct" a year or a score from
                // memory, and one row should not become three near-identical questions.
                rules.Add(
                    (withFacts.IsFactsOnly
                        ? "The SOURCE MATERIAL is rows of a table, one per line, written as \"Column: value\" pairs. Base each question on ONE row and use a different row for every question. "
                        : "The lines that start with a marker such as \"[F1]\" are rows of a table, one per line, written as \"Column: value\" pairs. A question may be based on one of them or on the article text. Use each row for at most one question. ")
                    + "Read a row as a whole: its values belong together (the year with that winner, the date with that name). Keep every name, number, score and date exactly as the row states it — never change one from your own knowledge, and never combine values from different rows. "
                    + "The heading lines (\"Table from …:\") and the markers only organise the material — never mention them or the word \"table\" or \"row\", and never copy a heading or a marker into a question, an option, an explanation or a quote. "
                    + "When a row proves the answer, its \"" + SourceQuoteField + "\" is a part of that row copied exactly, without the marker.");
            }

            if (!isTopic)
            {
                // The one check that catches an invented *fact* rather than a malformed question:
                // parse-ai-output.ts drops any question whose quote is not in the material. The
                // quote stays in the source's language even when the questions are translated —
                // a translated "quote" can't be found, and would be dropped as invented.
                rules.Add(
                    $"\"{SourceQuoteField}\": copy, word for word, the sentence from the SOURCE MATERIAL that proves the correct answer. "
                    + "Copy it exactly as it appears there, in the language it is written in, even if the questions are in a different language. "
                    + "Do not paraphrase, shorten or translate it. If no single sentence in the material proves the answer, do not ask that question.");
            }

            // Writing the justification also makes a weaker model check its own key: an answer it
            // can't explain is one it is more likely to have wrong. The explanation is shown to
            // players only after they answer, so it may state the answer outright.
            rules.Add(
                $"\"{ExplanationField}\": one or two sentences, at most {ExplanationTargetLength} characters, saying WHY the correct answer is correct — the fact or reasoning behind it, not a restatement of the question. "
                + "Write it in the same language as the question. "
                + (isTopic
                    ? "Only state facts you are confident of."
                    // Players never see the material, so "according to the text" explains nothing
                    // to them. The 2026-10-29 grounded eval run found it in about ten rows, in both
                    // languages ("sipas materialit", "the result section confirms").
                    : "Use only facts from the SOURCE MATERIAL, but state the fact itself: players never see the material, so never refer to it — no \"the text says\", \"according to the source\", \"the article\" or \"the material\", in any language."));

            // Structural mistakes weaker models make often and reviewers miss easily. Each one is
            // also checked in code (question-checks.ts) — this rule lowers how many get dropped,
            // it is not what catches them. The exception is the real-distractor sentence: the
            // Phase 0 baseline found invented Albanian distractors ("Marrëzë", "Petëqengë") that
            // no code check can see; Phase 3's verifier is meant to flag them
            // (docs/quiz/ai-question-accuracy-plan.md).
            //
            // The ranking and clue sentences came from a 2026-12-02 quiz. "The second-largest city
            // in Germany" never said by what: city proper or metro area, which give different
            // answers. And "the capital of a Nordic island country", with Oslo, Helsinki and
            // Copenhagen as the wrong options, was answered by the clue alone. Neither breaks the
            // existing "only defensible answer" rule as the model reads it, so each needs its own sentence.
            rules.Add(
                "Every question must be unambiguous: whatever you mark correct must be the only defensible answer. "
                + "Wrong options must be clearly wrong, not partly true or true under another reading. "
                + "When a question asks for the largest, smallest, longest, oldest, first, most or any other ranking, say what is measured (population, area, length, founding date) and what is counted (the city proper or its metropolitan area), so the ranking has only one reading. "
                + "Every clue in the question must fit every option, not only the correct one: a clue that rules out the wrong options gives the answer away. "
                + "\"The capital of a Nordic island country\" with Oslo, Helsinki and Copenhagen as the wrong options is answered by the clue alone. Pick wrong options the clue also fits, or leave that clue out. "
                + "Every wrong option must still be a real, correctly spelled term of the same kind as the answer (another real dish, another real writer, another real year) — never an invented or nonsense word, which makes the question trivial. "
                + "All options must be different from each other. "
                + "Never write the answer, or an obvious hint to it, in the question text. "
                + "Avoid \"all of the above\", \"none of the above\" and questions phrased with NOT or EXCEPT.");

            // Everything above says what makes a question VALID; until 2027-01-02 nothing said what makes a
            // quiz worth playing, and the model wrote ten textbook definitions. Each part answers a habit
            // seen in real output. The examples carry most of the weight, so they are labelled as style:
            // a model copies an example's subject if it is allowed to. Measured before and after in
            // docs/quiz/ai-question-accuracy-plan.md, "The quality rule".
            rules.Add(
                "Correct is not enough: the quiz must be interesting to play. "
                + "Cover different parts of the subject, never ask about the same fact twice, and vary what you ask for (who, where, why, how, which came first, what happened next) so that the questions do not all start the same way. "
                + "Prefer a fact that surprises, or one a player can reason towards, over a dictionary definition or a bare date. "
                + "Keep each question to one short sentence, with no background the player does not need. "
                + "Order the questions from easiest to hardest. "
                + $"The \"{ExplanationField}\" should tell the player one thing the question and its answer did not already say. "
                + "Two examples of the difference — copy the style, never the subject: "
                + "instead of \"In which year was the Hollywood Sign put up?\" ask \"What did the Hollywood Sign say when it was first put up in 1923?\" (HOLLYWOODLAND; explanation: it advertised a new housing development, and the last four letters were taken down in 1949); "
                + "instead of \"What is the Eiffel Tower made of?\" ask \"What use saved the Eiffel Tower from being taken down in 1909?\" (as a radio antenna; explanation: its permit was only for 20 years). "
                + (isTopic
                    ? "Interesting never outranks correct: if you are not sure a surprising fact is true, ask a plainer question."
                    : "Interesting never outranks the SOURCE MATERIAL: choose the most interesting facts it contains, and add none of your own."));

            // The app shows question and answer text exactly as written: no LaTeX, no Markdown.
            // Models asked for maths reach for one of two things that need a renderer — LaTeX
            // ("$\\frac{a}{b}$") or calculator notation ("sqrt(b^2 - 4ac)") — and players then read
            // the markup. Asking for the symbols themselves needs nothing on our side.
            rules.Add(
                "All text is shown to players exactly as you write it, as plain text. "
                + "Do NOT use LaTeX, Markdown, HTML or code-style notation anywhere: no $...$, no backslash commands such as \\frac or \\sqrt, no ^ or _ for powers and indices, no sqrt( ), no asterisks for emphasis or multiplication. "
                + "Write mathematics and science with real Unicode characters, the way a textbook prints it: √(b² − 4ac), x², H₂O, ½, ×, ÷, ±, ≤, ≥, ≠, π, °. "
                + "Use a slash with brackets for a fraction that has no single character: (a + b)/(2c).");

            if (r.AddImages)
            {
                // The model proposes, the code decides: a phrase to search for, which our code runs
                // against licensed sources and checks like an upload. Never a link — a model's URL
                // is unverified, often invented, and nothing we could store or credit.
                //
                // A picture belongs to a *picture question* — one the player answers by looking —
                // and to nothing else. Until 2026-11-14 the rule asked for a picture "where one
                // helps" and, from that morning, to name one whenever a question was "about a
                // particular thing that can be seen". The model did exactly that: "Which planet is
                // closest to the Sun?" came back with a labelled picture of Mercury, and a statement
                // about Marie Curie with her portrait. One gives the answer away, the other is
                // decoration. So the rule now defines the question, with both mistakes as examples,
                // and the parser drops a picture whose subject the question already names
                // (`pictureIsNamedInQuestion` in parse-ai-output.ts).
                rules.Add(
                    $"\"{ImageQueryField}\" marks a PICTURE QUESTION: one the player answers by looking at the picture — \"Which planet is shown here?\", \"Which country's flag is this?\", \"Who is this scientist?\", \"In which city does this building stand?\". "
                    + "Write such a question so that it points at the picture (\"this\", \"shown here\", said in the quiz's language) and does NOT name what the picture shows: the picture says that, the text must not. "
                    + $"Its {ImageQueryField} names the thing shown: a short English search phrase (at most {ImageQueryMaxLength} characters) naming the exact subject as it would be titled on Wikimedia Commons, e.g. \"Flag of Kosovo\", \"Mona Lisa\", \"Eiffel Tower\". "
                    + "Never a URL, a file name or a description of a picture. "
                    + "A picture is never decoration, and it must not give the answer away to a question that does not ask about it. "
                    + $"Do NOT put {ImageQueryField} on a question that names its own subject or that can be answered without looking: \"Which planet is closest to the Sun?\" with a picture of Mercury hands over the answer, and \"Marie Curie was the first woman to win a Nobel Prize.\" with her portrait shows nothing the player needs — both are wrong. Rewrite such a question around the picture, or leave {ImageQueryField} out. "
                    // "What is this?" ten times over is a flash-card deck; a second step makes the same
                    // picture a question worth asking.
                    + "Do not make every picture question \"what is this?\": in about half of them, ask something the player can only answer after recognising the picture — \"Which of these films did this man direct?\", \"In which country was this dish invented?\". The same rules apply: the text does not name what is shown. "
                    // Not a quota: a quiz about grammar has nothing to recognise and gets none.
                    + $"The author switched pictures on, so where the material has things recognisable by sight — a place, a person, an animal, a flag, an artwork, an object — write some of the questions as picture questions, at most {MaxImageQueries}. Write none when nothing in the material can be recognised by sight.");
            }

            if (!string.IsNullOrWhiteSpace(r.ExtraInstructions))
                rules.Add($"Additional instructions from the user: {r.ExtraInstructions.Trim()}");

            return rules;
        }

        private static string ShapeBlock(
            string typeList, string difficultyList, string pointSystems,
            string categoryList, string languageList, bool askForCategory, bool askForLanguage,
            bool askForQuote, bool askForImages = false)
        {
            var sb = new StringBuilder();
            sb.AppendLine("{");
            sb.AppendLine("  \"title\": string,");
            if (askForCategory) sb.AppendLine($"  \"category\": {categoryList} | null,");
            if (askForLanguage) sb.AppendLine($"  \"language\": {languageList} | null,");
            sb.AppendLine("  \"questions\": [");
            sb.AppendLine("    {");
            var fields = new List<string>
            {
                $"\"type\": {typeList}",
                "\"text\": string",
                $"\"difficulty\": {difficultyList}",
                $"\"pointSystem\": {pointSystems}",
                $"\"timeLimitInSeconds\": {string.Join(" | ", AllowedTimeLimits)}",
                $"\"{ExplanationField}\": string",
            };
            if (askForQuote) fields.Add($"\"{SourceQuoteField}\": string");
            if (askForImages) fields.Add($"\"{ImageQueryField}\": string (optional — see the rule below)");
            sb.AppendLine(string.Join(",\n", fields.Select(f => "      " + f)));
            sb.AppendLine("    }");
            sb.AppendLine("  ]");
            sb.Append('}');
            return sb.ToString();
        }

        /// <summary>How a source tier is named to the model. The provider id is for logs; this is prose.</summary>
        private static string SourceName(string provider) => provider.ToLowerInvariant() switch
        {
            "wikipedia" => "Wikipedia",
            Sources.MicrosoftLearnSourceProvider.ProviderName => "Microsoft Learn",
            Sources.GroundedSource.FactsProvider => "Wikipedia",
            _ => provider,
        };

        private static string Quoted(IEnumerable<string> values) =>
            string.Join(" | ", values.Select(v => $"\"{v}\""));
    }
}
