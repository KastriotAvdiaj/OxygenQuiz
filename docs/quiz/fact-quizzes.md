# Fact quizzes — questions built from Wikidata facts, no model

> **Status: built 2026-11-01, live since the merge of 2026-11-07 — for Admins, SuperAdmins and
> Teachers only since 2026-11-08** (`RoleRules.AiRoles` on `FactQuizController`; the routes behind
> `RequireAi`). Two packs hold 64 facts between them, so every quiz from a pack is much the same
> quiz: not worth offering every player, and briefly it was the card players saw in place of AI.
> Reopen it to players once the packs are many and large enough that two quizzes on one pack
> differ (known-issues, "Fact quizzes"). **Since 2026-12-09 packs also ground AI generation** — a topic
> that reaches a pack gets a sample of its facts as source material
> ([`fact-grounding.md`](./fact-grounding.md), [ADR 0051](../adr/0051-fact-packs-ground-generation-and-code-picks-the-facts.md)) —
> and come from more than Wikidata ([`../data/fact-sources.md`](../data/fact-sources.md)). Eight
> packs: the two below, five leagues' champions (English, offered here) and World Cup finals (a
> record pack, grounding only). Folds in and replaces the proposal
> `proposals/wikidata-fact-questions.md` (written 2026-10-30, measured against the live Wikidata
> Query Service). The decision to build packs offline and commit them is
> [ADR 0040](../adr/0040-fact-packs-are-built-offline-and-committed.md).

An author picks a **fact pack** — *Capitals of Europe*, *Peaks of Albania* — a language and how
many questions, and gets a quiz in which every answer is a fact from Wikidata and every wrong
option comes from the same pack. No model writes, checks or phrases anything, so it costs no
daily generation and can't invent an answer. It reaches the author the way a generated quiz
does: the same parser, the same review, the same save.

| Piece | Where |
|---|---|
| Pack files (query, gates, templates, facts) | [`OxygenBackend/QuizAPI/FactPacks/*.json`](../../OxygenBackend/QuizAPI/FactPacks/) |
| Build script (source → facts) | [`scripts/facts/build.mjs`](../../scripts/facts/build.mjs), `npm run facts:build -- <slug>` or `-- --all`; one adapter per source in [`scripts/facts/sources/`](../../scripts/facts/sources/) (`wikidata`, `openfootball`) |
| Catalogue, builder | [`Services/Facts/FactPackCatalog.cs`](../../OxygenBackend/QuizAPI/Services/Facts/FactPackCatalog.cs), [`FactQuizBuilder.cs`](../../OxygenBackend/QuizAPI/Services/Facts/FactQuizBuilder.cs) |
| Endpoints | `GET /api/quiz/fact-packs`, `POST /api/quiz/fact-quiz` — [`FactQuizController.cs`](../../OxygenBackend/QuizAPI/Controllers/Quizzes/FactQuizController.cs) |
| Page | `…/create-quiz/ai/facts` (admin), `…/create/ai/facts` (user) — `AI-Quiz/fact-quiz.tsx`, `fact-quiz-view.tsx` |
| Entry | The create-quiz dialog's third step, *What should the AI work from?* → **From a set of facts** |

## Why a quiz can't query Wikidata while it is being made

Measured 2026-10-30 against the query service:

| Finding | Measured |
|---|---|
| The service throttles | One server was limited to **1 request a minute**, "created during active wdqs outage"; the Wikidata API answered 429 |
| Queries are slow | 0.5–3 s for a simple one; **29–46 s** walking the class tree; a three-way union **timed out** at 60 s |
| Classes are inconsistent | "Cities in Kosovo" by class finds **2** — the rest are modelled as other classes |
| Occupations are noisy | The most-linked "Albanian writer" is **Mother Teresa**; an actress's "notable work" is a sitcom |
| Citizenship is anachronistic | Rilindja writers were Ottoman subjects, so "citizen of Albania" misses Naim Frashëri |
| Values conflict | Lake Shkodër has two areas, **530** and **26,535** |
| Albanian labels are uneven | 48 of 49 European capitals (Oslo had none); mixed forms — *Parisi*, *Madridi* definite; *Romë*, *Londër* not |
| Aliases carry junk | Kosovo's include *XK*, *KOS* and 🇽🇰; Belgrade's include *Београд* |
| Albanian depth is uneven | Literature: **9** usable author–work pairs. Geography: good — peaks with heights and Albanian names |

