# Reference data

Starter **categories**, **difficulties**, and **languages** for a fresh Oxygen Quiz instance —
the lookup lists every question and quiz is tagged with.

> **Moved and seeded (2026-12-12).** The files now live in
> [`OxygenBackend/QuizAPI/Data/ReferenceData/`](../../OxygenBackend/QuizAPI/Data/ReferenceData/),
> and the API seeds them on startup **in every environment**, into a table that has never had a row
> ([ADR 0052](../../docs/adr/0052-the-starter-lookups-are-seeded-in-every-environment.md)). Nothing
> needs importing on a new instance. They used to live here as import-only files; production
> restarted empty, nobody imported them, and AI generation failed on the missing difficulties.

## Files

| File | Rows | Admin page |
|---|---|---|
| `categories.json` | 24 categories, each with a themed colour palette | Dashboard → Questions → **Categories** |
| `difficulties.json` | 4 levels — Easy, Medium, Hard, Expert — weighted 1–4 (six until 2026-12-12; the two in-between levels made the AI wizard's slider fiddly for no gain) | Dashboard → Questions → **Difficulties** |
| `languages.json` | 4 languages (English, Albanian, Spanish, French) | Dashboard → Questions → **Languages** |

They are still the import format: to bring them into an instance that has its own catalogue, use
the **Import** control on the matching admin page. The importer skips rows that already exist
(matched case-insensitively by name / level / language), so re-running is safe. A change to these
files reaches only databases seeded after it.

## Field reference

**categories.json** — matches the category import row:

```json
{ "Name": "Science", "Gradient": true, "ColorPaletteJson": "[\"#2563EB\",\"#22D3EE\"]" }
```

- `Name` — display name (unique, case-insensitive).
- `ColorPaletteJson` — a **JSON string** holding an array of 2–5 hex colours (`#RRGGBB`).
  It's stored verbatim and the app `JSON.parse`s it back into a colour list. The **first
  colour is the primary/identifying colour**; the rest extend the gradient.
- `Gradient` — when `true`, the palette renders as a left-to-right linear gradient; when
  `false`, the colours show as solid swatches.

**difficulties.json** — `{ "Level": "Hard", "Weight": 3 }`. `Weight` orders the
levels (ascending = harder) and can be used to balance quizzes.

**languages.json** — `{ "Language": "Albanian" }`.

## About the category colour (the quiz-select UX)

Colour is how quizzes are told apart at a glance in the quiz-select grid. Each quiz inherits
its category's palette, and the card (`ColorCard` / `quiz-card`) paints itself from it — a
gradient wash when `Gradient` is on, or the primary colour otherwise — with the first colour
driving badges and accents. So the palettes here are chosen to be **distinct and thematic**
(e.g. Science = blue→cyan, History = amber/brown, Sports = orange→red, Nature = greens),
which keeps the grid readable and visually varied out of the box. You can tune any palette
later in the category editor (it has a live card preview and an "AI color assistant").
