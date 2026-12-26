# Quiz discovery: the "variety" ordering

> This file is about the **order** quizzes arrive in. What each one looks like once it gets
> there is [`quiz-card.md`](./quiz-card.md).

The quiz catalogue's first page is a new user's first impression of the app. Sorted by
`createdAt` (the old default), it showed whatever happened to be published last — often a
wall of one category — hiding the app's actual breadth. The **variety ordering** fixes
that: the default first page now interleaves categories, showing the newest quiz of
*each* category before the second of any.

## Where it applies

Both quiz pickers, which share the facet state (`useQuizFilterState` in
`src/pages/Quiz/components/quiz-filters/` — multi-select category/difficulty/language
serialized as `in` rules), the sort options (`quiz-sort.ts`) and the same defaults:

- **Single player** — `/choose-quiz` (`src/pages/Quiz/Quiz-Selection.tsx`), laid out as in
  "The page" below. Its own filter bar (`catalogue-filter-bar.tsx`) since 2026-11-23; the
  left sidebar and drawer (`QuizFilterPanel`) it had before are now only the lobby's and the
  play history's.
- **Multiplayer** — the lobby's quiz picker dialog
  (`src/pages/Quiz/Multiplayer/components/lobby/quiz-selection-dialog.tsx`);
  the panel sits behind a "Filters" toggle in its compact variant

## The page

Redesigned 2026-11-23 (`ui/quiz-selection-redesign`). Top to bottom:

1. **The heading row** — a square Back button (to `/choose-mode`), the h1 *Quizzes*, and
   **Picked / Community** as the app's `Tabs` (the dashboards' — the primary pill slides to the
   active one), right of the title from `sm`, full width under it on a phone (2026-11-29). It chooses
   which catalogue you're in, a level above every filter, so it sits with the title rather than
   among the filters, where it was one more grey segmented control.

   **What the two are** is said on the page itself (2026-11-29, `catalogue-scope-switch.tsx`): a
   popover pointing at the tabs on the first visit — *Two catalogues*: Picked, made or checked by
   our team; Community, published by players, not reviewed yet — with *Got it*. It opens 0.6s in,
   once the page has settled, and spotlights the tabs: the page behind dims and blurs
   (`bg-background/60`, `backdrop-blur-sm`) while the tabs stand above it. It takes no focus;
   *Got it* or any click elsewhere dismisses it, remembered per browser
   (`oxygen.catalogueTabsTipSeen`). In development it shows on every load, so whoever works on the
   page sees it. After that each tab has a tooltip with the same sentence, below the tabs (pointer
   devices only — Radix tooltips don't open on touch). The first switch to Community still shows its own notice:
   a heads-up about unchecked content, not an explanation.
2. **The search bar** — the search and a *Filters* button beside it. The only row pinned while
   scrolling: the header hides on scrolling down and the bar takes the very top; scrolling up, the
   header slides back in and the bar moves down under it (`--header-visible`, set by `Header.tsx`).
   Until 2026-12-26 the header covered the bar. Putting the search inside the header, where the
   wordmark is, was weighed and turned down: there is no room for it on a phone or tablet, and the
   controls would jump away from the cards they filter. The line under it shows only once cards pass
   beneath.
   - **One search** for quizzes and categories. The text searches quizzes live in the grid; categories
     whose names match (accents ignored, from two letters) are offered under the field, because the API
     searches titles and descriptions only. Picking one sets the category filter and clears the text. It
     is a combobox: arrows move, Enter picks only after an arrow, Escape closes.
   - ***Filters*** holds difficulty, language and, for whoever can see boards, the format, as chips, one
     choice each (pressing the chosen one goes back to any), applied live. The difficulty
     chips are coloured, green to red ("Colour" below). A popover from `lg`; below it
     a bottom sheet that also has the sort and is closed by *Show N quizzes*. Its number counts the
     visitor's own choices, not the starting English.
3. **The categories** — *All*, then a chip each, icon + name, multi-select, scrolling sideways. They
   scroll away with the page; the bar then grows a ***Categories*** button (icon only on a phone) with
   the same chips in a popover, so changing category never needs a trip back up. A chip takes its
   category's colour on hover (`CATEGORY_HOVER_COLOURS` — a trial, 2026-11-26; the chosen state stays
   the primary). Every chip on the page — categories, the choices in *Filters*, the applied filters —
   is `rounded-lg`, like the app's buttons (full pills until 2026-12-23).

   **No *Unspecified*** among the categories, difficulties or languages, for anyone (2026-11-29;
   admins used to get them): it's the seeded internal default, not something to browse by. A quiz
   filed under it is still found by its title in the search.
