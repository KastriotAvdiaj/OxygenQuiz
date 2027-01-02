# Quiz-Playing Architecture (how a quiz is rendered and answered)

> For anyone — human or agent — about to change how quizzes are played. Read this first; it saves you
> from editing the wrong file or duplicating logic that already exists.
> Covers the **singleplayer** flow in detail and notes where **multiplayer** reuses the same parts.

---

> **Resume, abandonment and the "Session In Progress" screen** are a separate concern with their
> own document: [`session-lifecycle.md`](./session-lifecycle.md). Read that one before changing
> anything about what happens to a session while nobody is playing it.

## 1. The 60-second mental model

Playing a quiz is a top-down stack. State and the backend call live at the top; the bottom is dumb UI
that renders one question and reports the answer back up:

```
Router.tsx
  └─ QuizPageRouteWrapper      logged-in vs guest, guest gating
       └─ QuizPage             THE CONTROLLER — the only place that talks to the backend
            │   useQuizSession()   session state (current question, last result, resume)
            │   useSubmitAnswer()  POST /QuizSessions/answer
            └─ QuizInterface    page layout: Next/Finish button, auto-advance, "complete" screen
                 └─ QuestionDisplay   per-question shell + the switch on questionType ↓
                    ├─ MultipleChoiceQuestion   pick option(s)
                    ├─ TrueOrFalseQuestion      pick true/false
                    └─ TypeTheAnswerQuestion    type text
                         └─ QuizSubmitButton    ONE shared submit button for all three
```

The golden rule: **answers flow up, state flows down.** A question-type component never calls the API.
It calls `onSubmit(...)`, which bubbles up to `QuizPage.handleSubmitAnswer`, which fires the mutation.

---

## 2. What each file does

All paths are under `src/pages/Quiz/Sessions/`.

| File | Role |
| ---- | ---- |
| `components/.../quiz-page-route-wrapper.tsx` | Entry point. Decides logged-in (`QuizPage`) vs guest (`GuestQuizPage`) and handles the one-free-guest-quiz gate. See `docs/auth/guest-play.md`. |
| `components/.../quiz-page.tsx` | **The controller.** Wires `useQuizSession` + `useSubmitAnswer`, owns `handleSubmitAnswer` / `handleNextQuestion`, and picks between the loading / error / active-session screens and `QuizInterface`. The only component that submits to the backend. Keeps `ErrorScreen` inline; the other two full-screen states live in their own files below. |
| `components/quiz-loading-view.tsx` | **THE loading screen of this flow** — now a thin name over `PageLoading` (`components/ui/page-loading.tsx`), which is THE loading screen of the whole app. Sits one level above `quiz-taking-process/` and `quiz-results/` because both use it: `QuizPageRouteWrapper` and `SharedQuizRouteWrapper` while they resolve who is playing, `QuizPage` / `GuestQuizPage` while the session is created, `QuizInterface` before the first question, and both results wrappers. It exists only so the quiz flow can name what it is waiting for — **change the loading look in `PageLoading`**, and every waiting moment in the app follows. See [ADR 0015](../adr/0015-the-layout-owns-the-route-loading-boundary.md). Storied in `quiz-loading-view.stories.tsx`. |
| `components/.../active-session-view.tsx` | The **"Session In Progress"** fork — Resume / Start Fresh / Back, shown when the player already has an unfinished session for this quiz. **The clock does not stop here:** it replays the backend's resume catch-up locally once a second, so the question in flight counts down and the tally moves as questions expire ([`session-resume-screen.md`](./session-resume-screen.md)). Presentational; `isLoading` disables both actions while either request is in flight. Storied in `active-session-view.stories.tsx`. |
| `components/.../resume-projection.ts` | The local replay behind that screen: `projectResume()` mirrors `ResolveAndResumeAsync` for a given instant, `useResumeProjection()` re-evaluates it as the wall clock moves. A **prediction only** — the server redoes the walk on resume and its answer is the one that counts. |
| `../../hooks/use-quiz-session.ts` | The **state brain**: current question, last answer result, progress, resume / active-session logic. |
| `components/.../quiz-interface.tsx` | Page layout. Renders `QuestionDisplay`, the "Next / Finish" button and the auto-advance countdown, and owns the question-to-question swap (`AnimatePresence`, keyed on `quizQuestionId`). No answer logic. A null `currentQuestion` here means the first question of the session and nothing else — see §3d. |
| `components/.../question-display.tsx` | Per-question **shell + dispatcher**: timer, question card, media, "time's up" banner, the pinned verdict-and-Next panel under the answers (§4c), the double-submit guard, and the `switch (questionType)` that picks an input component. |
| `components/.../question-display-type-files/*.tsx` | The three **input components** (multiple-choice, true-or-false, type-the-answer). Each owns its own selection state and reports the answer via `onSubmit`. **Shared with multiplayer.** |
| `components/.../quiz-submit-button.tsx` | The **single Submit button** used by all three input components (and both modes). Owns styling, the loading spinner, the visibility rule, and the disabled logic. |
| `components/.../question-card.tsx` | The styled question-text card. Shared with the multiplayer match view. |
| `components/.../quiz-countdown.tsx` | The 3-2-1 before a new quiz's first question (§3d). |
| `components/.../feedback-display.tsx`, `quiz-timer.tsx` | The verdict line and the countdown timer. **Shared with multiplayer**, and it has its own contract — anchored deadline, primitive-only effect dependencies. Read [`quiz-timer.md`](./quiz-timer.md) before changing it. |
| `api/submit-answer.ts` | `useSubmitAnswer` mutation → `POST /QuizSessions/answer`, then invalidates the current-state query. |
| `api/get-current-state.ts`, `get-next-question.ts`, … | The rest of the session API surface. |

