# Video questions — a video stops, a question is asked, the video plays on with the answer

A player starts a Classic quiz. A short video plays: Old Faithful steams and starts to bubble. It
freezes. *How high does it erupt?* — four options pop up over the frozen frame. The player picks
one, the options fade out, the video plays on and shows the eruption, and only then do they see
whether they were right. The answer is *in the footage*: the player watches it happen. This doc is
how the question type behaves and why; the video behind it — upload or free library, cut, storage —
is [`../media/video-cuts.md`](../media/video-cuts.md) and
[`../media/free-video-sources.md`](../media/free-video-sources.md), the vocabulary is the glossary's
"Video questions", and the decision to make it a question type is
[ADR 0048](../adr/0048-a-what-happens-next-question-is-a-question-type-not-a-format.md).

**It was *What happens next?* until 2026-12-15** — a prediction game for unpredictable clips from
shows and the internet. Those clips can't be hosted (ADR 0053); the footage that can — free
libraries — suits questions *about* what's on screen better than guesses at a twist. So the type
asks anything ([ADR 0054](../adr/0054-video-questions-are-general-and-free-videos-are-imported.md)).
Only the name and the wording changed; the code keeps `WhatHappensNext` everywhere.

> **Status: implemented (2026-11-29).** Designed in one session the same day; the proposal it
> came from is folded in here and deleted. Authoring is for Admins, SuperAdmins and Teachers;
> play is solo only. What is deliberately not built is in
> [`../deployment/known-issues.md`](../deployment/known-issues.md), "Video questions".

---

## 1. What it is

| | |
|---|---|
| **Type** | `QuestionType.WhatHappensNext`, inside the Classic format — beside any other question type in a quiz |
| **Model** | [`WhatHappensNextQuestion`](../../OxygenBackend/QuizAPI/Models/Questions/Question.cs) `: MultipleChoiceQuestion` — four `AnswerOption`s, exactly one correct, never multi-select |
| **Media** | the lead-up (`MediaAssetId`, `MediaType = Video`), the reveal (`RevealUrl`) and the stop frame (`StopFrameUrl`), copied from its [`VideoCut`](../../OxygenBackend/QuizAPI/Models/Media/VideoCut.cs) by `MediaAttachmentService` |
| **Rules** | [`WhatHappensNextRules`](../../OxygenBackend/QuizAPI/Models/Questions/WhatHappensNextRules.cs) — four options with text, one correct; the clock's lead-in; the not-ready and solo-only messages |
| **Frontend** | [`src/features/what-happens-next/`](../../src/features/what-happens-next/) — the player, the split, the cut editor, the scrubber |

What is asked is up to the author: what happens next (still a good question), how much, how fast,
why, what something is called, which of four things is shown. The one rule of thumb: the reveal
should *show* the answer, or the clip playing on is decoration. The new question's text starts empty
(`DEFAULT_NEW_WHAT_HAPPENS_NEXT`, which used to say "What happens next?"), and the player's hint
over the options says *Pick your answer*.

## 2. Why it is a multiple-choice question in the model

It keeps the Classic contract — served once, answered once, graded to a `bool` — so the grader,
the answer shuffle (ADR 0006), the instant-feedback key, the review and the session's answer rows
are multiple choice's, unchanged: every `question is MultipleChoiceQuestion` in serving and grading
includes it, which is what it should do. What it adds is a prompt (a video that stops) and a
feedback (the video plays on).

**The cost of inheriting, paid on purpose:** TPH returns subclasses from a base set, so anything
that means *plain* multiple choice filters on `Type`. Today that is the bank's typed multiple-choice
list and its update endpoint (`QuestionRepository.QueryMultipleChoice`,
`GetMultipleChoiceForUpdateAsync`) and the data export (`DataTransferController`) — a row can't
carry a video, and re-importing it would make an ordinary question of it. A new reader of
`MultipleChoiceQuestions` that means "plain" must do the same. The alternative — a sibling of
`MultipleChoiceQuestion` with its own options — would have meant generalising `AnswerOption`'s
relationship and duplicating every serve, grade and review branch for the same behaviour.

## 3. Playing

