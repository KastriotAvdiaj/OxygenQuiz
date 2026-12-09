# Fact grounding — reviewed facts as a generation's source material

> **Status: built 2026-12-09 on `feature/fact-sources`, on with grounding (`Ai:Source:FactPacks:Enabled`).
> Not yet measured against the real model** — the unit tests pin what reaches the prompt, not how
> good the questions are. Decision: [ADR 0051](../adr/0051-fact-packs-ground-generation-and-code-picks-the-facts.md).
> Builds on fact packs ([`fact-quizzes.md`](./fact-quizzes.md), [ADR 0040](../adr/0040-fact-packs-are-built-offline-and-committed.md))
> and grounding ([`ai-quiz-generation-flow.md`](./ai-quiz-generation-flow.md) §2e, §2f). Where the
> facts come from and what their licences allow: [`../data/fact-sources.md`](../data/fact-sources.md).

A Topic-mode generation reads an article (§2e) or several (§2f). When the topic also reaches a
**fact pack**, a sample of the pack's reviewed facts is added after the article, one numbered
sentence per fact, and the model may build questions on them. When no article fits but a pack does,
the facts are the whole material. "World Cup finals" has no article that holds twenty finals'
winners, scores and venues; a pack does.

| Piece | Where |
|---|---|
| Which packs, which facts, how they read | [`Services/Facts/FactPackGrounding.cs`](../../OxygenBackend/QuizAPI/Services/Facts/FactPackGrounding.cs) |
| A fact as a sentence | [`Services/Facts/FactStatements.cs`](../../OxygenBackend/QuizAPI/Services/Facts/FactStatements.cs) |
| Where the facts join grounding | `QuizGrounding.WithFactPacks` / `FromFactPacks` ([`QuizGrounding.cs`](../../OxygenBackend/QuizAPI/Services/Ai/Sources/QuizGrounding.cs)) |
| The prompt's wording for them | `AiPromptBuilder.Build` (the opening) and `BuildRules` (the fact rule) |
| The review's line | `describeSource` ([`source-description.tsx`](../../src/pages/Dashboard/Pages/Quiz/components/AI-Quiz/components/source-description.tsx)) |
| Settings | `Ai:Source:FactPacks` — below |

## Which packs a topic reaches

A pack lists, per language, the phrases that reach it (`topics` in the pack file):

```json
"topics": {
  "English": ["world cup", "fifa", "football", "soccer"],
  "Albanian": ["kupa e botes", "kampionati boteror", "boterori", "futboll"]
}
```

- **Every word of a phrase must be in the topic.** "Stanley Cup champions" doesn't reach *World Cup
  finals*: "cup" is there, "world" isn't.
- **Words are compared the way article titles are** (`TitleMatch`): without diacritics, by their first
  five letters when both are that long, function words ignored. So "Kampionati Botëror i Futbollit"
  reaches the phrase "kampionati boteror", and "Famous footballers" reaches "football". A three- or
  four-letter word must match exactly ("cup" ≠ "cups").
- **A broad topic also matches through its planned subtopics** (§2f): "Sports" reaches *World Cup
  finals* when the planner drew "FIFA World Cup".
- **Phrases are per language.** A pack with no Albanian phrases never grounds an Albanian quiz, and an
  Albanian phrase never routes an English one.
- **The longest matching phrase ranks a pack** — "Premier League champions" scores two words, a pack
  reached only by "football" one. **Packs that match equally come in a random order**, so "football",
  which reaches six packs, draws a different three each time. At most `MaxPacks` (3) are used.
- **A pack marked quiz-only** (`"uses": ["quiz"]`) is never reached.

**Choosing phrases is a judgement, and the review is the check.** Too broad and the wrong facts
arrive: "capitals" would send Europe's capitals to a quiz on South America, so *Capitals of Europe*
answers only "european capitals" and "capitals of europe". Too narrow and the pack is never reached.
`FactPackGroundingTests` checks each shipped pack is reached by its own first phrase and can say most
of its facts in each language it has phrases for; it can't check breadth.

Why words and not the model or embeddings: [ADR 0051](../adr/0051-fact-packs-ground-generation-and-code-picks-the-facts.md) §2.

## Which facts one generation sees

1. **Usable facts only**: those whose sentence can be written in the quiz's language (below).
2. **Ranked by popularity** (sitelinks); a pack with none — a tournament's finals — keeps its
   chronological order, so the tiers that follow are eras.
3. **Cut into thirds and drawn in turn**, each at random: famous, middling, obscure, famous… A pack
   smaller than its share is used whole, shuffled.
4. **`MaxFacts` (30) split evenly between the packs** reached, and **`MaxChars` (4,000) over all** — a
   fact that would cross it is left out.
5. **Under `MinFactsAlone` (8) facts, packs never ground a topic on their own** — beside an article they
   are still added.

No memory of what an author drew before: two quizzes on one topic differ because the draw is random,
not because the second avoids the first. A 22-fact pack will repeat within a few quizzes
(known-issues, "Fact sources").

