# Table facts — a topic's Wikipedia list, read while the quiz is made

> **Status: implemented 2026-12-10 (merged into `main`), on with grounding
> (`Ai:Source:TableFacts:Enabled`).** Unit-tested against real Wikipedia HTML and smoke-tested for
> page finding on 18 topics; **not yet measured end to end against the real model.** Decision:
> [ADR 0051](../adr/0051-a-topics-facts-are-read-from-its-wikipedia-list-at-generation-time.md).
> Builds on grounding ([`ai-quiz-generation-flow.md`](./ai-quiz-generation-flow.md) §2e, §2f).
> Where else facts could come from, and what each licence allows:
> [`../data/knowledge-sources.md`](../data/knowledge-sources.md).

A Topic-mode generation reads an article (§2e) or several (§2f). For a topic about a *set* of things
— "Roman emperors", "Pixar films", "World Cup finals" — one article doesn't hold enough facts, but
Wikipedia's **list article** does, as tables. While the article is looked up, the topic's list is
found and its tables read; a sample of their rows follows the article in the material, one numbered
line per row, and the model may build questions on them. When no article fits but a list does, the
rows are the whole material.

| Piece | Where |
|---|---|
| Finding the list, reading it, sampling rows | `WikipediaTableFacts` ([`TopicFacts.cs`](../../OxygenBackend/QuizAPI/Services/Ai/Sources/TopicFacts.cs)) |
| HTML tables → rows | [`WikiTables.cs`](../../OxygenBackend/QuizAPI/Services/Ai/Sources/WikiTables.cs) (AngleSharp) |
| Where the rows join grounding | `QuizGrounding.StartFacts` / `WithTopicFactsAsync` / `FromTopicFactsAsync` ([`QuizGrounding.cs`](../../OxygenBackend/QuizAPI/Services/Ai/Sources/QuizGrounding.cs)) |
| The prompt's wording | `AiPromptBuilder.Build` (the opening) and `BuildRules` (the row rule) |
| The review's line | `describeSource` ([`source-description.tsx`](../../src/pages/Dashboard/Pages/Quiz/components/AI-Quiz/components/source-description.tsx)) |
| Settings | `Ai:Source:TableFacts` — below |

## Finding the list

