# The quiz card

What a quiz looks like in the catalogue, and the rules that keep it looking like itself.

Companion to [`quiz-discovery.md`](./quiz-discovery.md) (the page around the cards and the order
they arrive in) and [`../entities/category-palettes.md`](../entities/category-palettes.md) (where a
category's colours are still used — not here).

> **Redesigned 2026-11-23** (branch `ui/quiz-selection-redesign`), from a look at how real
> catalogues are built — Netflix, Airbnb, Framer and Notion's template galleries, Kahoot, Sporcle.
> What they share: the image persuades, the text confirms, one badge at most, and colour means
> "selected" or "act here" rather than decorating. The card before this was the mode cards'
> pushable card in each category's palette (palette dots, accent label, coloured edge); in a grid
> every card was loud in a different colour, and that read as a student project.

---

## 1. Where it is

```
src/pages/Quiz/components/
├── quiz-card/
│   ├── quiz-card.tsx          layout — cover, eyebrow, title, meta
│   ├── quiz-cover-art.tsx     the picture — image, drawing, icon or board miniature; also the start modal's
│   ├── card-parts.tsx         the frame (a <button>), the difficulty meter
│   ├── card-model.ts          derived data — size line, duration, difficulty rank
│   ├── grid.ts                the grid's classes, shared with the skeleton
│   ├── quiz-card-skeleton.tsx the card's loading shape, and a grid of them
│   └── index.ts               public surface: `QuizCard`
├── category-icon.ts           the icons, and a category's: the admin's pick, else from its name
└── cover-art/                 the category drawings (clay/*.svg) — see §2a
```

Rendered by `Quiz-Selection.tsx` at `/choose-quiz` — in the grid (`CATALOGUE_GRID_CLASS`,
`auto-rows-fr`: every card in a row is the height of the tallest) and on the shelves above it
(*New picks*, *New: Associations boards*).

## 1a. In the lobby's picker

A host picks from a dialog, so there the card lies down: the cover on the left, the text beside it,
two columns (`Multiplayer/components/lobby/lobby-quiz-card.tsx`, 2026-12-28). Everything else is this
card's: the cover art, the category line, the title face, the difficulty bars. The current pick has a
primary border and a check on its cover; the host's own list shows *Draft* or *Unlisted* where the
creator's avatar would be. A quiz with a Video question is shown but can't be picked (ADR 0048).

Once picked, everyone in the lobby sees it standing up again, cover on top
(`selected-quiz-display.tsx`, 2026-12-29). It is a card to look at, not a button; the host's *Change*
is above it. The cover shrinks on a short laptop and is dropped under 720px of height.

## 2. The anatomy

```
┌──────────────────────────────┐
│ [✋ OXYGEN PICK]              │   cover, 16:10 — the quiz's image, or the category's
│                              │   clay drawing (its icon if it has none; a board: its miniature)
│             ⚗                │
│                       12 Qs  │   size chip, always bottom-right ("Board" on a board)
├──────────────────────────────┤
│ ⚗ Science                    │   eyebrow — category icon + name, muted
│ The periodic table,          │   title — font-quiz, two lines at most
│ row by row                   │
│ ▂▅█ Hard · 5m          (KA)  │   difficulty bars + word · time limit · creator
└──────────────────────────────┘
```

- **Neutral everywhere.** `bg-card`, a hairline `border-border` (`dark:border-foreground/15`),
  `rounded-xl`, and a faint resting shadow (2026-11-29) so the card keeps its edge on the shelves'
  muted panels. No category colour anywhere on the card. The primary appears only on hover (the
  border tints to `primary/40`, the card rises a pixel with a soft shadow) and on keyboard focus
  (a `ring-primary`).
- **The cover.** `aspect-[16/10]`, `object-cover`, lazy-loaded except the first two rows (`eager`).
  Most quizzes have no image, so the stand-in matters as much as the image: on `bg-muted`, the
  category's drawing (§2a), or for a category without one its icon in `muted-foreground/60` — one
  ink for every category, so a grid without images reads as one collection. A board without an image shows `BoardGlyph` — four columns of four
  tiles and the Final under them — in the same ink, so a board is told apart before any text is
  read. An image that fails to load falls back to the stand-in.
- **Top-left of the cover, one badge:** *Oxygen Pick* (`PICK_BADGE_LABEL`), on a picked community
  quiz only (`showsPickBadge` — a house quiz is picked by definition and carries none). On
  `bg-background/90` so it reads over any image.
- **Played and New, top-right of the cover** (2027-01-02, `quizBadge` in `card-model.ts`), never both.
  *Played*, quiet with a check, on a quiz the viewer finished, alone or in a match; one left halfway
  doesn't count. *New*, in the primary colour, for 14 days after the quiz was made, until it is played.
  `played` comes with the public catalogue's search only (`GetFinishedQuizIdsAsync`, one query per
  page; always false for a guest), so a list elsewhere shows no *Played*. Finishing a solo quiz refetches
  the lists. New counts from `createdAt`: a draft published three weeks later arrives without it, as
  nothing stores when a quiz became public. The button's spoken name carries the badge too.
