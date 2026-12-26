# Motion

**Every change in the UI that moves, adds or removes something on screen is animated — it never
snaps.** Stated 2026-10-17 as a standing rule for the whole app. A snap makes the user re-find
their place: the content they were reading jumps, and nothing tells them what changed or where it
came from. A short animation is that explanation.

**The burden is on leaving it out** (stated 2026-12-21). New or changed UI is animated without being
asked; a change that isn't has one of the reasons under "What not to animate", or a comment beside
the code saying why.

## What counts as a shift

Animate it if any of these happens:

- **Something appears or disappears** — an error line, a notice, a panel, a toast, an empty state
  replaced by content, a button that only shows in one state.
- **Something opens or closes** — an accordion, a disclosure, a drawer, a dialog, a sheet, a menu.
- **A list changes** — an item added, removed or reordered.
- **The view changes inside a flow** — a step to the next step, a list to its detail screen and
  back, one tab's panel to another's.
- **Content below moves** because something above it changed size. Animate the thing that changed,
  so what follows slides instead of jumping.

Not a shift: hover/focus colour changes (`transition-colors` is enough), typing into a field, and
the first paint of a page. A page *may* have an entrance (see "Page entrances") — it is never
required, and it must never hold content back.

## How

Use what is already installed, cheapest first:

| Case | Tool |
|---|---|
| Radix primitive opening/closing (Dialog, Sheet, Popover, Select, Accordion, Collapsible) | Its `data-[state=open]` / `data-[state=closed]` classes with `tailwindcss-animate` — `dialog.tsx` is the reference. A Collapsible uses the `collapsible-down`/`-up` keyframes, not `accordion-*` (they read different height variables; see `docs/quiz/quiz-analytics-page.md`, "Motion"). |
| Something entering | `animate-in fade-in-0 slide-in-from-top-1 duration-200` (`tailwindcss-animate`). |
| Something leaving, a height change that pushes content, list add/remove/reorder, screen-to-screen | `framer-motion`: `AnimatePresence` for exit, `layout` for the content that moves, `motion.div` for the rest. CSS alone can't animate an element that has already unmounted. |
| Content that swaps or grows in place, with something below it | `AnimatedHeight` (`src/common/AnimatedHeight.tsx`) round it, and `AnimatePresence mode="popLayout"` for what's inside. |
| A marker moving between choices (tabs, a segmented control) | Already in `Tabs` and `SegmentedControl`: one `layoutId` pill. |
| Columns opening or closing in a row | A `grid-template-columns` transition between lists of the **same length** (`0fr` for a closed column) — Host a board's Team cards. |

**Timing.** 150–200ms for small things (an error line, a badge, a chip); 200–300ms for panels and
screen changes. Ease-out entering, ease-in leaving. Longer than ~300ms and it starts to feel like
waiting.

**Direction means something.** Going deeper (list → detail, step 1 → step 2) enters from the right
or bottom; going back reverses it. Don't pick a direction per screen by taste.

## A sliding pill and AnimatePresence

A `layoutId` element that has moved once never reports to a surrounding `AnimatePresence` that it
has finished leaving, so with `mode="wait"` the next screen never comes: *Choose another board* on
Host a board left an empty page (2026-12-21), but only after a Team count or format had been picked.
`Tabs` and `SegmentedControl` render their pill under `<PresenceContext.Provider value={null}>`, which
takes it out of the wait. Do the same for any new `layoutId` element that can sit inside one
(`components/ui/__tests__/sliding-pill-presence.test.tsx`).

The same provider is the way out of a surrounding `initial={false}`, which stops not only the first
screen's own entrance but every entrance inside it, for as long as it stays: the quiz's 3-2-1 lost its
ripple and its pop until `QuizCountdown` stepped out (2026-12-22).

## Page entrances

A browse page — a grid or list the user arrives at to pick something — can arrive with an
entrance instead of appearing all at once. Stated 2026-10-30 for the quiz catalogue: the cards
settling in is part of how the page should feel. The rules that keep an entrance from reading
as lag:

- **It starts on the first frame.** The data is already cached when the page mounts (the route
  loader prefetched it — `loading-states.md` §6), so the entrance is the page arriving, not a
  curtain over a load. Never delay it to wait for something.
- **The first item settles by ~350ms, the last by ~550ms**, wherever the grid wraps. The
  catalogue used to take ~850ms (a whole-grid fade, then cards 50ms apart in DOM order) — the
  same motion, too slow, is exactly what felt laggy.
- **Stagger by diagonal, not by index.** A card's delay is its row plus its column, so each
  diagonal lands together and the wave runs top-left to bottom-right, the way the page is read.
  A 4-column page of 12 is 6 steps instead of 12. Cap the steps (6) so a one-column phone list
  doesn't make its last card wait.
- **Beats overlap**: the controls lead (fade and an 8px drop, ~280ms) and the cards follow 40ms
  behind. (A sidebar slid in from its edge as a third beat until the catalogue lost its sidebar,
  2026-11-23.) Ease out hard (easeOutQuint,
  `[0.22, 1, 0.36, 1]`) — the item is fast off the mark and lands softly.