4. **New picks** (`catalogue-shelf.tsx`) — the eight newest picked quizzes. Each shelf is its own
   panel (2026-11-29): `rounded-xl`, a hairline border, a flat `bg-muted/60` surface; the white
   cards keep their edge on it with their resting shadow. (A diagonal primary gradient was tried
   and dropped the same day: at its light corner it matched the cards and swallowed their edges.) Only on the unfiltered
   first page of the picked catalogue in its default order, and only when there is more than one
   page: on a catalogue that fits one page it would repeat the grid. Hidden below four quizzes.
5. **Try Associations boards** (titled *New: Associations boards* until 2026-11-29) — up to eight picked boards with a line saying what a board is
   and *See all boards* (sets the grid's Boards filter). Same conditions as New picks, minus the
   page count, and only for whoever can see boards (admins while the format is in preview), so
   releasing the format shows it to everyone. Shown with a single board.

   Both shelves are prefetched by the route loader with the grid, and enter, open and close as in
   [`motion.md`](../development/motion.md), "Shelves" (2026-12-10).
6. **All picked quizzes** (the heading appears when a shelf does), then the **results bar**: how many
   ("24 quizzes", `aria-live`), a removable chip for each filter, *Clear all* when the visitor has
   chosen anything, and the sort (from `sm`). **The starting English has a chip too**: with the
   languages behind *Filters*, it is the only thing that says why a quiz isn't here.
7. The grid — cards as in [`quiz-card.md`](./quiz-card.md), 1 / 2 / 3 / 4 columns — then the pagination.

**Why the controls are in three places** (2026-12-22). They were one pinned block of three rows: a
search and the sort, a second search with the category chips, then three selects and the count. It read
as crowded — not for the number of filters, which is few, but because two searches and five menus had
the same weight, and the block kept about 150px of the screen. Each place now has one job: find, browse,
and read the result. The part with least evidence behind it is the *Filters* button, since hidden
controls are used less; if people miss it, difficulty and language go back beside the search.

**Sideways rows** — the category chips and both shelves — are `HorizontalScroller`
(`horizontal-scroller.tsx`): no scrollbar, a fade only at an edge with more beyond it — a mask on
the row itself, so whatever is behind it (the page, a shelf's panel) shows through (measured on
scroll and resize, so a row that fits shows none), and on a row that overflows, two square arrows
(`rounded-lg`, the app's usual corner; round until 2026-11-29) that each scroll by most of a
screenful. On the shelves they are large (`h-11`), one over each side of the row, shown while it is
hovered. On the chips they are small (`h-8`) and sit **beside** the row, as a pair at its right end,
always shown (`arrows="beside"`, 2026-12-23): a chip is about an arrow's size, so an arrow over the
row covered the first or last one, and *All* could barely be pressed. At the end of the row its arrow stays in place, dimmed and inert, and takes
the click: when it used to disappear, the next click of someone clicking through opened the chip or
quiz underneath (2026-11-26). The rows don't loop: a looping row hides where it ends, and an
eight-card shelf would repeat itself. On touch there is no hover; the row is swiped and the fades
say which way.

**No results** names the filters that left nothing as removable chips, with *Clear all filters* —
never a bare "No quizzes found". The card fills the rest of the screen, down to the page's bottom
padding, without making the page scroll (the page is a flex column to the bottom; the card is
`flex-1` with a 16rem floor for short screens).

**Colour.** The page is `bg-background` (it was `bg-muted`, a blue tint, under tinted controls).
Everything is neutral except difficulty: the bars on the cards, and the chips in *Filters* (2026-12-23,
to make them easier to spot): green, amber, orange, red, tinted with a dot at rest, solid with a check when chosen
(`difficultyChipTone`). Elsewhere the primary tint marks only what is selected — a chip, a button with choices
behind it — and the primary ring keyboard focus. The table is in
[`quiz-card.md`](./quiz-card.md) §5.

**Picked or community.** The tabs beside the title on `/choose-quiz` pick the half of the catalogue:
*Picked* (the default — house quizzes and community quizzes the team chose) or *Community*, the
first switch behind a one-time notice (`catalogue-scope-switch.tsx`, sent as `scope=` to
`/quiz/search`). The lobby's picker shows both halves: a host chooses for people they know. See
[`../media/moderation.md`](../media/moderation.md) §5.

### Getting to the pickers

- The header's **Play** link (`/choose-mode`, added 2026-09-20) — one item, from anywhere, for
  both singleplayer and multiplayer. Not "choose mode" + "select quiz": those are two steps of
  one flow, and the header runs out of room at 360px, which is this app's narrowest supported
  width (`RESPONSIVE.md`).
- The landing page's **Play** button also goes to `/choose-mode` (since 2026-10-06; it used to
  skip straight to `/choose-quiz`) — see [`../home/landing-page.md`](../home/landing-page.md).

### Opening the list on one category: `?category=<name>`

`/choose-quiz?category=Geography` opens the list with that category already selected. It is
matched by **name** (case- and spacing-insensitive, otherwise exact — "Film and TV" does not
match "Film & TV"), because ids differ between dev and live. Nothing in the app links with it
today — it was built for the landing page's old sample question, which is gone
([`../home/landing-page.md`](../home/landing-page.md)) — but it is tested and ready for any link
that wants a category-filtered list; build those with `categoryListPath()` from
`quiz-filters/category-param.ts`.

- The loader prefetches the categories (always, since 2026-10-30 — the filter panel needs them
  anyway), so the page can resolve the name on its first render and start with the filter
  already applied. With the param the first query has a filter, so the loader's page-1 prefetch
  doesn't match it and the page fetches its first results itself.
- **No category by that name**, or **the category has no public quizzes** → the list shows
  every quiz with a note ("No Mythology & Folklore quizzes yet — here's everything else.")
  instead of an empty page. The empty case is detected from the filtered result and cleared
  during render, so the empty grid never paints. The note goes away once the visitor filters
  or searches themselves.
- If the categories can't be loaded, the param is ignored rather than claiming the category
  doesn't exist.
- The param is read once, on arrival; after that the filters are the visitor's.

The same toolbar and panel also power the play history's filters
(`/my-dashboard/history`, see [user-stats-history.md](user-stats-history.md)). Two
extension points exist for that and are safe to reuse: `QuizToolbar` takes a
`sortOptions` map (value → label) in place of the catalogue's options, and
`QuizFilterPanel` renders `children` after its three facets. In the sidebar and drawer
the facets behave as an accordion — opening one closes the other — so two long lists
never stack into a scrolling panel; the compact multiplayer variant keeps them
independent because it lays them side by side.

Both pickers default to the variety order (`DEFAULT_SORT = "variety"` in `quiz-sort.ts`, re-exported
by `quiz-header.tsx`), shown as *Featured* — it was *Mixed Categories* until 2026-12-22, which beside
category filters read as one of them. Users can still switch to Newest/Oldest/A–Z;
the variety option is just the landing default. The two pickers do **not** share a cache
entry: `/choose-quiz` asks for the Picked half and the lobby for both (`scope`), so their keys
differ.

### Starting in English

> **Status: implemented (2026-11-10).**

Both pickers open with **English** ticked in the Language filter
(`quiz-filters/default-language.ts`). The first page is a new visitor's first impression, and most
of the catalogue is written for an English-speaking audience; a grid of quizzes in a language they
can't read is a worse start than a shorter grid. It is a real, visible filter, not a sort: the
visitor sees why the list is English and unticks it in one click.

- **The visitor's choice wins, and is remembered** in this browser (`localStorage`, key
  `oxygen.quiz-languages`) — ticking or unticking a language, or *Clear all*, which is remembered
  as "every language". From then on the default no longer applies, in either picker.
