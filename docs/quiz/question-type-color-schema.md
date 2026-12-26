# Question-type color schema

How the quiz builder colors questions by type, and the one rule that keeps it feeling
premium: **color encodes _type_ quietly; _state_ (selection, error) is what gets loud.**

## Why it's built this way

Color is the strongest signal on a card, so it has to be attached to the most useful thing.
Type is *metadata* — it should be a calm, constant tag you can scan, never a wash that fights
the question text. Selection and error are *states the user acts on* — those should be
unmistakable. An earlier version had this backwards (one type flooded its whole card with a
gradient while selection was a faint tint), which read as noisy and low-contrast.

So every card follows the same recipe:

- **Type** → a 3px left accent bar + a colored icon and label. Quiet and constant.
- **Selection** → a solid border + `ring-1` + a faint tint (~6%). Identical for every type.
- **Error** → the whole type palette is swapped for red (new, unsaved questions only).

## The palette

One hue per type, evenly saturated so three stacked cards feel cohesive rather than clashing:

| Type            | Hue              | Accent / icon         |
|-----------------|------------------|-----------------------|
| Multiple Choice | `primary` (blue) | `text-primary`        |
| True/False      | teal             | `text-teal-600`       |
| Type Answer     | amber            | `text-amber-600`      |
| Video Question | violet        | `text-violet-600`     |
| _error state_   | red              | `text-red-600`        |

Multiple Choice reuses the app's theme `primary` so the most common type sits in the
product's own accent color; True/False and Type Answer take teal and amber to stay distinct
without introducing a second "action" blue. Video Question (2026-11-29) takes violet: the
one hue left that reads apart from blue, teal and amber and can't be mistaken for an error.

## Difficulty

Difficulty is the one other thing coloured by meaning, on the AI wizard's difficulty meter
(`DifficultySlider`), the catalogue's difficulty filter chips and the bars on a quiz card. It is a **heat ramp**, from the app's own blue at the easy end
to red at the hard end:

| Position        | Tone             |
|-----------------|------------------|
| easiest         | `primary` (blue) |
| next            | amber            |
| next            | orange           |
| hardest         | red              |

The tones go **by position, not by name**: the levels are the instance's own rows, easiest first,
and an admin may rename or add them, so `difficultyTone(index, count)` spreads the four tones over
however many there are, with the easiest always blue and the hardest always red. The source is
`src/pages/Dashboard/Pages/Quiz/components/difficulty-theme.ts`.

The filter chips (`difficultyChipTone`, 2026-12-23) start at green instead of blue: on the catalogue
a blue tint is what a chosen chip looks like, so *Easy* would read as already picked.

Red is also the error colour above. On the meter it sits beside amber and orange and reads as
"hottest"; anywhere a red difficulty could be taken for a validation error, don't use these tones.
Asked for on 2026-11-15, replacing a meter that was blue at every level.

## Single source of truth

All of this lives in one file:

    src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/question-type-theme.ts

`questionTypeTheme` maps each `QuestionType` to a `QuestionTypeTheme` of complete Tailwind
class strings (`accentText`, `cardBorder`, `cardSelected`, `selectedTint`, `surface`,
`previewBorder`, plus `label` and `Icon`). `questionErrorTheme` is the red override.

Two accessors read from it:

- `getQuestionTypeTheme(type)` — the full theme, used by the small panel cards
  (`SmallBaseQuestionCard`, `SmallQuestionHeader`).
- `getQuestionTypeStyles(type)` — a `{ borderColor, backgroundColor, previewBorderColor }`
  shape for the large editor cards. It's re-exported from
  `display-muiltiple-choice-question-card.tsx` so existing imports keep working.

Because both the small cards and the big editor card derive from this one map, they can't drift
apart — changing a hue is a one-line edit here and every card updates together.

> Class strings must stay **complete literals** (e.g. `"border-teal-500/30"`), never built by
> concatenation — Tailwind's JIT only generates classes it can see verbatim in source.

**One mirror exists, and it is deliberate.** The *fields* inside a question card — the big question
text box on a read-only card — are styled by `FIELD_THEMES` in `components/ui/form/field-variants.ts`,
which cannot import this file: `components/ui/` must not depend on `pages/`. So the per-type hues
are written twice, and the rule is that they change together in one commit. True/False was blue
there until 2026-09-16 while being teal here, which put a primary-blue question field in the middle
of a teal-bordered True/False card on every imported question — the type's colour stated loudest by
the card and contradicted by the control inside it. Type-the-Answer is still orange-500 there
against amber here; close enough that nobody has reported it, and the next thing to reconcile if
that map is touched.

## States, precisely

| State            | Frame                                             | Fill                 |
|------------------|---------------------------------------------------|----------------------|
| Resting          | `cardBorder` (hairline + solid left accent)       | none (small) / `surface` tint (big) |
| Hover (small)    | + `hover:bg-muted/40`, `hover:shadow-md`          | —                    |
| Selected (small) | `cardSelected` (solid border + `ring-1`)          | `selectedTint` (~6%) |
| Error            | red `cardBorder`/`cardSelected` + corner indicator| red tint             |

The card element supplies the widths (`border border-l-[3px]`); the theme supplies only
colors. Error on a new question also shows the existing floating `ErrorIndicator` badge.

## The image preview inherits the type hue — or falls back to `primary`

`MediaPicker` (`src/features/media/components/media-picker.tsx`) takes the frame's colors as one
complete class string, `frameClassName`. Inside the quiz builder, `display-base-quiz-question-card.tsx`
passes the question type's `cardBorder` and `surface`, so an attached image or clip is framed in that
type's hue like everything else on the card. (Its predecessor, `utils/Image-Upload.tsx`, built
`dark:${borderColor}` by interpolation, which the JIT never generated — CLAUDE.md, "Tailwind class
strings stay complete literals".)

The **standalone** question forms (the dashboard's Question page) don't pass `frameClassName`, so the
component's own defaults are what shows — and those defaults are `border-primary/30` /
`bg-primary/[0.04]`, the same shape the Multiple Choice theme uses. They used to be green, which
broke the rule at the top of this file twice over: green isn't a type hue, and a completed upload
isn't a *state* worth shouting about. Sitting next to the blue Submit button, it read as a second
competing accent. The success check badge is `bg-primary` for the same reason.

If you add a caller that frames an upload, pass the type hue when you have one and leave the
defaults alone when you don't.

## Adding a new question type

1. Add the value to the `QuestionType` enum (`src/types/question-types.ts`).
2. Add one `QuestionTypeTheme` entry in `question-type-theme.ts` (pick an unused hue, keep the
   same saturation pattern as the others) and register it in `QUESTION_TYPE_THEME`.
3. That's it for color — every small and large card picks it up. Build the card body
   components as usual.
