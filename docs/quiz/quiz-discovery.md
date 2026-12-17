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
2. **The filter bar**, pinned to the top of the scroll container as one block
   (`sticky top-[calc(-1*var(--header-height))]`: the header hides on scrolling down and the bar
   takes the very top; scrolling up, the header slides back in over it):
   - the search — `h-11`, on the page background with a faint border and the primary ring on focus
     (2026-11-29): the main way into the catalogue, no longer the height of a chip — then sort
     (from `sm`), and below `lg` a *Filters* button;
   - the categories: a round search button on the left that opens into a field (its width
     springs from the button's to the field's; tooltip *Search categories*) and filters the chips
     by name, accents ignored; then the chips, icon + name, multi-select, *All* clears them. The
     search sits outside the scroller, so the chips never shift under it. Each chip takes its
     category's colour on hover (`CATEGORY_HOVER_COLOURS` in catalogue-filter-bar.tsx — a trial,
     2026-11-26; the chosen state stays the primary);
   - Difficulty, Language and, for whoever can see boards, the format (*Any format* / Quizzes /
     Boards — a segmented control until 2026-11-29) as the app's `Select` (minimal variant, as the
     sort), one choice or *Any* (2026-11-26; they were checkbox menus), the live count ("24 quizzes", `aria-live`) and
     *Clear filters* when the visitor has chosen anything.

   **No *Unspecified*** among the categories, difficulties or languages, for anyone (2026-11-29;
   admins used to get them): it's the seeded internal default, not something to browse by. A quiz
   filed under it is still found by its title in the search.

   Below `lg`, *Filters* opens a bottom sheet with difficulty and language as chips (one each —
   tapping the chosen one goes back to any), format and sort, applied live, closed by *Show N
   quizzes*. The starting English (below) is not counted as a visitor's filter: it doesn't show
   *Clear filters* or hide the shelves.
3. **New picks** (`catalogue-shelf.tsx`) — the eight newest picked quizzes. Each shelf is its own
   panel (2026-11-29): `rounded-xl`, a hairline border, a flat `bg-muted/60` surface; the white
   cards keep their edge on it with their resting shadow. (A diagonal primary gradient was tried
   and dropped the same day: at its light corner it matched the cards and swallowed their edges.) Only on the unfiltered
   first page of the picked catalogue in its default order, and only when there is more than one
   page: on a catalogue that fits one page it would repeat the grid. Hidden below four quizzes.
4. **Try Associations boards** (titled *New: Associations boards* until 2026-11-29) — up to eight picked boards with a line saying what a board is
   and *See all boards* (sets the grid's Boards filter). Same conditions as New picks, minus the
   page count, and only for whoever can see boards (admins while the format is in preview), so
   releasing the format shows it to everyone. Shown with a single board.

   Both shelves are prefetched by the route loader with the grid, and enter, open and close as in
   [`motion.md`](../development/motion.md), "Shelves" (2026-12-10).
5. **All picked quizzes** (the heading appears when a shelf does), the grid — cards as in
   [`quiz-card.md`](./quiz-card.md), 1 / 2 / 3 / 4 columns — then the pagination.

**Sideways rows** — the category chips and both shelves — are `HorizontalScroller`
(`horizontal-scroller.tsx`): no scrollbar, a fade only at an edge with more beyond it — a mask on
the row itself, so whatever is behind it (the page, a shelf's panel) shows through (measured on
scroll and resize, so a row that fits shows none), and while a row that overflows is hovered, a
square arrow (`rounded-lg`, the app's usual corner; round until 2026-11-29) on each side that scrolls by most of a screenful — larger on the shelves (`h-11`) than
on the chips (`h-8`). At the end of the row its arrow stays in place, dimmed and inert, and takes
the click: when it used to disappear, the next click of someone clicking through opened the chip or
quiz underneath (2026-11-26). The rows don't loop: a looping row hides where it ends, and an
eight-card shelf would repeat itself. On touch there is no hover; the row is swiped and the fades
say which way.

**No results** names the filters that left nothing as removable chips, with *Clear all filters* —
never a bare "No quizzes found". The card fills the rest of the screen, down to the page's bottom
padding, without making the page scroll (the page is a flex column to the bottom; the card is
`flex-1` with a 16rem floor for short screens).

**Colour.** The page is `bg-background` (it was `bg-muted`, a blue tint, under tinted controls).
Everything is neutral; the primary tint marks only what is selected — a chip, a menu with choices,
the sheet's count — and the primary ring keyboard focus. The table is in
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

Both pickers default to the `Mixed Categories` sort option (`DEFAULT_SORT = "variety"` in
`quiz-sort.ts`, re-exported by `quiz-header.tsx`). Users can still switch to Newest/Oldest/A–Z;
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
| `src/pages/Quiz/components/quiz-header.tsx` | The "Mixed Categories" label and the sort menu. |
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