[`WhatHappensNextQuestion`](../../src/features/what-happens-next/components/what-happens-next-question.tsx)
replaces the text-first layout whenever the served question is this type (`QuestionDisplay`). Its
phases are [`play-phase.ts`](../../src/features/what-happens-next/play-phase.ts), a pure
transition function — every path is unit-tested without a browser:

```
countdown ─3·2·1─▶ leadUp ─ended─▶ split ─done─▶ answering ─answer/timeout─▶ rewind ─ended─▶ reveal
   tapToStart ─tap─┘ ▲ blocked                                                   │ (answer not   │
                                                                                 ▼  back yet)    ▼
                                                                          awaitingResult ──▶ result
```

0. **A countdown — 3, 2, 1** — over the clip's first frame, with which question it is above the number (*First
   question*, *Question 3*, *Last question*, with *3 of 5* beneath), a tick on each if sound effects are on
   (`COUNTDOWN_MS`), so the clip never starts cold. Full-screen, the picture is clean: no title yet.
1. **The lead-up plays once, with its own sound.** No replay — seeing it once is the joke, and a
   replay would let some players study it and not others. No options, no clock.
2. **One tap, if the browser asks for it.** Sound needs a user gesture. Pressing Play to start the
   quiz is one, and in a single-page app it carries over, so most players never see a prompt; a
   reloaded page has none, and then the video's `play()` is refused and a *Tap to start* button
   appears over it. One tap covers the rest of the page. This is the design's "Tap to start screen"
   shown only when the browser needs it, instead of on every quiz.
3. **It freezes on the stop frame** — an image the server cut at the lead-up's last frame, laid over
   the video so every browser stops on the same picture. **The freeze is marked**, so it reads as
   meant and not as the video breaking: a white flash and a ⏸ that pops up in the middle, and a short
   shutter-snap (`freeze` in `src/lib/audio/sounds.ts`) — a sound effect, so the player's
   sound-effects setting governs it. The freeze-frame beat suits clips that are meant to be funny.
   **Then the ⏸ moves up and the question pops up in the middle** under it, holds, and — as the ⏸
   fades — **shrinks and floats to the top** over 800 ms. Full-screen it is one element the whole
   way, moved and scaled into the title spot (until 2026-12-02 it was a shared-layout swap into a
   separate title, which drew the text oversized while it travelled); in the card layout it goes up
   and out towards the question card above the stage. Timeline in `timing.ts`.
4. **Then the options pop up one at a time**, A to D
   ([`split-panels.tsx`](../../src/features/what-happens-next/components/split-panels.tsx)): A B over
   C D, **edge to edge with no gaps**, so together they cover the whole picture. Each pops in where it
   stays (`timing.ts`: one every 400 ms, a 400 ms pop) — no gliding, no reflow, so a panel is read
   where it landed. (It was a split — two panels, three, four, each gliding — until 2026-12-01: the
   panels kept moving while being read.) Under reduced motion the pop is a fade.
5. **The clock starts as the last one lands** (§4) — **just the number, where the four panels
   meet** (`QuizTimer display="number"`), not a ring above the question. Pick, then tap the pick
   again (it says *Tap again to lock in*), or press Submit in the card layout.
6. **After the answer** (or the timeout) **the options fade out** (`ANSWER_FADE_MS`, 600 ms) — not
   when the server answers — **a beat on the stop frame** (`REWIND_HOLD_MS`, 1 s from the answer),
   then **the clip goes back three seconds** (`REWIND_MS`) before the stop point and plays up to it
   again, so the reveal lands in context. (A lead-up that couldn't play, or a hidden one, skips
   this.) The reveal is **loaded unseen** in a second `<video>` the moment the answer comes back, so
   the cut to it at the stop point is instant; swapping one element's `src` there loaded it from
   cold and stuttered (before 2026-12-02). A reveal that fails to load unseen is skipped.
