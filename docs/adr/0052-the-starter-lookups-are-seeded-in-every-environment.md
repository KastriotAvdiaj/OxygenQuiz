# 52. The starter lookups are seeded in every environment

Date: 2026-12-12
Status: Accepted

## Context

Every question and quiz is filed under a category, a difficulty and a language, and AI generation
refuses a request without difficulty names (`AiGenerateCM.DifficultyNames`, `[MinLength(1)]`).
`DbSeeder` seeded those lookups only in Development; a production database got roles, permissions
and the admin, and an admin was meant to import the starter files from `sample-data/reference-data/`
through the dashboard. `known-issues.md` recorded that as deliberate, at P3.

On 2026-12-06 production restarted on an empty database and nobody imported them. Six days later AI
generation failed on every request: the wizard's difficulty slider had hidden itself (it needs two
levels), the request went out with no difficulty names, the server answered 400, and the page said
"Couldn't reach the quiz generator. Check your connection". The deployment docs had said all along
that the first boot "seeds reference data".

## Decision

The starter categories (24, with their colour palettes), difficulties (6, Easy → Expert) and
languages (4) are seeded on startup **in every environment**, from
`OxygenBackend/QuizAPI/Data/ReferenceData/*.json` — the files the dashboard's Import already
accepted, moved inside the API project because its Docker build sees nothing outside it.

Each table is filled **only if it has never had a row**, soft-deleted ones included
(`IgnoreQueryFilters`). Development's own lookup lists, with their "Unspecified" rows, are gone;
its sample questions are built on the starter files.

## Consequences

- **A fresh instance works on first boot**, with nothing to remember. The files stay importable, so
  an instance can still re-import them.
- **An admin's catalogue is never touched.** Fill or edit a table and the seeder leaves it alone
  forever — even emptying it later doesn't bring the starter rows back, since a deleted row still
  counts. The rule is per table, so an instance with its own categories still gets the starter
  languages if it has none.
- **The starter set is now a product decision**, made in a JSON file, for every new instance. Adding
  a row there reaches only databases seeded after it; existing ones keep what they have.
- **A missing or unreadable file stops the API from starting.** It's part of the build, so its
  absence is a broken build, and an API that came up without a catalogue is how this was missed.
- **The wizard checks too.** With any of the three lists empty — an admin can still empty them —
  Generate is blocked with a line saying which, rather than sent to be refused
  (`catalogue-gap.ts`).

## Alternatives rejected

- **Leave it as an import step, documented better.** It was documented, and nobody did it — on the
  one instance that mattered. A step a person has to remember after a restore will be forgotten again.
- **Seed with `HasData` in a migration, like roles.** A migration's rows are fixed ids that later
  migrations keep re-asserting; categories and difficulties are meant to be edited by admins, and a
  migration that fights their edits is worse than one empty start.
- **Seed every missing row by name on every start.** It would bring back a lookup an admin removed on
  purpose, on the next restart.