- **Rise, grow slightly, fade**: 18px up, from 96% scale. More than that reads as bouncy.
- **Reduced motion**: a 150ms fade, everything at once.
- **Read reduced motion synchronously** (`useMediaQuery("(prefers-reduced-motion: reduce)")`).
  `usePrefersReducedMotion` corrects itself after the first frame, which starts the full
  entrance and then changes its target mid-flight.

`pages/Quiz/components/catalogue-motion.ts` is the reference implementation; copy its shape for
the next browse page rather than inventing timings.

### Shelves

The catalogue's sideways rows of cards above the grid (New picks, Try Associations boards —
`catalogue-shelf.tsx`, timings in `catalogue-motion.ts`). Stated 2026-12-10, after the shelves
had no entrance at all: they weren't prefetched, so each fetched cold after the page painted and
appeared at full size in one frame, above a grid that was mid-wave — every card under it jumped
down by the shelf's height.

- **Prefetched with the page.** The route loader warms both shelves' queries (the same builders
  the shelves read, `catalogue-query.ts`), boards only for whoever is shown them. So on arrival a
  shelf is part of the first render like the grid.
- **Cached on arrival: the panel fades (200ms), its cards run the wave along the row** — one row,
  so a card's step is its column, capped like the grid's. The panel itself doesn't move; a
  container moving with its contents is a second layer.
- **Cards grow and fade in place** (from 94%, from their left edge) — no rise, no slide. The row
  is a horizontal scroller, which clips vertically too, so a rise is cut off at the row's bottom;
  a slide pushes the last card past the row's end, where the scroller reads it as overflow.
- **Arriving late — fetched cold, or shown again when the filters are cleared — the panel opens
  from zero height** (280ms, easeOutQuint) so the grid slides down, and the cards follow. "Late"
  is a shelf that mounts more than 50ms after the page.
- **Hidden by a filter, it closes the same way** (`AnimatePresence`), and the grid slides up. The
  shelf keeps its last cards while it closes (`keepPreviousData`) — the filter that hides it also
  changes its query.
- **Reduced motion**: a 150ms fade, no height animation.

## Results entrance

The results page (`quiz-results/`, timings in `results-motion.ts`) is not a browse page and
breaks the ~550 ms rule on purpose: it is the payoff for the quiz, so it is staged around the
score rather than faded in. Stated 2026-12-02.

