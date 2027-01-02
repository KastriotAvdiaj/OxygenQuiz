# Quiz draft persistence

Unfinished quiz creation survives a refresh, a closed tab and a crashed browser. Everything a
user has typed into the manual builder, the Associations board builder or the AI wizard is
written to `localStorage` as they work, and read back before the form's first paint.

This is deliberately the **local half** of a two-layer design. The server half is not built;
[what it would look like](#the-server-half-not-built) is at the bottom, along with the reason
a draft is not a `Quiz` row.

## What is kept

| Screen | Slot | Contents |
|---|---|---|
| Manual builder (`/quizzes/create-quiz`, `/quizzes/create`) | `quiz-create` | Quiz-level fields, plus every added question with its per-question settings |
| Board builder (`.../create-quiz/associations`, `.../create/associations`) | `quiz-associations` | The whole board form — sixteen Tiles, four solutions, the Final, spellings and quiz fields. Versioned on its own (`ASSOCIATION_DRAFT_VERSION`) |
| AI wizard, generate path (`.../ai/topic`) | `quiz-ai-topic` | **The model's reply**, and the topic and Advanced options that produced it |
| AI wizard, bring-your-own (`.../ai/own`) | `quiz-ai-own` | The same, plus the reply pasted into the box before it has been imported |
| From facts (`.../ai/facts`) | `quiz-ai-facts` | The built quiz, before it is saved — [`fact-quizzes.md`](./fact-quizzes.md). The pack and language aren't kept: picking again is a click |

The AI reply — `payload` — is the reason the AI slots exist. The typing is cheap to redo; a
generation is not. It came out of the user's quota, and losing it to a stray refresh makes them
spend it twice for one quiz.

**So a reply is also the only thing that starts an AI draft.** `isAiQuizDraftWorthKeeping`
answers `true` for a `payload` or a `pastedReply` and for nothing else: the form travels *with*
a reply, but never on its own. It used to answer `true` for any typed field, and the result was
that a one-word topic entered and abandoned brought the whole restore apparatus back on the next
visit — a banner, and a form pre-filled with something the user had already decided against.
That reads as the app having saved work nobody asked it to save, which is the opposite of what
the notice is for. The cost is real and worth stating: a long topic and a tuned set of Advanced
options typed just before a crash are now lost. The manual builder is unchanged — it has no
expensive artefact to anchor on, and typed questions *are* the work there.

The two AI paths get **separate slots**, for the same reason `useAiQuizDraft` keeps nothing
across the trip between them: they are two attempts, not one, and a topic typed on the generate
page turning up on the bring-your-own page would be a surprise rather than a convenience.

The two dashboards **share** their slots. `/dashboard` and `/my-dashboard` are two doors onto
one builder for one person, so a draft started behind either is offered behind both.

## What is not kept, and why

- **Edit mode** (both builders). The quiz already exists on the server and has an optimistic-concurrency story
  to go with it ([`quiz-editing.md`](quiz-editing.md)). A local copy of a half-edited quiz
  would race the 409 that protects changes made elsewhere.
- **The builder rendered inside AI review.** The wizard above it already persists the payload
  those questions came from. Two snapshots of one quiz would mean two offers to restore it.
  `CreateQuizForm` disables its own draft whenever `aiImportMode` is set.
- **A generation in flight.** Not a draft's job any more: it is a job on the server, which the
  wizard rejoins when it is opened again
  ([`ai-quiz-generation-flow.md`](ai-quiz-generation-flow.md) §3c). Until 2026-11-14 there was
  no job id to come back to, a refresh spent the generation, and a dialog guarded the exit.
- **Anything untouched.** A form holding only its defaults stores nothing. See
  [ADR 0009](../adr/0009-a-restored-draft-is-announced-not-asked-about.md) for why that matters
  more than it sounds.
- **Images as bytes.** Only the `imageUrl` is stored. Uploads go to the media pipeline as they
  always have ([`question-media.md`](question-media.md)); a draft holds the URL, never a file.

## The code

| File | Job |
|---|---|
| `lib/drafts/draft-storage.ts` | Reads and writes `localStorage`. Owns the three rules below. |
| `hooks/use-draft-autosave.ts` | The write half: debounce, flush, discard. |
| `pages/…/Quiz/components/quiz-drafts.ts` | The snapshot shapes, their zod guards, and "is this worth keeping". |
| `pages/…/Quiz/components/draft-notices.tsx` | `RestoredDraftNotice` (AI wizard only), `DraftSavedIndicator`, `LeaveUnfinishedQuizDialog`. |
| `pages/…/Create-Quiz-Form/create-quiz-route.tsx` | Reads the manual draft and seeds the builder with it. |
| `pages/…/Association-Board-Form/association-board-routes.tsx` | Reads the board draft and seeds the board builder with it. |
| `pages/…/AI-Quiz/use-ai-quiz-draft.tsx` | Does both halves for the AI screens. |

## Three rules, in `draft-storage.ts` and nowhere else

**1. A slot is scoped to a user.** The key is `oxygenquiz:draft:<user id>:<slot>`.

`localStorage` is scoped to the *origin*, not to the signed-in account, and nothing clears it
at logout — the common exits are an expired token or a closed tab, not a logout click. Share
one key between accounts and the next person to sign in on a shared machine is offered the
previous one's half-written quiz, which they can then publish under their own name.
`use-lobby-connection.ts` guards the same hazard by comparing the stored username to the
current one; putting the id in the key instead leaves no comparison to forget. It also means a
draft survives a session expiry and comes back to the person who wrote it.

**2. A slot is versioned.** `QUIZ_DRAFT_VERSION` travels with every write, and a draft written
by any other version is dropped on read rather than hydrated into a form that has moved on.
Bump it when a snapshot stops round-tripping — a renamed field, a changed unit, a question
shape that no longer reads back. Adding an *optional* field is not a break.

**3. A slot expires.** `MAX_DRAFT_AGE_MS` is seven days. Past that, reads drop it.

Everything in that file is defensive. `localStorage` throws outright in some privacy modes, can
be full, and can hold whatever a previous build or a devtools session left there. A draft is a
convenience and never load-bearing, so every failure degrades to "there is no draft" rather
than to an error the user has to read.

Stored JSON is untrusted input, so it is validated before it reaches a form —
`parseManualQuizDraft` and `parseAiQuizDraft`, both zod. As with every client-side check in
this codebase, they mirror the API's rules and are never the rule itself: the API is still the
gate when the draft is finally submitted, and `validateAllQuestionsForSubmit` still runs first.

`parseManualQuizDraft` checks a stored question only as deeply as restoring it requires — an
id, a type, its text — and lets the rest through with `passthrough()`. A question is a union of
six shapes and re-describing all six here would be a second copy of `Create-Quiz-Form/types.ts`
that drifts out of step with it.

## Hydration — on the way in, never after

A draft is read **once**, synchronously, in the `useState` initialiser that seeds the form.
That is what makes the first render already contain the user's work: no frame where the form is
empty, no `reset()` racing the user's first keystroke, no Effect copying storage into state
after the fact. It is the same shape `theme-provider.tsx` uses for the stored theme.

For the manual builder this happens in `create-quiz-route.tsx`, which feeds the draft into
`initialValues` and `initialQuestions` — both props that already existed, for edit mode and for
the AI handoff. A draft is a third caller of the same two seams, which is why
`QuizQuestionProvider` needs no hydration path of its own.

For the AI screens `useAiQuizDraft` reads the slot at the top and every `useState` below opens
on the restored value.

## Writing — debounce, then flush

`useDraftAutosave` serialises the snapshot on every render and writes it 400ms after the last
change. Serialising each time is what lets an unchanged snapshot skip the write entirely: the
value is rebuilt on every render, so its identity says nothing and only its contents do.

A debounce alone loses the last few hundred milliseconds exactly when it matters — the tab is
closing — so the pending write is also flushed synchronously on:

- `visibilitychange` → `hidden`, the only signal that fires dependably on mobile,
- `pagehide`, which covers unload and the back/forward cache,
- unmount.

**`beforeunload` is deliberately not used by the autosave.** Browsers ignore its message, it
does not fire reliably on mobile, and `use-navigation-guard.ts` owns it — for the leave prompt
below, not for saving.

**"Not this form's slot" is not the same as "nothing worth keeping".** A slot is shared by
every mount of a form, and `CreateQuizForm` also renders in edit mode and inside AI review,
where it keeps no draft. Those mounts pass `enabled: false`, which touches storage not at all.
Passing a `null` *value* there instead would **delete** the manual builder's draft — someone's
half-written quiz — the moment they opened an unrelated quiz to edit. `null` means the form
that owns this slot has nothing worth keeping, and only then does the slot get cleared.

The draft is cleared when the quiz is really created (through the hook, so the pending write is
cancelled too — otherwise it lands during the redirect and resurrects the draft a moment after
the quiz exists), when the user empties the form back out, when they click **Start fresh** (AI
wizard only), and when a read finds it expired or unreadable.

## What the user sees

**Manual and board builders** ([ADR 0044](../adr/0044-unfinished-builders-restore-silently-and-guard-the-exit.md)):
the draft is restored silently — the half-built quiz is its own explanation — with a quiet
"Draft saved" by the submit button. Leaving while the builder holds work worth keeping asks
first: `useNavigationGuard` opens `LeaveUnfinishedQuizDialog` for in-app navigation, and the
browser's own prompt covers a reload or tab close. The dialog's second line follows the
builder's `savedAt`, which only a successful write sets: "saved in this browser for 7 days"
when the draft is there, and "couldn't be saved … leaving now will lose it" when it isn't
(private mode, blocked site data, a full store). A reassurance that might be false is worse than
none. One gap: a change made inside the 400ms debounce hasn't been written yet, so leaving within
that window reads as the last successful save. The redirect after a successful create calls
`allowNavigation()` so the guard doesn't stop it. An untouched builder never prompts.

**Editing a saved quiz** keeps no draft, but leaving with unsaved changes asks too ("Leave without
saving?"), for both builders. Until 2027-01-02 it didn't: the guard was switched off together with the
draft. `useHasChanged` compares the form with how it was opened, so changing something back counts as
unchanged, and questions are compared by content (`sameContent`), since opening one rewrites its shape.

Until 2026-11-15 the in-app half of that guard was silently off whenever the builder mounted
together with the dashboard shell — opened from the public site, or after a reload. The shell's
account overlay held an always-on `useBlocker` that registered after the builder's, and React
Router asks only the last one. The overlay now holds a blocker only while it is open
(`SettingsLeaveGuard`); see `use-navigation-guard.ts`, "One blocker at a time".

**AI wizard:** hydrate first, then say so, per
[ADR 0009](../adr/0009-a-restored-draft-is-announced-not-asked-about.md). Since 2026-10-17 the
saying is an info **notification** ("Picked up where you left off — your drafted questions from
an earlier visit, saved 5 minutes ago"), fired once by `useAiQuizDraft` on mount, not the
`RestoredDraftNotice` banner, which kept repeating it above the work for as long as the page was
open. The banner's *Start fresh* went with it: on the review, Back → *Discard & go back* does that
job; on the form, the brief is cleared by hand. Its guard stays armed only while a generation is
in flight.

## Limits worth knowing

- **Per browser, per device.** Clearing site data clears drafts; a draft started on a laptop is
  not on the phone. That is the gap the server half would close.
- **One draft per slot.** Starting a second manual quiz overwrites the first. Multiple named
  drafts is a server-side feature, not a `localStorage` one.
- **Quota is shared with the origin.** A quiz draft is kilobytes, so a failed write means
  something else filled the store. It fails quietly — the user did not ask for this save — and
  the next write tries again.

## The server half (not built)

Local storage is the crash-proof layer: it writes in milliseconds and works offline. It is not
the durable one. A server draft would add exactly what the list above is missing — another
device, a cleared cache, more than one draft at a time — with the local layer staying in front
of it as the write-behind buffer, which is also what keeps it correct when the network is down.

**A draft is not a `Quiz`.** Whatever gets built should not reuse `POST /quiz`.
`createQuizInputSchema` requires at least one question and a real category, language and
difficulty; new questions do not exist as rows until submit; and `EnsurePublishableAsync`
exists to keep unclassified quizzes out of the catalogue. A half-filled form satisfies none of
that. Forcing it into the `Quizzes` table buys abandoned rows to garbage-collect and invariants
weakened everywhere they are relied on — including
[`quiz-visibility.md`](quiz-visibility.md), where `Draft` already means something specific and
useful ("created, not published"), not "half-typed".

The natural shape is its own entity holding an opaque document — `{ userId, slot, version,
document, updatedAt }` — with the client PUTting the same snapshot it already writes locally,
debounced at a few seconds, and expiry handled server-side. Two homes are plausible and neither
is free:

- **A `QuizDrafts` table in Postgres** with the document in a `jsonb` column. One migration, no
  new infrastructure, and it inherits the backup and access story everything else has.
- **A Mongo collection with a TTL index**, which is the more natural fit for an opaque document
  that expires. Note that **MongoDB is currently disabled** in this project
  ([`../data/mongodb.md`](../data/mongodb.md)) — choosing this means bringing back a piece of
  deployment infrastructure that was removed on purpose, which is a bigger decision than the
  feature warrants on its own.

## Tests

- `lib/drafts/__tests__/draft-storage.test.ts` — the three rules, plus the failure modes that
  are quiet rather than loud: another user's draft, an older version, an expired stamp, a clock
  that jumped backwards, unparseable JSON, and no signed-in user.
- `hooks/__tests__/use-draft-autosave.test.ts` — the debounce, the flush on hide and on
  unmount, the discard that must not be undone by the write it still had pending, and the
  `enabled: false` mount that must leave someone else's slot alone.
- `pages/…/Quiz/components/__tests__/quiz-drafts.test.ts` — "worth keeping" against a form
  holding only its defaults, and the parsers against wrong shapes — for the manual, AI and
  board drafts.