### Multiplayer reuses the leaves
`src/pages/Quiz/Multiplayer/components/game/multiplayer-question-view.tsx` imports the same three
input components and the same `QuestionCard`, running the same `switch`. It bridges its own submit into
the shared `onSubmit(optionId, text)` signature. **So a change to a question-type component or the
submit button affects both singleplayer and multiplayer** — verify both when editing them.

---

## 3. The submit path, step by step

1. User picks/types an answer inside a question-type component (local `useState`).
2. They click **Submit** (the shared `QuizSubmitButton`) — or use a shortcut (double-click an option,
   or press Enter in type-the-answer).
3. The component calls `onSubmit(selectedOptionId, submittedAnswer?)`.
4. `QuestionDisplay.handleSubmit` wraps it with a **double-submit guard** (`hasSubmittedRef`) so a
   late click and a timer expiry can't both fire.
5. It bubbles to `QuizPage.handleSubmitAnswer`, which calls the `useSubmitAnswer` mutation
   (`POST /QuizSessions/answer`).
6. On success, `useQuizSession` updates; instant feedback shows, then `QuizInterface` auto-advances (or
   the user clicks Next/Finish). The countdown is 3 s, or longer for a result carrying the question's
   explanation — scaled to its length and capped by the `readingAllowanceSeconds` the server sent
   ([question-explanations.md](question-explanations.md),
   [ADR 0042](../adr/0042-the-feedback-screen-cannot-outwait-the-session-deadline.md)).

Timeouts: `QuestionDisplay.handleTimeUp` submits `onSubmit(null, undefined, true)` once, shows the
"Time's Up" banner. With instant feedback the options are judged as after an answer, except that the
unsubmitted pick counts as any other wrong option rather than as the player's wrong answer.

---

## 3a. Option order is decided at serve time

Answer options are all as tall as the tallest one, so a long answer doesn't stand out. On a phone, where
they stack, that holds until one needs three lines; then each keeps its own height, or the last would sit
under Submit (`multiple-choice-question.tsx`).

Answer options are **not** shown in the order they are stored. `EntityMappers.ToCurrentQuestionDto`
(single-player) and `MatchOrchestrator.LoadRoundQuestionsAsync` (multiplayer) both run them through
`DeterministicShuffle` before they reach the client.

This exists because stored order is authoring order, and authoring order is biased: measured
2026-09-01, **67.9% of stored questions had the correct answer first**, because that is how models
write them and nothing in the pipeline had an opinion about order. Full reasoning in
[`../adr/0006-answer-order-is-shuffled-at-serve-time.md`](../adr/0006-answer-order-is-shuffled-at-serve-time.md).

Three things to know before touching this:

- **The order is seeded, not random.** Single-player is seeded by session + quiz-question id, because
  this DTO is rebuilt on every poll, resume and reconnect — a plain `Random` would slide the options
  around while the player was reading them. Multiplayer seeds once per match so every player sees the
  same board. Do not "simplify" either to `Random` or to a `string.GetHashCode()` seed; both are
  covered by a pinned test that explains why.