7. **The moment it crosses the stop point**, the reveal plays on and **the correct answer comes back
   to the middle** (`AnswerReveal`): its own panel — the same size, a quarter of the picture, the
   same see-through colour, letter and text — gliding from its corner to the centre (fading in over
   `ANSWER_IN_MS`, gliding over `ANSWER_GLIDE_MS`; the verdict follows a moment after, the points
   once it lands). The reveal's last frame stays behind it after the reveal ends. The same
   whether the player was right or not, with the video still playing behind it. Above it: *You got it!*, *You got it wrong, the
   correct answer was:*, or *Time's up, the correct answer was:*; below it the points, and the
   explanation (in the card full-screen, under the stage otherwise). It stays after the reveal ends.
   The answer usually comes back during the replay; it waits for the stop point. If it is slower,
   the frame holds (`awaitingResult`) until it comes. A right answer comes back without the key
   (the API sends it only on a miss), so the panel shown is then the player's own pick. Without instant feedback the verdict is held,
   so the card shows the player's own pick (*Your answer:*). Before 2026-12-02 the options faded back
   in after the reveal with the right one marked; the answer alone, over the reveal, is the
   punchline.
8. **The quiz waits for the reveal.** `quiz-interface.tsx` shows no Next button and runs no
   countdown until the video reports it has ended; without instant feedback it moves on by itself
   then. Both session hooks keep the result while a reveal is due (`revealUrl` on the answer).
9. **The results review** ([`review-video.tsx`](../../src/features/what-happens-next/components/review-video.tsx))
   plays **one clip**: the lead-up and the reveal on a single timeline, with its own bar —
   play/pause, the time, a seek bar across both (blue up to the stop point, then the reveal, a
   white tick between), and sound. They are two files on the server (the reveal is served like the
   answer key), so it is two video elements behind one set of controls: the lead-up's end hands over
   to the reveal, and a seek lands in whichever holds that moment. Until the session reveals its
   answers it is the lead-up alone. (It was two separate players, 16 s and then 5 s, with no way
   back from the second, until 2026-12-02.)

**Sound is the player's to set** — a mute button and a volume slider over the stage's bottom-right
corner, always there (the slider was hover-only at first, and nobody found it) ([`volume-control.tsx`](../../src/features/what-happens-next/components/volume-control.tsx)).
The review clip has the same, and so does the **cut editor** (2026-12-09) — in the preview's own
bar, beside the time, where players put the volume; on a phone the mute button alone, since a
phone's volume is its own buttons (iOS ignores a page setting a video's volume). The editor
serves the quiz builder and the question bank alike, so both have it. One setting for every clip,
the author's previews included, remembered per browser
([`clip-volume.ts`](../../src/features/what-happens-next/clip-volume.ts)) — separate from the app's
sound effects.