- **The size chip, bottom-right of the cover:** "12 Qs", or "Board" for an Associations quiz,
  which has no questions (§ "The count depends on the format" below). Same place on every card.
- **Categories are told by icon and name** (`category-icon.ts`). An admin can pick the icon in the
  category form (2026-12-26): the row stores its key in `CATEGORY_ICONS` (`QuestionCategory.Icon`), and
  the quiz, listing and history payloads carry it as `categoryIcon`. The API checks the key's shape only,
  so a new icon is one line in the frontend; a key a build doesn't know counts as no pick. With no pick
  (null, *Automatic* in the form), the icon comes from keywords in the name, English and Albanian;
  keywords under four letters must be the whole word ("Arts", not "Party"), and a name nothing
  matches gets `Shapes`. Every seeded category has a rule (a test reads the seed file); one an
  admin adds needs no keyword, only a pick. YouTube is a plain play button, not its logo, which is a trademark
  and would be the one brand mark in a line-icon set. Pop Culture takes Music ("pop") and Mythology & Folklore Sparkles
  (2026-11-26). The same icons are on the filter bar's category chips.
- **The title is `font-quiz`** (DynaPuff by default, swappable per user via `--font-quiz`) — the
  face the quiz is played in, so the card previews what it opens. Everything else is `font-app`.
- **Difficulty is bars and a word** (`DifficultyMeter`): four rising bars, rounded, filled in the
  level's colour (green, amber, orange, red — the filter chips' tones, `difficultyChipTone`; neutral
  until 2026-12-26) or faint `foreground/15`, then "Easy" / "Medium" / "Hard" / "Expert" (three
  bars until 2026-12-23, so Expert had none). Only
  the bars are coloured, so the cards stay quiet. WCAG 1.4.1 — the number of filled bars and the
  word say it without the colour. An unrecognised difficulty shows the
  word alone.
- **The count depends on the format.** `quizSizeLabel` (card-model.ts) gives "13 questions" for
  Classic and "Associations board" for a board, never "0 questions"; the frame's `aria-label` uses
  it, and the chip shortens it.
- **The creator** sits at the end of the meta row (`CreatorAvatar`, shared with the start dialog):
  photo or initials, the full name on hover in a tooltip portalled to the body, so the card's
  edge doesn't clip it (2026-11-29).
- **No description on the card.** It is read in the start dialog the card opens.

## 2a. Category covers

`cover-art/`: one drawing per category, the cover of every quiz in it that has no image of its
own. Twelve today — Science (a flask), History (a temple front), Technology (a chip), Geography (a
globe with a pin), Programming (an editor window), Pop Culture (a turntable), Video Games (a
gamepad), Mythology & Folklore (an amphora under a crescent moon), Space & Astronomy (a ringed
planet), Film & TV (a clapperboard and reel), Food & Drink (a cup of coffee), General Knowledge (a
lit bulb).

- **Clay, 3D** (2026-11-26; line drawings for a day before that, in git history). Objects in blue
  clay — the primary and its shades — with white and grey clay parts. Each part sits on a darker
  edge underneath, like a `LiftedButton`'s; each object is lit from the top left and has a soft
  shadow on the ground. No other colour, so the catalogue stays black, white and the primary. The
  direction is the "3D clay objects" option of the open
  [`../proposals/app-illustration-style.md`](../proposals/app-illustration-style.md) (on
  `feature/featured-quizzes`), done in the brand's colours rather than with a multi-colour emoji set.