- **English is matched by name**, like `?category=`, because ids differ between dev and live. A
  site with no English row starts unfiltered.
- **No English quizzes in view** (only English narrows the list) → `/choose-quiz` drops the default
  and says *No English quizzes here yet — here's every language.* Not remembered, so English is
  tried again next visit.
- **Derived, not copied into state** (`useQuizFilterState`'s `languages` argument): the lobby
  dialog's languages can arrive after it mounts, and the default appears when they do.

**Why not by region yet:** Cloudflare can attach the visitor's country (`CF-IPCountry`), which
would let Kosovo and Albania start on Albanian. Not worth it while the catalogue has few
non-English quizzes — a regional default that finds nothing would only fall back to English.

### How `/choose-quiz` loads

The route loader (`loaders/quiz-selection.loader.tsx`) starts page 1, the three filter lookups
and the page's chunks together, and the page arrives with all of them cached — no loader of its
own. Page 1 waits for the language lookup, because it starts filtered to English (below) and only
the lookup knows English's id. The query is built in one place, `pages/Quiz/catalogue-query.ts`, by both the page and the
loader, so they can't drift onto different keys (they did until 2026-10-30; see
[`../development/loading-states.md`](../development/loading-states.md) §6). Changing page, filter,
sort or search keeps the current cards on screen, dimmed, until the next ones arrive
(`keepPreviousData`, §6.2 there).

