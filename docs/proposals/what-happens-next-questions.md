# Proposal: what-happens-next questions — a video stops, the player guesses what comes next

**Status: accepted 2026-11-29; nothing built.** Decided in one design session (2026-11-29). Folds
into `docs/quiz/` and `docs/media/` and is deleted when it ships.

A player starts a Classic quiz. A short video plays: a man carries a cake up the stairs towards a
sleeping dog. It freezes on the top step. Four options slide in over the frozen frame — *he trips*,
*the dog wakes and takes the cake*, *he drops it on purpose*, *the cake slides off the plate*. The
player picks one, the options leave, the video plays on and shows what really happened, and only
then does the player learn whether they were right. The fun is that these clips are unpredictable.
This records everything that was decided about it; the vocabulary is in
[`../quiz/glossary.md`](../quiz/glossary.md), "What-happens-next questions", and the one decision
that clears the ADR bar is [ADR 0048](../adr/0048-a-what-happens-next-question-is-a-question-type-not-a-format.md).

---

## 1. What happens today

- **Three question types, one Classic contract.**
  [`Question.cs`](../../OxygenBackend/QuizAPI/Models/Questions/Question.cs):

  ```csharp
  public enum QuestionType { MultipleChoice, TrueFalse, TypeTheAnswer }
  public enum QuestionMediaType { None, Image, Audio, Video }
  ```

  A question is served whole, answered once and graded to a `bool`, and its play DTO **omits the
  answer key** ([`../quiz/quiz-grading.md`](../quiz/quiz-grading.md)). The `Explanation` is held
  back the same way, until the answer is in.
- **Video is designed for but refused.** `QuestionMediaType.Video` exists; `MediaProcessor` turns
  away anything with a video stream, even inside an `.m4a`
  ([`../media/media-pipeline.md`](../media/media-pipeline.md) §2). Audio is checked, not
  transcoded — **there is no ffmpeg on the server.**
- **Every upload goes through the API.** `POST /api/media` → Cloudflare → the VPS → R2. Cloudflare
  refuses a request body over **100 MB** on our plan, and the bytes pass through the small VPS.
- **Nothing deletes a stored file directly.** `MediaSweeper` removes an upload nothing points at
  after 24 hours ([ADR 0033](../adr/0033-stored-media-is-swept-not-reference-counted.md)).
- **Moderation covers media or holds a quiz, never one question**
  ([ADR 0034](../adr/0034-moderation-hides-media-or-holds-a-quiz-never-one-question.md)).

**The constraint that shapes all of it: the answer is in the video.** A video served whole can be
scrubbed past the stop or downloaded from devtools, so the part after the stop point is an answer
key and must be served like one.

## 2. Options for what it is

| Option | What it costs |
|---|---|
| **A new quiz format** (a third `QuizFormat`, like Associations) | A whole vertical — tables, play service, grader, UI — for something whose scoring and structure are Classic's. A quiz couldn't mix these with ordinary questions. |
| **A new question type** | One `QuestionType` value, a subclass of `QuestionBase`, its own builder card and play view. Grading, scoring, timing and sessions unchanged. |
| **Just video as question media**, plus a stop timestamp | Cheapest, but the stop, the reveal and the split animation would then belong to *any* question with a video, and leak onto ordinary video questions when video media arrives. |

## 3. Decision

**A question type: `QuestionType.WhatHappensNext`, inside the Classic format** — see ADR 0048 for
why this doesn't contradict ADR 0018. It may sit in a quiz next to any other type. A quiz made of
them gets no format of its own, only a badge (§4.6).

- **What is guessed:** what happens next in general — an action or the words someone says, not
  only speech.
- **Answers:** four options, one correct, written by the author. Shuffled at serve time like any
  multiple-choice question (ADR 0006).

## 4. Playing

1. **Tap to start.** A quiz containing a what-happens-next question opens with one *Tap to start*
   screen, which is the user gesture browsers need before a video may play with sound. One tap
   covers the whole quiz.
2. **The lead-up plays once, with its own sound.** No replay — seeing it once is the joke, and
   replay would let some players study it and not others.
3. **It freezes on the stop frame**, which stays on screen in the background. The four options
   appear over it, splitting the screen into four panels one after another (2, then 3, then 4).
   No music and no beat-timing. Colours: four shades of the primary colour plus black and white,
   told apart by shade and an A–D label — the app's colour rule holds. *To be tried and may
   change* (known-issues).