- **Positions mean nothing; ids mean everything.** Submission is by `SelectedOptionId`, never by
  index. Any new client code that reasons about "the second option" is a bug waiting for the next
  reshuffle.
- **True/False is exempt** and stays True-then-False.

`Quiz.ShuffleQuestions` is applied at the same two seams, seeded the same way. It had been dead
since the initial migration — a column, a DTO field and a visible checkbox that no code ever read.

## 3b. The loading screen, and the gate that used to hide it

There is **one** loading component — `quiz-loading-view.tsx` — rendered from three places.
What decides which of them you are looking at is the pages' early-return gate, and that gate
used to be wrong.

**The bug.** `useQuizSession` derives:

```ts
const isInitialLoading =
  (!quizSession || !currentQuestion) && !error && !existingActiveSession;
```

and `fetchNextQuestion` clears the question **before** it requests:

```ts
setLastAnswerResult(null);
setCurrentQuestion(null);
```

`QuizPage` returned early on `isInitialLoading`, so every click of **Next** matched it. The
player got a full-screen card — no header, no leave button, the whole layout gone — and
`QuizInterface` was never rendered without a question, which made its own loading branch
dead code. `GuestQuizPage` had the identical gate.

**The fix.** Both pages now gate on the session alone:

```ts
if (!quizSession && !error) return <QuizLoadingView ... />;
```

So:

| Moment | Who renders it | Screen-reader label |
| ------ | -------------- | ------------------- |
| Creating / resolving the session | `QuizPage`, `GuestQuizPage` (full screen) | "Loading your quiz" |
| The first question of a session | `QuizInterface` (the only time it has no question — see §3d) | "Loading the first question" |
| Fetching the finished session | `QuizResultsRouteWrapper`, `GuestQuizResultsRouteWrapper` (full screen) | "Loading your results" |