The page arrives with an entrance (`components/catalogue-motion.ts`): the heading and the filter
bar drop into place, and the cards sweep in as a diagonal wave from the
top-left — settled by ~550ms, started on the first frame because the data is already there. The
same wave replays when the results change. When there is no data yet (a `?category=` arrival),
the grid is skeleton cards in the cards' own shape. Timings and why:
[`../development/motion.md`](../development/motion.md), "Page entrances".

## How it works

`variety` is a **pseudo sort field** — it is *not* in the `QuizFilterFields` whitelist,
because `FilterEngine` can only translate a sort into `ORDER BY column`, and variety
needs a *per-category rank*. The flow:

1. The client sends `sort=variety:desc` like any other sort (same wire format,
   see docs/quiz/filtering.md).
2. `FilterEngine` ignores the unknown field (its normal behaviour) and applies the
   default sort.
3. `QuizService.SearchQuizzesAsync` detects the pseudo field via
   `QuizVarietyOrdering.IsRequested(query.Sort)` and re-orders the already-filtered
   queryable with `QuizVarietyOrdering.Apply`.

`Apply` orders by each quiz's **recency rank within its category**, computed as a
correlated `COUNT` over the same filtered source (translates to SQL — no client-side
evaluation), then by recency overall, with `Id` as the tie-breaker:

```
rank(x) = COUNT(y in same category AND (y newer than x, ties broken by Id))
ORDER BY rank ASC, CreatedAt DESC, Id ASC
```

So the result reads: round 1 = newest quiz of every category (recency-ordered), round
2 = second-newest of every category, and so on. A page of 12 shows up to 12 different
categories. The tie-breaker keeps the ordering fully deterministic, which server-side
pagination requires — page 2 continues exactly where page 1 stopped.

Because the rank is computed over the **filtered** source, variety composes with
search and the category/difficulty/language facets (the facets are multi-select,
so an `in` filter over several categories still interleaves *those* categories;
narrowing to a single one simply degrades to newest-first, as the single-category
test asserts).

## Files

| File | Role |
|---|---|
| `OxygenBackend/QuizAPI/Controllers/Quizzes/QuizVarietyOrdering.cs` | `IsRequested` + the ordering itself. Pure LINQ, EF-translatable. |
| `OxygenBackend/QuizAPI/Controllers/Quizzes/Services/QuizServices/QuizService.cs` | Special-cases the pseudo field in `SearchQuizzesAsync`. |
| `src/pages/Quiz/components/quiz-sort.ts` | `SortOption "variety"`, `DEFAULT_SORT`, `SORT_RULES`. |
| `src/pages/Quiz/components/quiz-header.tsx` | The sort menu and its labels (`variety` is *Featured*). |
| `src/pages/Quiz/components/catalogue-filter-bar.tsx` | The search bar, the category chips and menu, the results bar. |
| `src/pages/Quiz/catalogue-query.ts` | `/choose-quiz`'s query, shared by the page and its route loader. |
| `OxygenBackend/QuizAPI.Tests/Discovery/QuizVarietyOrderingTests.cs` | Interleave, single-category fallback, determinism, `IsRequested` parsing. |

## Trade-offs & future ideas

- The correlated COUNT is O(n) subquery per row; fine at catalogue scale. If the
  catalogue grows large, replace with a raw `ROW_NUMBER() OVER (PARTITION BY
  "CategoryId" ORDER BY "CreatedAt" DESC)` query — same semantics, one window scan.
- Ordering is deterministic (deliberately, for pagination), so the first page is the
  same for everyone until new quizzes are published. If you later want rotation, add a
  seeded shuffle *within* each rank round rather than randomizing globally.
- The category chips (2026-11-23) are the "browse by category" strip; a per-category shelf would
  build on them once the catalogue has enough quizzes per category to fill one.
- **Category tiles** in place of the chips: one row of large tiles with the clay drawings
  (`cover-art/clay/`), the way for the page to look like nobody else's while working like everyone's.
  Waiting on content: worth it once about six categories have quizzes. It needs a quiz count per category
  from the API and drawings for the seeded categories without one (Sports and Mathematics first), and
  *New picks* would go, since both would push the grid below the fold.