**A video that can't play doesn't block the question.** An `error` on the video element counts as
the part having played — the player goes on to the frame and the options, or to the result. A
missing codec (Playwright's Chromium has no H.264) or a removed file then costs the player the
video, not the question — and the player is told: *This video couldn't be played here — answer from
the options* under the stage, and a stop frame that won't load is left out rather than drawn as a
broken image. Silent, a question with no video before its options looked simply broken (2026-11-30:
the cause then was relative disk URLs — [`video-cuts.md`](../media/video-cuts.md) §4).

### The colours

**Red, green, yellow and blue**, A to D, each see-through (`/55`) so the frozen frame shows under
the panels, the result included. This screen's deliberate exception to the app's black, white and
primary rule (chosen 2026-12-01): four shades of one colour read as one block over a picture, four
hues as four choices.

Because a panel may already be green or red, **the result isn't green-for-right, red-for-wrong**:
the correct answer comes back alone — its own panel, moved to the middle (`option-colours.ts`) —
and the words above it say how it went.

### Full-screen

**A quiz made only of clips plays full-screen**: the video is the whole page; *Leave* sits over its
top-left corner; the question is a title over the top of the picture; the clock and then the answer
(the verdict, the correct option, the points, the explanation) sit in the middle; Next floats over the foot of the
picture. There is no Submit button — tapping the pick again locks it in. The session says so
(`QuizSession.allWhatHappensNext`: every row of the played version is a clip), and `QuizInterface`
lays the page out for it (`fullScreen`).

**A quiz that mixes clips with other questions keeps the card layout throughout** — the clip in a
card-width box, with everything above but the size — so its flow doesn't jump between a full-screen
clip and a card. The letterbox behind a clip is black in either theme (the stage's one raw colour).

### Mixing clips with other questions

Allowed, but the builder says what it costs **at the add that mixes them**, once
([`mixed-questions-notice.tsx`](../../src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/components/mixed-questions-notice.tsx),
`becomesMixed`), from any add path — a new question, pool picks, Paste:

- **It can only be played solo** (§7) — one clip makes the whole quiz unhostable for a class.
- **It won't play full-screen** — only a quiz of clips does.
- **Its pace jumps** — a clip's lead-up plays before its clock and its reveal after, so it runs
  longer than the text questions around it.

*Keep it* or *Remove it* (takes back that add). *Don't show this again* is per browser and, unlike
the walkthroughs, holds in development too (`coachFlag(..., { showInDevelopment: false })`) — a box
that doesn't stay ticked looks broken. A notice, not a refusal: these are trade-offs an author may
want (a clip round in a general-knowledge quiz), and none of them is visible from the builder
otherwise — the first would surface only when hosting fails.

## 4. When the clock starts

The server stores the question's start **in the future**: served now, plus the countdown, plus the
lead-up's length, plus the stop's entrance (`WhatHappensNextRules.PromptLeadIn`: `CountdownMs =
3000` and `SplitAnimationMs = 4200`, mirrored by `COUNTDOWN_MS` and `SPLIT_MS` in `timing.ts` and
pinned by a test on each side). (`SplitAnimationMs` was 1200 until the question's entrance at the
stop point came, 2026-12-02, and 2600 until that entrance was slowed down the same day.) Every elapsed-time sum downstream — the submit's timeout and score, the
state poll's time remaining, the resume walk — then needs no change: watching the lead-up is never
on the player's time. Three places clamp what a future start would otherwise give:

- **time remaining** is clamped to the limit (state poll, resume on the current question);
- **elapsed** is clamped at zero in `SubmitAnswerService`, so an answer can't be faster than instant;
- **the session's deadline** gives each such question `SessionTimeouts.VideoAllowanceSeconds` (40 s:
  the countdown, the 25-second cut, the stop's entrance, the 1-second beat and 3-second replay
  before the reveal, a margin) on top of its limit, because all of it plays while the session's clock runs — ADR 0008's
  direction, generous rather than tight. (30 s until the replay came, 35 until the countdown.)

**Why not start the clock from the client** ("the options are up, start now"): the client's clock
is the one the server already trusts only so far (`QuizTiming`, ADR 0042). The lead-up's length is
a fact the server stored when it cut the video, so the server can add it itself.

## 5. The reveal is served like the answer key

The play payload (`CurrentQuestionDto`) carries the lead-up (`mediaUrl`), the stop frame and the
lead-up's length — never the reveal. The reveal's URL comes only:

- in the answer's response (`InstantFeedbackAnswerResult.revealUrl`), **with or without instant
  feedback** — it is the question's content, the video playing on, not a verdict; and
- in the review (`UserAnswerDto.revealUrl`), once the session reveals its answers, like the key.

Parts are content-addressed (`videos/{sha256}.mp4`), so the reveal's URL can't be derived from the
lead-up's. `WhatHappensNextPlayTests` serialises the play payload and searches it for "reveal".

**The authoring view does carry the reveal** (`WhatHappensNextQuestionDTO`), as it carries the
options' `isCorrect`: the bank and the editor are the answer key's own pages.

## 6. Authoring

In the quiz builder: *Add a question → Create New → Video Question*, offered to the roles the API
lets make one (`canMakeVideoQuestions`, mirroring `RoleRules.VideoQuestionRoles` — Admin, SuperAdmin,
Teacher). [`what-happens-next-question-form.tsx`](../../src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/components/new-display-quiz-question-card/what-happens-next-question-form.tsx)
is the card: the question text, the video, four options with one *Happens* switch.

In the question bank: *Add Question → Video Question*, the same roles, in a drawer from the
**bottom** that takes most of the screen — the editor needs the room (`create-what-happens-next-question.tsx`;
its fields are shared with the bank's edit form). The bank lists them under their own tab
([question-bank.md](./question-bank.md), "Creating").

**The video editor** ([`video-cut-editor.tsx`](../../src/features/what-happens-next/components/video-cut-editor.tsx))
offers two ways in. **Find a free video** (first, because it's the usual one; a flat outline
button, as the form's Save is the lifted one) opens
[`free-video-dialog.tsx`](../../src/features/what-happens-next/components/free-video-dialog.tsx): a switch
of the libraries the site has keys for, suggestions to pick from before anything is typed, a
search, a grid of results with their length, creator and library
([`../media/free-video-sources.md`](../media/free-video-sources.md) §3, "In the dialog"). Picking one closes the dialog; the editor says *Getting the video from Pexels…* while the
server imports it, then previews it from the library's own server, shows its title and the credit
line under the preview, and goes on exactly as for an upload. No rights box: the library's licence
is on record ([`../media/free-video-sources.md`](../media/free-video-sources.md) §3). *Find another*
replaces it. **Or upload your own**:
tick *I filmed this video, or I have the right to use it* (the drop zone waits for it, and the API
refuses an upload or a cut without it — [`../media/copyright.md`](../media/copyright.md) §2), then
choose a video from your device; it plays from your own disk the whole time (the uploaded source is
never served back — it holds the answer) and uploads in the background while you set the three
handles of [`cut-scrubber.tsx`](../../src/features/what-happens-next/components/cut-scrubber.tsx):
**start**, **stop point**, **reveal end**. The handles obey the API's rules as you drag
(`cut-rules.ts`, `moveHandle`): the one being dragged wins, the others are pushed, and the cut never
exceeds 25 s or makes a part shorter than 1 s. Arrows move a handle by 0.1 s, Shift+arrows by 1 s.

**The walkthrough.** The stop point is shared by the two parts, which three handles don't make
obvious, so the first time an author picks a video the rest of the page is dimmed and blurred and a
two-step walkthrough explains the handles *on the track*
([`cut-guide.tsx`](../../src/features/what-happens-next/components/cut-guide.tsx) in a
[`PageSpotlight`](../../src/common/page-spotlight.tsx)):

1. **The first and last handle: the whole clip** — kept, reveal included, at most 25 seconds. A
   bracket spans them; those two handles are ringed, the middle one fades.
2. **The middle handle splits it in two** — first → middle plays to the player and freezes while
   they answer; middle → last is the reveal. A bracket over each part; the middle handle is ringed.

The spotlight is page-wide: it renders into `document.body` (no card can clip or cover it), keeps
one window round the scrubber sharp and usable, and blocks clicks everywhere else until *Got it*,
*Skip* or Escape. The Associations board's coach is the other kind — it blurs only its board and
lets clicks through, because there the step *is* a click.

It shows **once per browser** — the shared `coachFlag` (`src/lib/coach-flag.ts`, key
`oxygenquiz:what-happens-next:cut-guide-seen`), like the Associations guide: not per account, since
forgetting only means seeing it again — and **every time in development** (`npm run dev`), so it can
be worked on. *How the handles work* brings it back any time. Outside the walkthrough the spans stay
labelled *Plays first* and *Reveal*.

**The cut saves itself — there is no confirm button.** Once the source is uploaded, the handles as
they are become the question's cut, and again 1.5 s (`AUTO_CUT_DELAY_MS`) after each time the author
stops moving them; *Saving the cut…* shows meanwhile. Each save is one cut on the server. That is
free to the author — a cut's parts don't count as unsaved uploads, and the sweep drops a cut no
question kept after a day ([`video-cuts.md`](../media/video-cuts.md)) — but it is a job in the
one-at-a-time ffmpeg queue, which is why saving waits for the handles to rest instead of following
every drag. Requests never overlap: a save asked for while one is answering runs after it.

**Previewing.** The controls sit **inside the video**, in its bottom sixth, like a player's own
([`preview-controls.tsx`](../../src/features/what-happens-next/components/preview-controls.tsx)) —
the editor is tall enough without a row of buttons under it. Icons only, each named (and
tooltipped) by what it does: **⏮ / ⏭** go to the previous / next handle (`skipBackTo`,
`skipForwardTo`) — ⏭ to the stop point first and the reveal end on a second press; ⏮ from inside the
reveal back to the stop point, from before it to the start — and their names say where, so a hover
tells. **−5 / +5** seconds — but never across the stop point in one press: a press that would
cross it lands on it (its frame, as ⏭ / ⏮ do), and the next one goes on past (`nudgeTo`,
2026-12-09) — +5 at 15 s with the reveal from 16 s stops at 16 s, −5 from inside the reveal stops
at its start. A playing preview stops there too, paused, rather than playing on into the reveal;
a press that doesn't reach the stop point keeps it playing. The line an author is checking is the one a coarse step shouldn't jump. **Play /
pause** (a click on the video too), and **1× / 2× / 4×**; the time and the sound sit on the left. White on a black fade, the editor's one use of raw black and white: the bar
is over a picture of any colour in either theme, and no theme token stays dark in dark mode.
**A play from anywhere before the stop point stops at the stop point**, and one from the stop point
plays the reveal and stops at its end (`limitFrom`) — the way a player sees it, wherever the author
started. The stop is checked on every animation frame, not on `timeupdate` (every ~250 ms — a
second of video at 4×, which stopped late and showed a frame past the stop point).

**The status is one line** under the scrubber while the preview is on screen — *Saving the cut…*,
*Preparing the video*, *Saved · plays 0:17.7, then stops · reveal 0:03.8*. The card with the stop
frame's picture and *Replace video* is only for when there is no preview: a saved question opened
again (its file isn't in the browser any more). Beside the preview the picture would repeat the
video above it, and *Replace* would repeat *Change video*.

**Picking a clean stop frame.** Moving a handle pauses the preview *on that handle's frame*, so the
stop point is chosen by looking at it; the stop point also steps one frame at a time (‹ › beside its
time, 1/30 s — the browser doesn't say a video's frame rate). Paused on a handle, the preview shows
the frame just *before* it (`frameAt`), because that is the lead-up's last frame — the exact picture
the server freezes the player's video on ([`video-cuts.md`](../media/video-cuts.md): the stop frame
is read from the lead-up itself). What you see paused is what the player gets.

**Looking around without cutting.** Pressing or dragging anywhere on the track that isn't a handle
moves the playhead there (it is a slider too, for the keyboard). It never moves a handle.

**Change video** and **Remove video** sit over the preview from the moment a file is chosen, so a
wrong file is never a dead end. Either drops the cut chosen so far; an upload still running for the
old file is ignored when it finishes.

**Opening another question loses nothing.** The builder shows one question at a time, so the editor
unmounts whenever the author clicks another; the work lives in
[`video-cut-sessions.ts`](../../src/features/what-happens-next/video-cut-sessions.ts) instead, one
session per question id: the file and its preview URL, the handles, the upload and the cut request,
which finish with nobody watching. Coming back finds the same file and the handles where they were.
**Leaving saves at once** a cut still waiting for the handles to rest; a cut still uploading is
saved when the upload finishes. Either way it reaches the question through the builder's
`patchDraft`, which, unlike the cards' debounced write, works after the card has gone. Sessions go
when the builder does (`clearVideoCutSessions`). They live in memory only: a reload loses the
preview (the file is the browser's), though not a cut already saved to the question.

*The preview once froze a few seconds in* (fixed before release): the Effect that revokes the
preview's object URL was keyed on an object that also held the video's length, so storing the length
on `loadedmetadata` revoked the URL still being played — the browser showed what it had buffered and
stopped. It is now keyed on the URL alone, and `video-cut-editor.test.tsx` pins it.

**Processing doesn't block.** The cut runs in the background; the author keeps writing the options.
The question can be saved while it is still processing — it is then saved *waiting*, attached when
the cut is ready, and its author is notified (*Your video is ready*, or why it couldn't be added).
**A quiz can't leave Draft, or be started, while any of its videos is processing or failed**
(`QuizService.EnsureVideosReadyAsync` on create, update and the status change;
`QuizSessionService.VideosNotReadyMessageAsync` on session start).

**Copies share the video.** Editing a saved question as a copy (ADR 0030) keeps its cut: the API lets
a cut already on a saved question go on another, as any asset can — what it refuses is someone else's
cut no question has used yet. No AI writes these: the model can't watch a video.

## 7. Solo only

A lobby can't pick a quiz with one: players' videos buffer differently, and a round needs a
"wait until every player's video is ready" step first (known-issues). Three places say so:

- the catalogue card's **Video** badge and the lobby picker's disabled card (*Solo only — has What
  happens next? questions*), from `hasWhatHappensNext` on the quiz summary;
- `QuizHub.SelectQuiz` refuses it (`IQuizService.IsSoloOnlyAsync`), in plain words — unlike the
  hub's other refusals, the host may already know what the quiz contains;
- `MatchOrchestrator` refuses it at start, for a quiz edited to include one after it was picked.

## 8. Moderation

ADR 0034 as it stands: reports already cover inappropriate media and copyright. Hidden media on one
of these covers the lead-up and the stop frame (the play payload carries neither); the question
plays on a plain stage with its text and options, and *Show anyway* returns the lead-up and the stop
frame. **Not the reveal** — that would show the answer before it is given — so a player who chose
*Show anyway* gets no reveal (known-issues).

**Removing** any part of the video — from a report or a copyright notice — removes all three and the
question's cut. The question stays, unplayable, until its author gives it another video
([`../media/copyright.md`](../media/copyright.md) §4, ADR 0053).

## 9. Tests

| Suite | What it pins |
|---|---|
| `QuizAPI.Tests/Playing/WhatHappensNextPlayTests.cs` | The payload never names the reveal; the lead-up costs no time; the answer and a timeout bring the reveal, with and without feedback, never under a cover; the review's reveal follows the key; an unready quiz can't start; the deadline's allowance |
| `QuizAPI.Tests/Questions/WhatHappensNextQuestionTests.cs` | Four options, one correct; the role gates; never in the bank's multiple-choice list or editor; solo-only and not-ready reads |
| `QuizAPI.Tests/Media/VideoCutPipelineTests.cs`, `FfmpegVideoToolsTests.cs` | The video — see [`video-cuts.md`](../media/video-cuts.md) §8 |
| `src/features/what-happens-next/__tests__/` | The options popping up one by one, the number clock where they meet, the fade-out on answering and the beat before the replay, the countdown (and which question it is), the freeze (snap and ⏸, moving up for the question) and the question's entrance before the options, the answer panel on a right answer (sent without the key), the 3-second replay, the reveal loaded unseen before it, and the answer — the correct panel itself, centred — appearing at the reveal's first frame (and waiting for a slow answer), the sound control, full-screen (title, no Submit, the answer in the middle); the review clip as one timeline; the phases; the cut rules and `moveHandle` (2,000 random drags); the player as a user meets it; the scrubber by keyboard, the playhead apart from the cut; the editor keeping the preview's file, changing and removing it, the two-step walkthrough (over the page, once per browser, always in development), keeping the work across another question, the cut saving itself (on upload, when the handles rest, on leaving, mid-upload too), each handle's frame shown and the stop point stepped by frames, the speed switch, the sound in the preview bar (mute, volume, kept for the next video — failed with the editor not applying it); where a play stops (`limitFrom`), which frame a handle shows (`frameAt`) and where ⏮ / ⏭ go (`skipBackTo`, `skipForwardTo`) and ±5 (`nudgeTo`: never across the stop point in one press — in the editor too, which failed without it); the controls inside the video; the status as one line beside the preview, the card only without one |
| `src/features/what-happens-next/__tests__/free-video.test.tsx`, `QuizAPI.Tests/Media/StockVideoTests.cs` | Free videos: found, imported by provider and id without the rights box, credited — see [`free-video-sources.md`](../media/free-video-sources.md) §7. The player's ⓘ credit is in `what-happens-next-question.test.tsx` |
| `…/quiz-taking-process/__tests__/what-happens-next-flow.test.tsx` | The quiz waits for the reveal, with and without feedback |
| `QuizAPI.Tests/Playing/WhatHappensNextPlayTests.cs` (full-screen) | `allWhatHappensNext`: clips alone yes, mixed no, only the played version counts |
| `Create-Quiz-Form/__tests__/mixed-questions*.test.*` | When a quiz becomes mixed; the notice through the builder's own add path — keep, remove, once per mix, "Don't show this again", quiet for clips alone |
| `e2e/what-happens-next.spec.ts` | Upload → ffmpeg cut → question → quiz → play → result → review, through the real stack; the clip and stop frame the payload names really load |
| Stories | `Quiz/WhatHappensNext/Player` (every phase; *Interactive* end to end; *Reveal*, *ResultRight*, *FullScreenStop*; *FullScreen*, *FullScreenAnswering*, *FullScreenResult*), `…/ReviewClip`, `…/VideoCutEditor`, `…/CutScrubber` (*Seekable*: the playhead; *GuideWholeClip*, *GuideTwoParts*: the walkthrough's steps), `…/PreviewControls` (*BeforeTheStop*, *InTheReveal*) |