`isInitialLoading` is still returned by both hooks (the guest hook's tests use it) but is
marked `@deprecated` for gating: it means "no question on screen", which is not the same
question as "are we still starting up".

**All three show the same word.** Which wait it is lives in the `label`, where a screen reader
will use it; on screen it is "LOADING" every time, because the visible difference between three
loaders a second apart is noise, not information.

### Why it is not a split-flap board

It was a board for a while — `SplitFlapText`, dark tiles in both themes, a second per flip. It
is a good effect and it was the wrong one here, for a reason that only shows up in the running
app rather than in a story:

`QuizPageRouteWrapper` renders a `LoadingWave` while it works out logged-in vs guest, and only
then mounts `QuizPage`. So entering a quiz played **LoadingWave → board → board**, three waits
inside about a second and a half, in two visual languages. Each handover read as something new
happening rather than the same wait continuing. On a fast connection the board also never got
past its first flip, so the effect it exists for never actually played.

`LoadingWave` was what the app waited with everywhere else — the Provider boot screen, the
dashboard lists, the profile panels, the multiplayer quiz picker. It has since been replaced
everywhere, this flow included, by `BlobLoader`; the argument is unchanged — one loader, one
look ([`../development/loading-states.md`](../development/loading-states.md)).

Matching it by hand did not hold. Each of the three waits above picked its own `size` and its
own centring, and the app shell's boot screen — the one they hand over *from* — picked `xl`
while the quiz flow picked `lg` with `py-16`. So the word still shrank by 40% and moved down
the screen on the way into a quiz; the handover was invisible only between the two call sites
that happened to agree. The size is no longer a call-site decision: every full-page wait
renders `PageLoading`, which owns the size, the centring and the appearance delay. See
[ADR 0015](../adr/0015-the-layout-owns-the-route-loading-boundary.md).

The board was not deleted. It is `SplitFlapLoader` in `components/ui`, storied, for a moment
that wants a set-piece rather than a spinner. If you use it, remember it only animates on a
phrase *change* — a single-entry `words` array renders a board that never moves.

**If you change the loading look:** edit `quiz-loading-view.tsx`, not the call sites.

---

## 3c. The results page is anchored to the top, not centred

Both results wrappers used to open with `<div className="h-64 pt-[4rem]">`. `h-64` is a
**fixed 16rem**, so `QuizResults`' own `flex-1` had no flex parent to grow inside and no
height to grow into: the content spilled out of a 16rem box pinned under the header, and the
rest of the screen was dead background. That is the empty half of the screenshot in every
"results page looks unfinished" report.

The wrappers are now `flex flex-1 flex-col pt-[var(--header-height,4rem)]` — a real column
in the shell's viewport (the padding clears the OVERLAY header these routes use, read from
the shell's own variable rather than a hard-coded 4rem). `QuizResults` is `flex flex-1
w-full`, and its inner container is **anchored to the top**: `mx-auto`, a gap above it that
follows the screen's height.

It was centred with `m-auto` until 2026-12-02. That put the Overview mid-screen, but the
title and the tabs then moved with the length of whichever tab was open: switching to
Question Review (taller) jumped them up, out from under the pointer of someone about to
switch back. Now they stay put and each tab's content runs on below them. Don't
centre this page on either axis again: `justify-center` / `items-center` also clip the top
of a tall tab.

**Sized by the screen's height** (2026-12-26). The Overview was one small size everywhere, in a
narrower column than its own tabs. Title, tabs, score and stats now share the quiz's width
(`max-w-5xl`), and from `sm` the type and the gaps are `clamp(…dvh…)`: large on a tall screen,
smaller on a short one, so on a tablet or laptop the whole Overview and its buttons are on screen
without scrolling. Checked at 1366×625, 1024×690, 1180×750, 1440×730, 768×950 and 1920×950. Adding
a row here means taking the room from the others: measure again at 1366×625, the tightest. A match's
standings and Question Review are lists, and do scroll.

A small *Quiz results* (*Match results* after a match) sits over the title since 2026-12-29: alone, a
quiz's title didn't say what the page was. **Question Review is sized the same way there** (its
`large` prop); the history's side panel and the lobby's review dialog are narrow and keep the small
size. Since 2027-01-02 it is a step smaller there and its column is `max-w-3xl`: at the page's full width, with
the question at up to 28px, it was tiring to read. Its question numbers and arrows are above the card, so they stay under the pointer when one
question is longer than the last.

---

## 3d. There is no between-questions loading state

Pressing Next used to blank the stage for a round trip. Every attempt to make that feel better
— a centred card, then a split-flap board, then a pair of sliding doors — was decoration over
a hole the client dug for itself:

```ts
// fetchNextQuestion, before
setLastAnswerResult(null);
setCurrentQuestion(null);   // ← the hole
getNextQuestionMutation.mutate(...)
```

It threw the current question away *before* asking for the next one. Nothing clears up front
any more. `currentQuestion` and `lastAnswerResult` are replaced in `onSuccess`, so the question
the player is looking at stays until there is a replacement to put in its place. There is no
empty state, so there is nothing to cover: a slow network simply holds the feedback screen a
beat longer.

**What the player sees.** Answer → feedback → the answered card lifts away and fades (0.2s) as
the next one rises into the same place from a little below (`AnimatePresence mode="popLayout"`,
keyed on `quizQuestionId`). `popLayout` matters: with `mode="wait"` the incoming card would wait
for the outgoing one and you would be back to an empty stage between the two.

Until 2026-11-26 the swap was **dealt**: the next card flew in from the right, tilted 5° and
settling level, as the answered one was thrown off to the left. It made the swap the loudest
moment of the quiz. The swap is now quick and straight, and the new question announces itself
instead — see "How a question arrives" below.

Arriving decelerates (0.4s, ease-out), leaving accelerates; opacity is quicker than the travel so
the card is solid for most of its rise. Under `prefers-reduced-motion` the swap is a cross-fade.

### How a question arrives

Three beats, in `question-display.tsx` with their timings in `question-reveal.ts`
(2026-11-26):

1. **The card** — the timer and the question card's background, fading and growing from 97%
   (0.28s). The card is empty for a moment.
2. **The text, word by word** (`QuestionCard typeIn` → `RisingText`,
   `src/common/Effect-Related/RisingText.tsx`). Each word starts half an em to the left and one em
   below its place, faded out, and rises into it (0.42s, ease-out), the next word 70ms later — so
   the line builds left to right as it is read. Long questions step faster so the last word starts
   within 0.7s whatever the length. The text is laid out in full from the first frame, so nothing
   reflows and the card never changes height; each word is a CSS animation on its own delay
   (`.rise-word` in `global.css`), so nothing re-renders while it plays. Screen readers get the
   whole text at once from an `sr-only` copy.
3. **Everything you answer with**, as the text settles (`revealAfterTyping`): the media, the
   answers and the Submit button pop up (`answerEntrance`), the answers 60ms apart. A pop rises
   from 16px below, past its place by 5px, and settles back down onto it — keyframes, quick up
   and soft down, 0.34s. The same pop brings in the timer with the card, and the feedback and
   Next after an answer. The answer components take a `revealDelay` for
   this; the multiplayer match passes none and keeps its old timing, and its `QuestionCard` shows
   the text at once (`typeIn` is off by default).

**The answers take no input until the last one has settled** (`answersSettledAt`): the answers'
wrapper is `inert` until then, so a click, tap or keypress can't land on an answer still rising
into place under the pointer. Under reduced motion nothing waits.

The timer runs from the moment the question is on screen, as before — the reveal costs a player
about a second on a long question. Under reduced motion all three arrive together, and
`MotionConfig reducedMotion="user"` on the quiz screen turns every pop into a plain fade.

**The only loading left is a spinner in the Next button** (`isFetchingNextQuestion`). The
question never leaves the screen, so a slow connection needs nothing more than that.

`QuizInterface` still renders the loading board in exactly one case: a session with no question yet
and no countdown — a resumed one, or a quiz of videos.

### 3-2-1 before the first question

A new quiz opens on `QuizCountdown` (2026-12-22): the title, *First question coming up*, 3-2-1, *Start
now* for whoever has seen it before. The first question used to appear with its clock already running.

- **The countdown comes before the request, not after.** `next-question` stamps
  `CurrentQuestionStartTime`, so the clock starts when the question is handed over. The hooks therefore
  create the session, set `countsDown`, and fetch nothing until `beginQuiz`. Counting down over a question
  already fetched would spend three seconds of the player's answer time.
- **"GO" stays up until the question lands,** so there is no loading screen in between; after ~1s it says
  it is loading.
- **Not when resuming** — that question's clock is already running — **nor for a quiz of videos**
  (`allWhatHappensNext`), where every clip has a 3-2-1 of its own. A *mixed* quiz that opens on a video
  counts down twice; the session doesn't say what its first question is.
- A reload during the countdown resumes the session, straight into the question.

- **"GO" is held for 0.6 s before the request.** On a fast connection the question lands at once, and the
  end of the countdown would never be seen.

The dial (`CountdownDial`, also the multiplayer match's) moves once per beat: the ring clicks round by a
third, the number springs in on a lifted edge, a ripple leaves; "GO" turns green and throws a few dots.

### What this changed, and why

**The question number moves on arrival.** It used to be bumped next to the `fetchNextQuestion`
call, which would now read "3 of 10" over question 2 for the length of the request. Both hooks
bump it in `onSuccess` instead, and `currentQuestionNumber` therefore starts at **0** — it
counts questions on screen, not questions asked for. `activateSession` seeds it one below the
question it is about to fetch for the same reason.

**Next is gated while a fetch is in flight.** With the question still on screen the button is
still there, and a second click fires a second `next-question` — which the backend answers with
"An answer for the current question is still pending", because `GetNextQuestionAsync` only runs
`WHERE CurrentQuizQuestionId == null`. That is an error screen in the middle of a working quiz.
`handleNextQuestion` returns early and the button is disabled.

**The auto-advance countdown depends on primitives only.** It used to list `onNextQuestion` in
its deps, and both pages hand it a fresh closure every render. That was survivable when
`lastAnswerResult` was nulled immediately; now that the feedback screen stays up for the whole
fetch, a re-render would re-arm a three-second timer that fires another request. The callback
lives in a ref and the effect depends on `[answerId, showInstantFeedback, isQuizComplete,
isFetchingNextQuestion, advanceSeconds]` — the same rule `quiz-timer.md` argues for the timer.
`advanceSeconds` is a number derived from the result during render for exactly that reason: the
result object itself would be a dependency that changes identity on every update.

**Think-time and the clock need no special handling.** The question is visible for its whole
life now, so `questionShownAtRef` on mount is accurate, and the countdown ticking from mount
agrees with a server that started counting when it served the question.

### Why not prefetch

The obvious alternative — fetch question N+1 while the player answers N — needs a backend
change. `GetNextQuestionAsync` stamps `CurrentQuestionStartTime` and refuses to run while a
question is pending, so asking early would start the next question's clock early. Holding costs
nothing and needs no server work.

`overflow-x-clip` on the content area keeps a card sliding out from giving the app shell a
horizontal scrollbar. Not `overflow-x-hidden`: hidden on one axis turns the other into a scroll
container, which clips the feedback panel and the timer's glow.

Under `prefers-reduced-motion` the slide distance drops to 0 and the swap is a cross-fade.

---

## 4. Why there is ONE submit button now (and why there used to be three)

Each question-type component used to render its **own** copy of the Submit button — same styling, same
spinner, same visibility guard, same disabled logic. That's a DRY violation, and the copies had already
drifted (the multiple-choice button carried padding the others didn't). "Change the submit button"
meant editing three files and hoping you caught them all.

The fix separates two concerns that were tangled together:

- **Type-specific** (stays in each component): *what is the current answer, and is it valid?* Expressed
  as the `canSubmit` boolean and what `onSubmit` submits.
- **Shared** (now in `QuizSubmitButton`): *the button UI, spinner, label, when it's visible, and the
  disabled state.*

So a question-type component now ends with:

```tsx
<QuizSubmitButton
  onSubmit={submitSelection}
  canSubmit={selectedIds.length > 0}
  isSubmitting={isSubmitting}
  answered={isAnswered}
  isTimedOut={isTimedOut}
  hint={/* optional helper line */}
/>
```

### If you add a new question type
1. Create a component in `question-display-type-files/` that owns its selection state.
2. Report the answer with `onSubmit(optionId, text?)`; end with a `<QuizSubmitButton>`.
3. Add a `case` to the `switch` in **both** `question-display.tsx` (singleplayer) and
   `multiplayer-question-view.tsx` (multiplayer).

### Want to restyle the Submit button, spinner, or "Submitting…" text?
Edit **only** `quiz-submit-button.tsx`. All types and both modes update at once.


---

## 4c. Fitting one screen: the pinned answer bar

A question with a picture did not fit a laptop screen. At ~900px of viewport the timer, the card, a
256px image, the *Choose one* pill and four answers came to ~980px, and Submit was under the fold.
After answering it was worse: the verdict and the explanation were two boxes **between the media and
the answers**, which pushed the answers the player had just clicked down the page and took Next off
it (2026-12-10).

Two fixes, in this order of importance:

1. **The action is pinned, not just squeezed.** `QuizSubmitButton` is `sticky bottom-0` (prop
   `pinned`, on by default; the full-screen what-happens-next stage turns it off). After the answer,
   `QuestionDisplay` renders the verdict (`FeedbackDisplay`) and Next (`footer`, passed in by
   `QuizInterface`) on one line **under the answers**, sticky the same way. This is the answer bar
   of Duolingo and most quiz apps: however long the question or tall the picture, the thing to press
   is on screen. Where everything fits, sticky does nothing and the panel sits in place. Its
   background is a fade to the page colour, so it shows only when answers scroll under it.
2. **Density on short screens.** The `short:` variant (`max-height: 860px`, docs/RESPONSIVE.md)
   steps down the page padding, the gaps, the question card's padding and type, the answer padding
   and the md countdown ring (shared with Associations and Duel, which want the same). Question media
   is capped at `min(16rem, 26dvh)` (video `min(18rem, 32dvh)`; a picture on a phone: below), so the picture
   gives way before the answers do. Above 860px the page padding and gaps follow the height
   (`clamp(…dvh…)`) instead of jumping to their full size: until 2027-01-02 a picture question on a window
   861–948px tall was up to 78px too long, and scrolled with nothing below it. Measured with the
   `WithPicture` story at 1900×900, 1440×870, 1366×768 and 1280×680 (6px to spare, the tightest).

### On a phone

An iPhone X has 812px, but the browser's address bar and toolbar leave the page about 630–640. There a
picture question was 137px too tall and the third and fourth answers were under Submit (2027-01-02). `dvh`
is the height *between* the bars, and it follows them, so the sizes below use it. Under `sm`:

- **One top row**: Leave at the left, the timer in the middle at the same size (`h-12`; the ring's
  `question` size, without "sec"), Report at the right. They were three rows. Leave stays in
  `QuizInterface`, so it doesn't come and go with each question: it is positioned over the row
  `QuestionDisplay` starts with. A Video question has no such row and keeps Leave on its own.
- **The picture gets what is left**: `clamp(6rem, 100dvh - 34rem, 14rem)`. The 34rem is everything else, with
  a question on two lines and four one-line answers: **change a height on this screen and that number
  changes too**. It is scaled, never cropped. More text or more answers scroll, and the last answer clears Submit.
- **Everything a step smaller**: the question, the gaps, Submit's bar, and the answers (45px tall, not 50).
- The rest is centred under the top row, so a short question doesn't leave the bottom half empty.

From `sm` up nothing changed. The `FitsAPhone` story measures this at 375×630 and fails if the page scrolls or
Submit covers an answer. Multiplayer shares the pieces and the row (the counts at the left, the players at the
right); it keeps the site header, so its picture gets `100dvh - 36.5rem`, no less than 5.5rem.

**Nothing moves when an answer is picked.** The screen is centred, so the line under Submit (*Click the
same option again to lock in*) keeps its place from the start (`hint={null}`): appearing, it used to push
the question and the answers up under the pointer (2026-12-26). The verdict's bar is as tall as Submit and that
line were, so submitting moves nothing either, unless there is an explanation to show.

**The verdict has no box** (2026-12-22). The answers turn green and red themselves, so a coloured panel
under them said it twice and took the room. It is now a word on Next's line — mark, *Correct!*, the answer
time and "next in 3s" on the left, Next on the right — with the explanation in a quiet note above. The word
stays because colour alone doesn't tell everyone, and it is what a screen reader hears (`role="status"` on
the word only, not on the ticking seconds).

**One mark per answer**: a plain ✓ or ✕ in the option's own circle on the left (`AnswerOptionMark`; the
typed answer and the verdict use `AnswerMark`). There were two, the second an outlined circle at the right.

### The answers' look

`AnswerOption` (`answer-option.tsx`) is one answer for multiple choice and True / False, in both modes
(2026-12-26). What each option is comes from `answerState` (`answer-state.ts`):

| State | When | Look |
|---|---|---|
| `idle` / `selected` | before submitting | card / solid primary |
| `correct` | the right one, picked or not | solid green, ✓ |
| `wrongPick` | the player's wrong answer | solid red, ✕ |
| `wrong` | every other wrong option | muted red, ✕ |

So the two that make up the result are solid and the rest recede. Without the key (the API didn't send it)
an option nobody picked stays `idle`: it can't be called wrong.

They stand on an edge and go down when pressed, like a `LiftedButton`; the question card stays flat, since
in this app raised means pressable.

**Large type.** The question's size steps with its length (`questionSize` in `question-card.tsx`), so a short
one is as large as it can be and a paragraph still fits. Question and answers step down when there is a
picture or clip, and the answers when one of them is a sentence. The stage is `max-w-5xl` (a video question stays at
`max-w-3xl`: its height follows its width). The laptop sizes are `sm:short:`, not `short:`, because most
phones are under 860px tall too.

Sticky works here because nothing between the panel and the app shell's scroll container
(`.app-shell-viewport`) is a scroll container: the content area is `overflow-x-clip`, not
`overflow-x-hidden` — see §3d. Changing that to `hidden` silently un-pins both bars.

---

## 4a. Leaving, and why finishing replaces history

The play route hides the site header (it ate a row of viewport on phones and pushed the submit
button below the fold), so the quiz has to provide its own exits. There are two.

**`QuizLeaveButton`** sits at the top of `QuizInterface` and confirms before it goes. Leaving does
**not** abandon the session — no API call — so the player comes back to the existing "Session In
Progress" screen and can resume or start fresh. That is why the dialog says progress is saved
rather than warning about losing it; if leaving should ever abandon instead, the call and the
wording have to change together.

**Finishing navigates with `replace: true`**, in all seven places the play flow reaches a results
route. This is not a tidiness preference. `useQuizSession` creates a new session on mount, so while
the play entry stayed in history, one Back press from the results page silently began another
attempt — a player checking the quiz list found themselves a question into a quiz they had not
chosen to start. Replacing means Back from results goes to wherever they were before playing.

Anything new that sends a player from `/quiz/:quizId/play` to a results route must replace too. A
plain `navigate()` there reopens the hole.

## 4b. Ending a session nobody came back to

A session that is left mid-question has to be closed by something. Two things do it, and they
share one implementation on purpose — `SessionAbandonmentService`:

| Trigger | Where | When |
| --- | --- | --- |
| **Lazily**, when the player returns | `ResolveAndResumeAsync` → `IsSessionAbandonedAsync` | The moment they press Resume |
| **Actively**, on a schedule | `AbandonedSessionSweeper`, a Hangfire recurring job (`abandoned-session-sweep`, every 5 minutes) | Whether or not anyone returns |

Real-account sessions are marked abandoned with a reason and a timestamp; guest sessions are
**deleted** along with their answers, which is the guarantee
[`../auth/guest-play.md`](../auth/guest-play.md) makes about them.

**Neither of these worked until 2026-09-10, and the way they failed is worth recording.**

The scheduled half did not exist. A `QuizSessionCleanupService : BackgroundService` was written
for it — a complete implementation, with its own copy of the timeout arithmetic — and was never
passed to `AddHostedService`. There is no such call anywhere in this project, because recurring
work goes through Hangfire (`ImageCleanUpService`, `AiReservationSweeper`). So it had never run,
not once, and nothing about that was visible: the class compiled, the file looked maintained, and
its logging was never absent from anywhere anyone was reading. The consequences were that stale
sessions accumulated indefinitely — and with `MaxConcurrentSessionsPerUser = 1`, each one blocked
that player from restarting that quiz — and that abandoned guest sessions were never deleted at
all, contrary to what guest-play.md promised.

The lazy half existed and threw. `BuildCompletedResult` mapped the loaded `QuizSession` entity
with `session.ToDto()`, the compiled in-memory twin of `QuizSessionMappers.ProjectSession` — an
expression written for SQL, which walks `Quiz.Category.Name` and `UserAnswer.QuizQuestion`.
Neither is in the resume query's Include chain. In SQL they are joins; compiled and run against an
entity they are null dereferences, so **every abandoned-session resume threw
`NullReferenceException` from inside the mapper**, after the session had already been committed as
abandoned. The same method's third exit had been doing it correctly through the SQL projection all
along. That compiled twin is now deleted; see the note at the bottom of `Mapping/EntityMappers.cs`.

So: a scheduled job that never ran, and a fallback that crashed when it did. The pattern to take
away is that **both were single points of failure that fail silently** — one by never executing,
one by executing on a path nobody reaches in testing. When something is meant to happen "later or
on demand", check that either path has ever actually happened.

The timeouts these two share have their own constraint — they must not be shorter than the
catch-up walk's reach, or the resume screen offers something the server refuses. That is
[`../adr/0008-abandonment-cannot-outrun-the-catch-up-walk.md`](../adr/0008-abandonment-cannot-outrun-the-catch-up-walk.md).

## 5. Known rough edges (good first cleanups)

These are pre-existing and safe to tidy when you're in the area:

- **Dead/commented code** in `quiz-interface.tsx` (the `QuizProgress` header, unused props like
  `currentQuestionNumber` / `totalQuestions` / `completedAnswers`) and stray `// variant="fancy"`.
- **`console.log("Submitting answer")`** left in `api/submit-answer.ts` — drop before production.
- **True/False option IDs (fixed — kept here as a record).** `true-or-false-question.tsx` used to find
  its options with `id === 1` (true) / `id === 2` (false). Those are **synthetic** ids the API fabricates
  for T/F questions (a `TrueFalseQuestion` stores no options) — not database ids — but the `1`/`2`
  contract was duplicated as bare literals across `EntityMappers.ToCurrentQuestionDto` (send),
  `SubmitAnswerService.NormalizeTrueFalseAnswer` (grade), and the front-end, with nothing keeping them
  in sync. It's now defined once in `Models/Questions/TrueFalseOption.cs` and consumed by both backend
  sites; the front-end no longer hard-codes ids at all — it identifies the options by their text and
  submits whichever id the API sent. This also fixed a real bug: T/F feedback compared against
  `correctOptionId` (never sent for T/F), so the correct option wasn't highlighted on a wrong answer;
  it now keys off the `correctAnswer` ("True"/"False") string, matching how multiple-choice works.
- **A fuller refactor** is possible: `QuestionDisplay` already receives each type's current answer via
  the `onSelectionChange` channel (currently a no-op). Storing that would let `QuestionDisplay` render
  the single submit button itself and make the type components pure inputs. Not done yet — the shared
  `QuizSubmitButton` is the low-risk first step.