## How they read

```
Facts — World Cup finals:
[F1] The 1966 World Cup final, at Wembley Stadium, London, was won by England, who beat West Germany 4–2 after extra time.
[F2] The 2022 World Cup final, at Lusail Iconic Stadium, Lusail, was won by Argentina, who beat France 4–2 on penalties after a 3–3 draw.
```

- **The sentence is the pack's `statement` template, filled by code** — never by the model. Entity and
  quantity packs fill it as fact quizzes do (`{subject}`, `{value}`, hand-written forms); a record pack's
  template names its fields (`{season}`, `{winner}`, `{runnerUp}`, `{score}`, `{venue}`).
- **A fact missing a word it needs in the language is left out**, never written with a gap: *World Cup
  finals* without an Albanian name for a team simply has fewer Albanian facts.
- **Numbered `[F1]`, `[F2]`…** across packs, under a heading per pack — the same idea as a broad
  topic's `[S1] Title` markers.
- Because the sentence is fixed, a question's `sourceQuote` is found in the material word for word —
  the parser's quote check needs nothing new.

## Where the facts join grounding

| Grounding outcome (§2e/§2f) | With a pack reached |
|---|---|
| An article chosen | The facts follow it; `FactPackFacts` and `FactPacks` say so |
| A broad topic grounded on several articles | The facts follow them (matched on the topic and its subtopics) |
| Not found, too thin, "none of these", no article source in the language, too few articles for a broad topic | **Grounded on the facts alone** — provider `factpacks`, title = the author's topic, URL = the pack's when there is one pack |
| The article sources down | **Grounded on the facts alone**, `unreachable` still recorded — no question about writing from memory |
| A question to the author (language, which article) | Still asked first; the facts are added once it is answered |
| No pack reached | Exactly as before |

## What the model is told

- **The opening names them.** Beside an article: "…the opening of the Wikipedia article "FIFA World
  Cup", followed by 14 checked facts on the same topic, each on a line starting with a marker such as
  "[F1]"…". Alone: "…14 checked facts, one per line…".
- **A rule for them** (only when there are facts): one question per fact at most (alone: a different
  fact for every question); every name, number, score and date exactly as written — "never change one
  from your own knowledge"; never mention the headings or markers; a fact's `sourceQuote` is its
  sentence without the marker.
- Everything else is the grounded prompt as it was — quotes required, explanations state the fact.

## What the review shows

The source line (`describeSource`) names and links each pack — the link is its Wikidata query or its
dataset, the attribution:

- **Facts alone:** "Written from 26 checked facts: World Cup finals, Premier League champions" — "No
  article fitted this topic, so each answer comes from one of those facts — still worth a read
  before you publish."
- **Beside an article:** "Written from the Wikipedia article FIFA World Cup, and 14 checked facts from
  World Cup finals".

Stories: `Dashboard/Quiz/AI/SourceNote` → `GroundedOnFactPacks`, `GroundedWithFactPacks`. A saved draft
keeps `factPackFacts` and `factPacks` (`quiz-drafts.ts`), so a restored review says the same.

## Settings — `Ai:Source:FactPacks`

| Key | Default | |
|---|---|---|
| `Enabled` | `true` | Off: articles only, as before 2026-12-09. Also needs `Ai:Source:Enabled` |
| `MaxFacts` | 30 | Across every pack one generation reaches |
| `MaxPacks` | 3 | |
| `MaxChars` | 4,000 | About 1,000 tokens. Lower it on a vendor with a small per-minute allowance, or switch it off, as with `Broad` |
| `MinFactsAlone` | 8 | Fewer and the packs don't ground a topic on their own |

## Adding a pack that grounds

1. Write the pack file (see [`fact-quizzes.md`](./fact-quizzes.md), "A pack is…"): `source`, the
   query or `dataset`, `licence`, `topics`, a `statement` template per language.
2. Check the source is in [`../data/fact-sources.md`](../data/fact-sources.md) — and what its licence
   allows once the app charges.
3. `npm run facts:build -- <slug>`, read the build's report and the diff.
4. Run `FactPackGroundingTests` (every shipped grounding pack must say most of its facts) and, for a
   quiz-capable pack, `FactQuizBuilderTests`; re-record the frontend's fact-quiz fixture
   (`FactQuizFixtureDump`).

## Tests

- `Facts/FactPackGroundingTests.cs` — phrase matching (every word, diacritics and inflection, per
  language, subtopics, longest first, equal matches take turns), sampling (cap, tiers, variety, split,
  character cap, a record missing a name), the sentences, credits, and every shipped grounding pack.
- `Ai/QuizGroundingFactPackTests.cs` — where facts join grounding: after an article, after a broad
  topic's articles, alone for every no-article outcome and an outage, not alone under the floor, the
  author's questions still first.
- `Ai/AiPromptBuilderTests.cs` — the opening and the rule, with facts alone and beside an article.
- `__tests__/source-note.test.tsx` — the review's line, both shapes.