So the query runs **offline**, a person reads what it returned, and the app reads a file. And
Wikidata is a general-knowledge source with patchy Albanian depth — Albanian literature belongs
to Albanian Wikipedia and Wikisource, not here.

## A pack is a reviewed definition plus the facts it returned

```jsonc
{
  "slug": "capitals-of-europe",
  "title": { "English": "Capitals of Europe", "Albanian": "Kryeqytetet e Evropës" },
  "editorialNote": "Every sovereign state Wikidata places in Europe, Kosovo included. …",
  "kind": "entity",                    // or "quantity" (a number: an elevation)
  "query": "SELECT ?item ?value ?sitelinks WHERE { … }",
  "minSitelinks": 0,
  "labelOverrides": { "Q585": { "Albanian": "Oslo" } },
  "templates": { "English": { "plain": "What is the capital of {subject}?", … }, "Albanian": { … } },
  "builtAt": "2026-11-01",             // written by the build script
  "facts": [ … ]                       // written by the build script
}
```

Everything above `builtAt` is written by hand and reviewed like code; `builtAt` and `facts` are
written by the build script and reviewed as a diff.

**Fields added 2026-12-09** (all optional; a pack without them reads as before):

| Field | Meaning |
|---|---|
| `source` | The adapter that builds it: `wikidata` (default) or `openfootball` — [`../data/fact-sources.md`](../data/fact-sources.md) |
| `sourceUrl` | A non-Wikidata pack's dataset — what the review links to, the attribution (Wikidata packs link their query) |
| `licence` | The source's licence, as its terms state it. Every shipped pack is CC0 |
| `topics` | Per language, the phrases that send a typed topic to the pack when generation is grounded ([`fact-grounding.md`](./fact-grounding.md)) |
| `uses` | `quiz` and/or `grounding`; absent means both. A record pack is grounding only |
| `kind: "record"` | Several named fields per fact (`fields`, and per language `labels.<language>.fields`), said through the `statement` template (`{season}`, `{winner}`…). Fact quizzes have no styles for it |
| `excludeItems` | Wikidata items to leave out, each with the reason (a revoked title) |
| `dataset`, `phrases`, `names` | openfootball packs: which files and match to read; how the subject and the score are said per language; teams' names per language |

A **missing English label in Wikidata drops a fact from English** and the review of the diff is where
that shows: on 2026-12-09 Oslo had no English label (a rebuild would have dropped Norway from English),
so *Capitals of Europe* was **not** rebuilt with this change — only its `topics` were added. A refresh that changes a capital or drops a
peak's Albanian name shows up in the pull request, not in a quiz.

**What the build drops, rather than guesses** (`build.mjs`):

- **Below the pack's `minSitelinks`** — nobody has heard of it. Peaks of Albania: 915 rows, 892
  under 15 Wikipedias, 15 kept.
- **More than one value** for the same item — two peaks with conflicting heights were dropped.
- **Aliases that aren't names** — codes (*XK*, *NOOSL*), symbols, and anything not in Latin script.

A missing label in one language keeps the fact for the other language; it is never filled in
from another language. Only `labelOverrides`, which a person wrote, can supply one — Oslo's
Albanian name, *the Netherlands* for the item Wikidata calls *Kingdom of the Netherlands*.

**Editorial choices are stated, not hidden.** `editorialNote` is shown on the page under the
pack, so "Kosovo counts as a European state" is something the author can see. Wikidata records
Kosovo as a sovereign state; about 110 of 193 UN members recognise it, and the pack follows
Wikidata, which is also what this audience expects. A pack whose contents are disputed says so
the same way.

## Choosing what is asked