1. **Search** the language's Wikipedia for `intitle:<first word of the prefix> <topic>` — `intitle:list
   Roman emperors`, `intitle:lista mbretërit e Shqipërisë`.
2. **Keep titles that begin with the prefix** ("List of", "Lista e"): *Holy Roman Emperor* is no list.
3. **Keep titles that hold most of the topic's words** (two thirds; all of a one- or two-word topic),
   compared as article titles are — no diacritics, five-letter prefixes, so "mbretërit e Shqipërisë"
   finds *Lista e mbretërve shqiptarë*.
4. **When a word is missing, two neighbouring topic words must stand together in the title.** The
   search for "Champions League winners" offered *List of winners of J3 League and predecessors*; it
   holds "winners" and "league", but apart — refused.
5. **Most words, then fewest extra words, then search order.** "tallest buildings" → *List of tallest
   buildings*, not *… in Wilmington*.
6. **A list with no data table** (*List of heads of state of Kosovo* has none) **gives way to the next
   candidate**, once.

Measured 2026-12-10 (search + page, from a home connection):

| Topic | List found | Search | Page |
|---|---|---|---|
| Roman emperors | List of Roman emperors | 2.3 s | 1.4 s, 1.5 MB |
| Pixar films | List of Pixar films | 0.5 s | 1.0 s |
| World Cup finals | List of FIFA World Cup finals | 0.6 s | 1.0 s |
| Nobel Prize in Literature | List of **nominees** for the Nobel Prize in Literature ⚠ | 0.6 s | 9.9 s, 3.9 MB |
| tallest buildings | List of tallest buildings | 0.6 s | 8.6 s |
| Olympic Games host cities | List of Olympic Games host cities | 0.5 s | 1.3 s |
| Marvel films | List of Marvel Cinematic Universe films | 0.5 s | 1.3 s |
| chemical elements | List of chemical elements | 2.8 s | 1.0 s |
| Formula One world champions | List of Formula One World Drivers' Champions | 2.2 s | 1.5 s |
| Beatles songs | List of songs recorded by the Beatles | 2.8 s | 2.6 s |
| mbretërit e Shqipërisë | Lista e mbretërve shqiptarë | 2.8 s | 0.8 s |
| qytetet e Shqipërisë | Lista e qyteteve dhe qytezave në Shqipëri | 0.4 s | 4.7 s |
| US presidents | — ("US" isn't "United States") | | |
| presidents of Kosovo, kryeministrat e Shqipërisë | — (no such list) | | |
| Photosynthesis, General knowledge | — (not sets: right) | | |

## Reading it

The page's HTML from the REST API (`/w/rest.php/v1/page/{title}/html`, Parsoid — measured faster and
cached, where `action=parse` took up to 31 s), read up to `MaxPageBytes`, parsed once and cached for
`CacheHours`. `WikiTables` turns each `table.wikitable` into rows:

- **rowspan and colspan** are laid on a grid, so a spanned value is in every row it covers;
- **multi-row headers** are merged per column ("Box office US");
- **a row spanning the table** ("Flavian dynasty") is a group, carried as a `Group` column — also when
  it is a `th` right under the header ("Republic of Kosova"), which would otherwise be glued onto every
  column's name;
- **footnotes, sort keys, edit links, images, styles, legend marks (†, ‡, a trailing \*)** are removed;
  line breaks become " / ";
- **a sum of money written to the unit, a million or more, is rounded** to three figures —
  "$1,028,570,889" becomes "$1.03 billion" (`WikiTables.RoundMoney`, 2026-12-10). The first "Pixar
  films" quiz asked for Finding Dory's gross to the dollar, its options differing only in their
  digits. Rounded in the cell, so the row the model reads and quotes and the text its quote is
  checked against agree. Only `$`, `US$`, `€`, `£`, `¥` with comma groups — an Albanian page's
  "1.028.570.889 $" is left as written;
- **columns with no facts** ("Ref.", "Notes", "Image", "#", "No.", or empty everywhere) are dropped;
- **tables of prose** (a third or more of the cells cut at 100 characters) are dropped;
- **tables with the same columns are joined**, each row keeping its table's label as `Group` —
  *List of Roman emperors* keeps one table per dynasty, 26 tables of 3–7 rows.

A table with fewer than `MinRows` rows is not used.

## Which rows one generation sees

- **Tables that name the topic's words** (in their caption, section or columns) **first, then the
  biggest** (rows × columns) — on *President of Kosovo* "Presidents" beats the bigger "First
  Lady/Gentleman". `MaxTables` of them, **shared by size** — the main list gets most rows, a summary
  beside it a few.
- **Drawn from each table's first, middle and last third in turn**, each at random. Lists are mostly
  chronological, so a sample spans eras, and two quizzes on one topic differ.
- **At most `MaxFacts` rows and `MaxChars` characters**; a row longer than `MaxRowChars` is cut.
- **Under `MinFactsAlone` rows, a list never grounds a topic on its own** — beside an article it is
  still added.

## How they read

```
Table from "List of FIFA World Cup finals" — List of FIFA World Cup finals:
[F1] Year: 1954 · Winners: West Germany · Score: 3–2 · Runners-up: Hungary · Venue: Wankdorf Stadium · Location: Bern, Switzerland · Attendance: 62,500
[F2] Year: 2022 · Winners: Argentina · Score: 3–3 · Runners-up: France · Venue: Lusail Stadium · Location: Lusail, Qatar · Attendance: 88,966
```

"Column: value" pairs in the page's own column order, empty cells left out, numbered across tables.
Written by code, so the parser's quote check finds a question's quote in the material like an
article's sentence.

## Where the rows join grounding

| Grounding outcome (§2e/§2f) | With a list found |
|---|---|
| An article chosen | The rows follow it; `FactCount` and `FactSources` say so |
| A broad topic grounded on several articles | The rows follow them (the list is looked for under the author's topic, not the subtopics) |
| Not found, too thin, "none of these", too few articles for a broad topic | **Grounded on the rows alone** — provider `facts`, title = the author's topic, URL = the list |
| The article search down, but the list was read | Grounded on the rows alone, `unreachable` still recorded |
| A question to the author (language, which article) | Asked; the rows are never awaited |
| A language with no list prefix, or no list | Exactly as before |

The fetch starts the moment the language is known and runs while the article is looked up; it is
awaited only where its rows are used.

## What the model is told

- **The opening names them**: "…followed by 14 rows from the tables of the Wikipedia page "List of
  FIFA World Cup finals", each on a line starting with a marker such as "[F1]"…". Alone: "…22 rows
  from the tables of the Wikipedia page …, one per line…".
- **A rule**: the rows are "Column: value" pairs; read a row as a whole; keep every name, number,
  score and date exactly as written — never from memory, never combined across rows; one question per
  row at most (alone: a different row for every question); never mention the headings, markers,
  "table" or "row"; a row's `sourceQuote` is part of the row copied exactly.

## What the review shows

- **Rows alone**: "Written from 22 entries of the Wikipedia list *List of FIFA World Cup finals*" — "No
  article fitted this topic, so each answer comes from one entry of that list — still worth a read
  before you publish."
- **Beside an article**: "Written from the Wikipedia article *FIFA World Cup*, and 14 entries from
  *List of FIFA World Cup finals*".

The list is linked — its attribution (CC BY-SA 4.0). Stories: `SourceNote` → `GroundedOnAList`,
`GroundedWithAList`. A saved draft keeps `factCount` and `factSources`.

## Settings — `Ai:Source:TableFacts`

| Key | Default | |
|---|---|---|
| `Enabled` | `true` | Off: articles only, as before 2026-12-10. Also needs `Ai:Source:Enabled` |
| `ListPrefixes` | English "List of", Albanian "Lista e" | A language missing here gets no table facts |
| `MaxFacts` | 30 | Rows per generation |
| `MaxTables` | 3 | |
| `MaxChars` | 5,000 | About 1,300 tokens. Lower it, or switch off, on a vendor with a small per-minute allowance |
| `MaxRowChars` | 260 | |
| `MinRows` | 4 | A smaller table is not used |
| `MinFactsAlone` | 8 | Fewer, and the rows don't ground a topic on their own |
| `TimeoutSeconds` | 8 | Search and page together |
| `MaxPageBytes` | 4,000,000 | |
| `CacheHours` | 24 | Parsed tables per page |

## Tests

- `Ai/WikiTablesTests.cs` — spans, headers, groups, noise, dropped columns, prose tables, nested
  tables, joining same-shaped tables, section labels, and the real *List of FIFA World Cup finals*
  (`Fixtures/wikipedia-world-cup-finals.html`).
- `Ai/WikipediaTableFactsTests.cs` — which list is chosen (English, Albanian inflection, the pair rule,
  extra words), the sample (format, cap, eras, variety, shares, character cap), and that no list, an
  error, a slow or oversized page, an unconfigured language or the switch give no facts without
  throwing; a page is fetched once.
- `Ai/QuizGroundingTableFactsTests.cs` — where the rows join grounding.
- `Ai/AiPromptBuilderTests.cs`, `__tests__/source-note.test.tsx` — the prompt and the review line.