- **The frame is already there.** The title and the tabs don't animate; the score card rises in
  (the catalogue's rise, 300 ms) on the first frame.
- **The score counts up** from 0 (250 ms in, 850 ms, slowing as it lands) and pops as it lands;
  Correct, Incorrect and Timed out then arrive one after another (160 ms apart), each with its mark
  popping in, then the two stats under it rise in
  (the raw score counting too), then Try Again and New Quiz fade up at ~1700 ms.
- **Nothing waits on it.** The buttons can be pressed from the first frame; the motion only
  delays when they *look* settled. Screen readers get each number's final value, never the count.
- **Once per visit.** Leaving Overview for Question Review ends the entrance; coming back shows the
  numbers at rest. Question Review's rows rise in each time the tab opens, like a list.
- **Reduced motion**: a 150 ms fade, everything together, the numbers at their final values.

## Lists

- **When the results change** (another page, a filter), the new set enters with the same
  entrance as the page's arrival — the catalogue replays its wave.
- **Key the list on what it shows** (its item ids), not on the query that asked for it — see
  `loading-states.md` §6.2. With `keepPreviousData` the query changes first and the items a
  moment later; the entrance belongs to the new items.
- **Per-item `initial`/`animate`, not parent `variants`** for a list whose items change.
  framer-motion propagates variants only when the container mounts, so new children under an
  already-`visible` container stay at `hidden` forever.
- **A select's chevrons step one item at a time**, each step a smooth scroll, one every 500ms
  (`use-steady-scroll.ts`, 200ms until 2026-12-26). Radix's own moved an item every 50ms with no animation —
  too fast to stop on the one you wanted. The wheel and the keyboard stay native. A list long
  enough to need searching (the categories) is a `SearchableSelect` instead: a Popover with a
  search field and a natively scrolling list with the same chevrons, styled by the same `select-classes.ts`.

## What not to animate

- **`backdrop-filter`.** A blurred backdrop faded in makes the browser re-blur the page every
  frame, and it reads as the screen flickering — the add-question menu's backdrop did exactly that
  (removed 2026-10-17). A dim with no blur can fade; a blur appears with its dialog (Radix's
  overlay) or not at all. A popover menu needs no backdrop.
- **Something to make it "count" as animated.** The rule is that a change shouldn't snap, not that
  every change needs a backdrop, a bounce or a delay. If the element already arrives with an
  animation, don't add a second layer to it.
- **Anything that keeps moving after it has arrived**, unless it shows work in progress. The quiz toast
  had a countdown line and a shine that looped for as long as it was up, beside a question with a timer
  of its own. Since 2026-12-22 it catches the light once and holds still, and instead of counting down it
  waits while the pointer or the focus is on it (`TopNotification.tsx`).

## Drawers

Every side panel — the `Drawer` and `Sheet` primitives (`components/ui/drawer.tsx`, `sheet.tsx`):
the question bank's create and edit drawers, the account drawer, the filter sheets — slides in
over **450ms on easeOutCubic and out over 280ms on an ease-in** (`.slide-panel` in `global.css`,
which also holds the durations: Tailwind's scale has no 450, and an arbitrary `duration-[…]` is
ambiguous with tailwindcss-animate). That is longer than the 150–300ms rule on purpose: a panel
this size crosses half the screen, and at 300ms on the iOS sheet curve (tried first) it read as a
jump. The panel gets its own compositor layer (`will-change: transform`) for the slide, and under
reduced motion it fades in place.

Measured 2026-11-08 in a production build at 4× CPU, because the drawers read as laggy:

- They opened over 500ms on `ease-in-out`. Its slowest part is the start, exactly where the next
  point already cost frames, so the visible slide began late and half-way across.
- The click rendered the whole form before the browser could draw anything — 160–270ms for the
  multiple-choice form (~250ms of it the form body).
- A blanket `transition` class sat beside the keyframe slide, transitioning every property and
  firing `transitionend` work mid-slide. Removed.

**`FormDrawer` renders its form before the click** (`useWarmBody` in `form-drawer.tsx`): when the
pointer reaches the trigger, or it takes focus or a touch, the form renders into a detached
`<div>`, which is moved into the panel when it mounts. The click then only slides a panel that is
already complete — one 57–92ms task at 4× on the dev server, and nothing after. The form is
dropped 350ms after the drawer closes (a reopened drawer starts fresh) and 400ms after the
pointer leaves without opening (hovering down a table of edit buttons keeps no form per row).
Opened with nothing warm, it renders two frames after the panel.

**From the bottom** (`variant="bottom"`, 2026-12-02): the Video Question create and edit forms,
whose video editor doesn't fit 540px. About 80% of the screen each way (90% tall on a phone),
centred by `mx-auto` between `inset-x-0` — not a translate, which the slide animation owns — the top
corners rounded, the same slide and timings; its body scrolls between a header and footer that stay.

Two traps this works around, so don't "simplify" them away:

- **Not Radix `forceMount`.** A force-mounted closed dialog still runs `hideOthers` (aria-hides
  the whole page) and `RemoveScroll` (locks scrolling).
- **Radix judges "click outside" by the React tree.** The form is portalled in from outside
  `DrawerContent`'s tree, so without the `onPointerDownOutside` guard every click on it — and on
  a dropdown it opens — would close the drawer. The guard matches the press by its
  `pointerdown`, not by asking whether the clicked element is inside: Radix judges on the
  `click`, by which time a control that replaces itself ("Add an explanation" → its textarea)
  has left the page, and every such click closed the drawer until 2026-11-08. The form's autofocus also happened while
  detached, so `onOpenAutoFocus` focuses its first field.
- **A walkthrough over the page is outside the drawer.** `PageSpotlight` (the video cut editor's
  first-run guide) renders on `<body>`, where the modal's `pointer-events: none` reached it and
  where Radix judged every click on it "outside". The guide's root is `pointer-events-auto` and
  `data-page-spotlight`, which the guard lets through; Escape, while it is up, closes the guide and
  not the drawer.

The account drawer's first frame still waits ~100ms at 4× for its own render — small enough to
leave. A drawer whose body is heavier than a form should warm it the same way `FormDrawer` does.

## Page changes

A route change inside a dashboard fades the new page in over 200ms — `PageEnter` in
`src/layouts/dashboard-layout.tsx`, round whatever `main` renders. Enter only: an exit would need
the old page kept mounted after the router swapped it, which holds two pages (and their queries) at
once and fights pages with their own exits. Opacity only, run through the Web Animations API on
`pathname` — not a `key` remount, which would throw away a page's state on a param change, and not
`animate-in`, whose `transform` makes the wrapper the containing block for every `fixed` layer
inside for the length of the animation. A step *within* a page (the AI brief → review) is the
page's own entrance, not this.

## Reduced motion

Every animation honours `prefers-reduced-motion`. The change still happens — the element arrives
instead of travelling: drop the slide/scale and keep at most a short fade.

- Tailwind: `motion-reduce:animate-none` / `motion-reduce:transition-none`.
- framer-motion / JS: `usePrefersReducedMotion` (`src/hooks/use-prefers-reduced-motion.ts`).
- Plain CSS: an `@media (prefers-reduced-motion: reduce)` block, as the board animations in
  `global.css` do.

## Existing screens

Much of the app predates this rule and still snaps (error lines in forms among them). Fix one when
you touch it; new UI is built to the rule from the start.