1. **A person picks the relation.** The pack names the property — capital, elevation. The
   free-form alternative (resolve "Albania", hand the model every statement) was rejected: Q222's
   largest group of properties is demonyms, the rest mostly identifiers.
2. **Popularity ranks the subjects** — the sitelink count, how many Wikipedias have an article.
   France and Turkey 428, Korab 48. It also gives **difficulty**: the best-known third of a pack is
   Easy, the least-known Hard, named in the app's own difficulty words
   (`FactQuizBuilder.DifficultyFor`, matching *Easy/Medium/Hard* or *E lehtë/Mesatare/E vështirë*,
   else by position).
3. **A capital named like its country is asked like any other.** Monaco, San Marino, Luxembourg,
   Vatican City, Andorra la Vella: the answer is in the question, but to someone who doesn't know,
   that isn't obvious — it's a fact worth asking. The browser's parser would drop it as a giveaway,
   a check that exists to catch a *model* leaking its answer; a fact quiz has no model, so the
   wizard turns that check off for it (`answerMayBeInText`, set when the source is `wikidata`).
   They were excluded for the first day, and the author's call reversed it.

## The question styles

A pack opts into a style by giving it a template; the author's question types narrow it further.
One quiz mixes the styles, round-robin over a shuffle.

**And each style has several wordings** (2026-11-05), so ten capitals don't read as one sentence
with the names swapped. A template is one string or a list; a quiz takes each style's wordings in
turn from a random start, and some leave a blank to fill:

| Style | Albanian wordings |
|---|---|
| `plain` | Cili është kryeqyteti i Francës? · Kryeqyteti i Francës është _____. · Cili qytet është kryeqyteti i Francës? |
| `reverse` | Roma është kryeqyteti i cilit shtet? · Cilit shtet i përket kryeqyteti Roma? |
| `trueFalse` | Kryeqyteti i Francës është Parisi. · Parisi është kryeqyteti i Francës. |
| `typed` | Shkruani kryeqytetin e Francës. · Kryeqyteti i Francës është _____. |

Wordings keep names in the nominative or the genitive, the two forms the table holds: "Cili shtet
e ka kryeqytet …?" was tried and dropped the same day, because it needs the accusative (*Romën*).

A wording that can't be filled for a fact — it needs a form the pack lacks — gives way to the next;
the style is skipped only when none can be. `statement` stays one string: it is also the quote,
and has to be the same every time.

| Style | Type | Example | Built from |
|---|---|---|---|
| `plain` | Multiple choice | What is the capital of Latvia? | Wrong options: other capitals, **nearest in popularity** — famous capitals for famous countries |
| `reverse` | Multiple choice | Valletta is the capital of which country? | Other countries |
| `trueFalse` | True / false | The capital of Croatia is Budapest. | True half the time; false uses a neighbour's capital |
| `typed` | Type the answer | What is the capital of Kosovo? Type the city. | Accepted: the filtered aliases (*Prishtina*, *Priština* for Pristina) |
| `amount` | Multiple choice | How high is Jezercë? | Other peaks' heights, at least 2% apart so two can't both be right |
| `highest` | Multiple choice | Which of these peaks is the highest? | Three lower peaks, nearest first. **Once per quiz** — the stem never changes, and the parser drops a repeated stem |
| `compare` | True / false | Gramos is higher than Tomorr. | A neighbour at least 2% different |
| `statement` | — | The capital of Latvia is Riga. | The explanation, and the `sourceQuote` |

Numbers are never typed exactly and carry no thousands separator ("2764 m" reads the same in
English and Albanian).

### Grammar: forms are hand-written, in the pack

Albanian quizzes say "Cili është kryeqyteti i **Francës**?" — the genitive — and Wikidata's label
is *Francë*. Its labels are also inconsistent: *Parisi* is definite, *Romë* isn't. So a pack
carries a **`forms`** table, written by a person, keyed by Wikidata id and language:

```json
"forms": {
  "Q142": { "Albanian": { "gen": "Francës", "def": "Franca" } },
  "Q220": { "Albanian": { "def": "Roma" } }
}
```