4. **The timer starts when the fourth panel has landed.** The server's deadline for the question
   is therefore the lead-up's stored duration + the split animation + the time limit; the lead-up
   is never on the player's clock.
5. **After the answer** (or the timeout) the options leave and the **reveal** plays from the stop
   point. Then the options come back over the last frame, the correct one highlighted and the
   player's pick marked, with the same feedback styling as other questions. *To be experimented
   with at first.* With instant feedback off, the reveal still plays — it is the content, not the
   feedback — and the options don't come back marked; the result appears in the results as usual.
6. **The results review** shows the stop frame with the pick and the correct option, and a play
   button that runs the lead-up and the reveal back to back.
7. **Solo only at launch.** A quiz with any what-happens-next question can't start a lobby: the
   *play with a friend* action stays visible, disabled, with *What-happens-next questions are solo-only for
   now*. Multiplayer needs a "wait until every player's video is ready" step first (known-issues).
   Like the format guard (`QuizFormatGuard`), the refusal is enforced on the server, not only in
   the UI. Catalogue cards for these quizzes carry a small badge.

**The reveal follows the answer key's serving rules.** The play DTO carries the lead-up's URL and
the stop frame's; the reveal's URL comes only in the response to the submitted answer, alongside
the verdict and the `Explanation`. Assets are content-addressed, so a URL can't be guessed from
another.

## 5. Authoring

- **Who:** Admin, SuperAdmin and Teacher at first. To be opened to every user with a cap, and more
  with a subscription (known-issues; depends on [`paid-plans-and-payments.md`](./paid-plans-and-payments.md)).
- **The editor:** upload a source video, then a scrubber with three handles — **start**, **stop
  point**, **reveal end** — and two previews: *play from the start, stop where it stops*, and
  *play the reveal*. The preview plays the cut exactly as a player will see it, so a stop that
  gives the answer away is caught before saving.
- **Processing doesn't block.** The cut runs as a background job; the question saves as a draft,
  and the author is notified when it is ready or has failed. **A quiz can't be published or
  played while any of its videos is processing or failed** — the editor says why and offers
  *Re-upload*.
- **No AI in v1.** The author writes all four options.

## 6. Media

- **Uploaded, not embedded.** Many of these videos aren't on YouTube, or aren't findable there;
  authors have them on disk. A YouTube embed also couldn't hide the title, stop exactly, or
  withhold the reveal.
- **Straight to R2.** With R2 storage the API hands out a presigned upload URL, so the file never
  passes Cloudflare's 100 MB limit or the VPS. Disk storage (development, the E2E stack) falls back
  to uploading through the API, where the files are tiny.
- **Limits:** source video ≤ 3 minutes and ≤ 200 MB; start → reveal end ≤ **25 seconds**. The
  `media-upload` rate limit (30 an hour) applies as to any upload.
- **The server cuts it, with ffmpeg** (a new dependency in the API image), into three assets:
  the **lead-up** (start → stop point) and the **reveal** (stop point → reveal end), both H.264/AAC
  MP4 at 720p, and the **stop frame** as an image. The stop frame is what the options sit over, so
  every browser freezes on the same picture, and it is the question's thumbnail in the editor.
- **The source video is an ordinary unattached `MediaAsset`.** Nothing points at it, so the sweeper
  deletes it after 24 hours like any unsaved upload — no new deletion path, no R2 lifecycle rule.
  Within those 24 hours the author can re-cut freely; after it, a new stop point needs a new upload.
  **At most 3 source videos held per account** at once, on top of `Media:MaxUnsavedPerUser` — the
  50-upload pile would otherwise let one account park ~10 GB.
- **Quota:** one question counts as **one** new item against the day; the three assets' sizes count
  against storage.

## 7. Moderation

ADR 0034 as it stands. Reports already exist (`ContentReport`, including inappropriate media and
copyright). Hidden media on a what-happens-next question covers the lead-up, the stop frame and the
reveal together; the question still plays with its text and options, and *Show anyway* uncovers
all three.

## 8. Deferred

In [`../deployment/known-issues.md`](../deployment/known-issues.md), "What-happens-next questions":
multiplayer, opening authoring to all users, AI-suggested wrong options, and the panel colours.