- **Fixed colours.** Unlike the line icons they don't follow `currentColor`: the gradients are
  written into `clay/defs.svg`, tuned to the light theme's primary (`#2563eb`). They read on both
  the light and the dark card field. Changing the primary means editing `defs.svg`.
- **Plain SVG files.** `clay/defs.svg` holds the shared gradients and filters; `clay/<key>.svg` is
  the inside of a 320 × 200 svg (the cover's 16:10), painted only with those. They are imported
  `?raw` and drawn by `CategoryCover` (`cover-art/index.tsx`), which prefixes every id with one of
  its own — a grid shows many covers, and shared ids would let the first cover's gradients paint
  them all. The markup is ours and static.
- **Matched by name**, like the icons: `rules.ts` maps keywords (English and Albanian) to drawings
  through `matchCategory` (category-icon.ts), narrowest first. A category with no drawing (a new one
  an admin adds, *Unspecified*) shows its icon until it gets one — add `clay/<key>.svg`, its import
  and a rule.
- **Composition:** the subject centred in the middle ~170px, so the cover's hover zoom never crops
  it; the ground shadow at y ≈ 160–170.

## 3. The frame is a `<button>`

The whole card is one button (NN/g: make the whole card one target), so it is keyboard-reachable
and gets a real focus ring. Nothing inside may be interactive — a nested button is invalid HTML
and would steal the click. The `aria-label` carries what the visuals encode — title, category,
difficulty, size, creator ("…, by <name>").

## 4. Phones

The grid is one column below 480px, two from 480px (`xs:`), three from `md`, four from `xl`
(`grid.ts`; `useCatalogueColumns` in catalogue-motion.ts mirrors it for the entrance wave). The
card itself doesn't change shape: padding steps from `p-3.5` to `p-4` at `sm`, the cover's icon
from `h-10` to `h-12`.

## 5. Colour on this page

The page's colour rule, which the card follows:

| What | Colour |
|---|---|
| Page | `bg-background` |
| Cards, chips at rest, inputs | `bg-card` / `bg-background`, `border-border` (`dark:border-foreground/15`) |
| Metadata, icons, eyebrow | `text-muted-foreground` |
| Difficulty bars | green / amber / orange / red (`difficultyChipTone`) |
| Titles, body | `text-foreground` |
| Selected chip, a menu with choices, the *Oxygen Pick* badge | `bg-primary/10`, `border-primary/40`, `text-primary` |
| Hover on a card | `border-primary/40` |
| Keyboard focus | `ring-primary` |

A category's palette is not used on the cards, nor on the **start modal** the card opens
(`quiz-start-modal.tsx`, neutral since 2026-12-22). The modal is the card opened: the same cover
(`QuizCoverArt`), category line and difficulty bars, then the description, the questions and the time limit
side by side, who made it and when, and *Start Quiz* in the primary as its one strong colour. The public
listing (`/q/:id/:slug`) follows it. Where the palette is still used:
[`../entities/category-palettes.md`](../entities/category-palettes.md) §2.

## 6. What the card does not show

- **No description, no `gradient`.** The description is shown in the start dialog;
  `gradient` is [stored but never rendered anywhere in the app](../deployment/known-issues.md).
- **No status.** The catalogue only lists what the viewer may play.
- **No play count or rating.** `QuizSummaryDTO` has neither; a rating would mean little until
  there are enough of them.

## 7. Testing

`__tests__/card-model.test.ts` covers `quizSizeLabel` (Classic count, singular, and a board never
reading "0 questions"); `../cover-art/__tests__/rules.test.ts` that every category there is today
gets its own drawing, Albanian names too, that one without a drawing gets none, and that the
drawings carry no ids of their own but clip paths;
`../__tests__/category-icon.test.ts` covers the icon keywords (English and
Albanian, the whole-word rule for short keywords, rule order, the `Shapes` fallback) and that a pick wins. There are no
stories. If you add one, the cases worth having are the ones the grid won't show on demand: **no
image** (the stand-in), a **broken image** (falls back to the stand-in), a **board** with and
without an image, a **picked community quiz** (the badge), a **one-line and a very long title**
(the clamp), and an **unrecognised difficulty** (the word alone).