and templates ask for a form by name — `{subject.gen}`, `{value.def}`:

| Template | Becomes |
|---|---|
| `Cili është kryeqyteti i {subject.gen}?` | Cili është kryeqyteti i Francës? |
| `{value.def} është kryeqyteti i cilit shtet?` | Roma është kryeqyteti i cilit shtet? |
| `Shkruani kryeqytetin e {subject.gen}.` | Shkruani kryeqytetin e Ukrainës. |

- **A missing form skips the style for that fact** — it is never written badly. `def` is the one
  exception: it falls back to the label, because most labels already are definite.
- **Options and typed answers use the definite form**, so a question never offers *Parisi* beside
  *Romë*; a typed answer accepts the label too (*Roma* or *Romë*).
- **Nothing here reaches a model.** The grammar is the template text and the forms table, in
  `FactPacks/<slug>.json` (`Names` in `FactQuizBuilder.cs` fills them). A native speaker fixes a
  wrong form by editing that file; the build script leaves it alone.
- An earlier version (2026-11-01, same day) used apposition — "kryeqyteti i shtetit Francë" — to
  avoid needing forms. It read as contrived; Albanian quizzes use the genitive.

Peaks avoid gendered adjectives instead ("Sa metra lartësi ka {subject}?", "ka lartësi më të
madhe se" rather than "më e lartë", which would be wrong for *Mali i Dajtit*). A gender form
would allow the more natural phrasing if wanted.

## The league packs

*Premier League*, *La Liga*, *Serie A*, *Bundesliga* and *Ligue 1 champions* (2026-12-09): every
season → its champion, from Wikidata's season items — 400 facts, English only (most seasons have no
Albanian name). Asked as `plain` ("Who won the 2015–16 Serie A?"), `trueFalse` and `typed`; **no
`reverse` style**, because a club has won many seasons and "Juventus won which season?" has many right
answers. The builder already keeps a club from being its own distractor (options compared folded), and
`FactQuizBuilderTests` checks every quiz pack over 25 seeds for a single right answer and no repeated
option. Wikidata's errors are handled by gates, not hand edits where a gate can do it: a season with two
champions is dropped (2025–26's women's teams, 2024–25 Bundesliga's two Bayern items), Serie A's revoked
titles are in `excludeItems`, and `labelOverrides` fixes a mislabelled season ("2018–20 La Liga" is
2019–20) and names Bayern's two items alike.

## Why the reply has a model's shape

`POST /quiz/fact-quiz` answers `{ payload, grounding }` — the `payload` is the
`{ title, category, language, questions }` JSON a model returns, and `grounding` is the same DTO a
grounded generation carries, with `provider: "wikidata"`, the pack's title, a link to its query,
and as `text` every fact the questions state. So:

- **The parser's checks run on it** — giveaways, duplicate options, repeats, and every
  `sourceQuote` against the facts. `fact-quiz-replies.test.ts` parses real builder output (every
  pack, both languages, every type) and asserts nothing is dropped; `FactQuizFixtureDump` in the
  C# tests re-records it after a pack or template changes.
- **The review shows the source** (`SourceNote`, "Built from Wikidata facts: …") with no new code.
- **Saving is `ai-import`**, unchanged; the draft lives in its own slot (`quiz-ai-facts`).

The alternative, a fact-specific review, would have duplicated the one part of the AI path that
has been hardened the most.

## What is deliberately not built

- **Model phrasing for Albanian.** The proposal planned for the model to phrase Albanian questions
  around locked facts. Hand-written forms do the job with no model, no cost and no way to change a
  fact; phrasing stays an option for packs whose forms would be too many to write.
- **Clue, superlative-by-coordinates and odd-one-out styles** — they need more than one fact per
  item (rivers, coordinates); the pack format allows it when a pack needs it.
- **Routing a typed topic to a pack here.** On this page the author picks the pack. Routing a typed
  topic to packs exists for *grounding* (pack `topics`, [`fact-grounding.md`](./fact-grounding.md)),
  where the model writes the questions.
- **Packs for Albanian literature.** Nine rows is not a pack.
