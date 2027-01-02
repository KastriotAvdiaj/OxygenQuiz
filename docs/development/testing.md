# Testing guide

How testing works in Oxygen Quiz: what exists, how to run it, and the path to follow
when adding more. The suite intentionally starts with the **critical paths** — quiz
grading and authentication — and is built to grow.

---

## 1. The stack

| Layer | Framework | Lives in |
| --- | --- | --- |
| Backend (.NET 8) | xUnit, Moq, EF Core InMemory | `OxygenBackend/QuizAPI.Tests/` |
| Frontend unit | Vitest + Testing Library (jsdom) | `src/**/__tests__/`; stand-ins for jsdom's missing browser APIs (`ResizeObserver`, and a `Request` that takes jsdom's `AbortSignal`, which every data-router navigation needs) in `src/test/setup.ts` |
| Frontend visual | Storybook + Chromatic | `src/**/*.stories.tsx` |
| End-to-end | Playwright, real API + PostgreSQL | `e2e/*.spec.ts` — see [`e2e-testing.md`](e2e-testing.md) |

The frontend uses a Vitest **workspace** (`vitest.workspace.ts`) with two projects:

- **`unit`** — fast jsdom tests (configured in `vite.config.ts`). This is the deploy gate.
- **`storybook`** — runs component stories in a real browser via Playwright. Visual /
  interaction coverage, **not** part of the deploy gate.

The end-to-end suite is a separate thing with its own runner (`@playwright/test`, not Vitest),
its own config (`playwright.config.ts`) and its own guide: [`e2e-testing.md`](e2e-testing.md).
Vitest is told to ignore `e2e/` (`vite.config.ts`), since its specs are `*.spec.ts` too.

### What these tools are

If you're new to the .NET testing libraries, here's what each one does. They're separate
tools that each handle one job and plug into each other.

- **xUnit — the test runner.** The framework that actually runs the tests and reports
  pass/fail; it's what `dotnet test` invokes. You write small methods marked `[Fact]`
  (one test) or `[Theory]` (the same test run with several inputs) and make assertions
  like `Assert.Equal(15, points)` — "I expect this to be 15; fail if it isn't." xUnit is
  one of three common .NET choices (alongside NUnit and MSTest); it's the modern default.

- **Moq — fakes a dependency.** Real code rarely works alone. `AuthenticationService`, for
  example, needs a user database, a token generator and an email sender. In a test you
  don't want a real database or to actually send email — you just want to check the *login
  logic*. Moq hands the service pretend ("mock") versions of those collaborators where you
  script the answers ("when asked whether this email exists, say yes"), then you assert the
  service reacts correctly. It lets you test one piece in isolation. Moq returns a completed
  `Task` for any async method you didn't configure, so you only set up the calls that matter.

- **EF Core InMemory — a throwaway fake database.** EF Core is the library the app uses to
  talk to its real PostgreSQL database. "InMemory" is a mode where, instead of a real
  database on a server, EF keeps the data in memory for the duration of a single test and
  then discards it. So the grading tests create a fake question, save it, run the *real*
  grading code against it, and check the score — in milliseconds, with no database to set
  up and nothing left behind. Each test gets its own fresh empty one, so they can't
  interfere with each other.

**Why two fake-database approaches?** It's a judgment call about what's being tested. For
grading, the database queries *are* the logic worth exercising, so we use a real
(in-memory) EF database so those queries actually run (pattern B below). For
authentication, the database is just a collaborator and the decision-making is the
interesting part, so we fake it with Moq (pattern C below).

> Analogy: testing a car's dashboard — **xUnit** is the test bench and checklist, **Moq** is
> plugging in fake sensors you can tell to report "engine hot" on demand, and **EF InMemory**
> is a simulator standing in for the real engine so you don't have to start a real one.

---

## 2. What exists today

### Backend — `OxygenBackend/QuizAPI.Tests`

> **Keep this table complete.** It went from 6 rows to 23 without anyone noticing, which made it
> read as "these are the six things under test" rather than a stale list — the worst failure mode
> for an inventory, because it invites writing a test that already exists and misreads real
> coverage as absent. Add a row in the same change as the file.

| File | Type | Covers |
| --- | --- | --- |
| `Editing/QuizNoOpSaveTests.cs` | Service + real repository on InMemory DB | `UpdateQuizAsync`: a save with nothing changed (blank vs null description, 0-based client order) keeps the version and retires no rows; a real change bumps it, and the quiz image is actually saved. |
| `Editing/QuestionEditRuleTests.cs` | Pure unit + repository on InMemory DB | The builder's in-place edit rule (ADR 0031): yours + no other live quiz + never answered → editable; the reasons in order (not yours, played, used elsewhere). The facts query: the quiz being edited, a retired row and a deleted quiz are not "another quiz"; creating counts every quiz; any answer row is "played"; only live, undeleted picked quizzes count towards `PickedQuizCount` (the question editors' warning); someone else's question reads nothing. |
| `Users/SettingsAskBeforeRemovingTests.cs` | Service + InMemory DB | "Don't ask again" for the builder's remove confirmation: on by default, off when turned off, and a PUT without the field (an older client) leaves it alone. |
| `Scoring/QuizScoringTests.cs` | Pure unit | Speed bonus, point-system multipliers, the "never below 1" floor, edge cases (no limit, over-time, negative time). |
| `Scoring/QuizTimingTests.cs` | Pure unit | Which elapsed time an answer is scored with — the latency-compensation trust boundary in `QuizTiming.EffectiveElapsed`. Doubles as the spec for what a client can and cannot make the server believe. See [`quiz-grading.md`](../quiz/quiz-grading.md). |
| `Grading/AnswerGradingServiceTests.cs` | Service + InMemory DB | Right/wrong decisions for every question type (single & multi-select MCQ, true/false, type-the-answer with case sensitivity and acceptable alternatives), the timeout-to-zero override, and unknown-question handling. Typed answers now delegate to `TypeTheAnswerMatcher`, so the fine-grained cases live in the file below and these stay as integration coverage of the wiring. |
| `Grading/TypeTheAnswerMatcherTests.cs` | Pure unit | What counts as a correct typed answer: normalisation (whitespace, accents, punctuation, leading articles), case sensitivity, acceptable alternatives, whole-word partial matching, and the guards that stop an empty submission matching everything. Covers both graders, since the live grader and the question preview share this matcher. See [`typed-answer-matching.md`](../quiz/typed-answer-matching.md). |
| `Associations/DuelRulesTests.cs`, `SoloRulesTests.cs` | Pure unit | The Associations rules engine, one test per rule: a Duel turn opens exactly one Tile then may Guess, a correct Guess keeps the turn but earns no Tile, a wrong Guess / Pass / expiry passes it, the turn clock (and its restart), the endgame including the worked example from [`associations.md`](../quiz/associations.md), three Seats; Solo (D18): no Guess before a Tile, a Tile earns one Guess, a wrong one spends it, a right one earns another at any target, opening instead of guessing, the endgame countdown once every Tile is open; the board deadline, giving up. Every refused move is checked to leave the state untouched. |
| `Associations/AssociationScoringTests.cs` | Pure unit | The scoring table in `associations.md` §4, played through the engine rather than asserted on the formula, under the default settings and under changed ones — which is what proves the numbers are settings. |
| `Associations/ReplayAndRulesTests.cs` | Pure unit + options binding | Replay equals live play and is deterministic; a corrupt log throws instead of being skipped; the same log scores differently under changed rules, which is why games snapshot theirs; snapshots round-trip and old ones default missing settings; invalid settings are reported; `Associations:Rules` binds through the provider. |
| `Associations/AssociationGuessMatcherTests.cs` | Pure unit | A Guess against a solution: Albanian diacritics forgiven (`drite`/`Dritë`, `caj`/`Çaj`), acceptable spellings, case ignored, **no** partial match. The normalisation itself is `TypeTheAnswerMatcherTests`' job. |
| `Associations/AssociationBoardServiceTests.cs` | Service + real repos + InMemory DB | Authoring a board: create writes quiz and whole Board together (and nothing when invalid); the Classic publishing gate applies; board time follows the rules; the edit read is the answer key — owner and admin yes, stranger 404; copy-on-write on content change, none on a metadata-only or trim-only change; stale version is a 409; an edit by an author without `quiz:autopick` unpicks a picked board; a Classic quiz can't be updated here; a stored Board maps to an engine key with real tile ids. InMemory doesn't enforce the one-live-Board index — the retire-and-insert ordering was checked on real PostgreSQL (associations.md §8.2). A board save bumps `Quiz.UpdatedAt`. |
| `Associations/AssociationBoardValidatorTests.cs` | Pure unit | What a Board must be to save: 4×4, non-empty, 100-character limit, at most 4 other spellings, board time in range — and every problem reported at once, each naming its Column and Tile. |
| `Associations/AssociationPlayServiceTests.cs` | Service + real repos + InMemory DB + a hand-moved `TimeProvider` | Solo play, each call on a fresh DbContext like a request: start writes session, game, seat, deadline and rules snapshot; starting again resumes; an expired game is settled as TimeUp (score kept) and a new one started; Draft / Unlisted access (and the share token); Classic refused only after access; every move and what it reveals; refused moves record nothing; a move at the deadline doesn't count and ends the game at the deadline; resume before and after the deadline; a running game keeps its rules snapshot when the configuration changes; a stranger gets 404, an admin may read but not move; restart of a running and a finished game, and a refused restart ends nothing; the view's `canOpen` / `canGuess` / endgame fields through a whole board. Not covered: the duplicate-`Seq` 409 — InMemory doesn't enforce unique indexes. See [`associations.md`](../quiz/associations.md) §9. |
| `Associations/AssociationViewSecrecyTests.cs` | Service + InMemory DB, JSON search | Serialises real play responses — a move, a read, a resume, a finished game — and searches the whole JSON for closed Tile texts, unsolved solutions and acceptable spellings. A leaking field added to a view DTO fails here with no new assertion (checked by leaking Tile text). |
| `Associations/AssociationLifecycleTests.cs` | Service + real repos + InMemory DB | Where Board sessions meet Classic machinery: the abandonment deadline is the game's deadline + grace, not zero (checked by removing the branch); bulk ending says TimeUp or Abandoned and replay agrees; discarding a guest session and deleting a session remove the game, its seat and its moves but not the Board. |
| `Associations/AssociationDuelTests.cs` | Pure unit, times passed in | The Duel runner (`AssociationDuel`): only the Seat whose turn it is may act, others and non-players are refused with nothing recorded; a turn opens one Tile then may Guess; wrong Guess and Pass hand over with a fresh clock, a correct one keeps the turn and restarts it; the clock running out records `TurnExpired` and a late move doesn't count; the endgame (and its length as a setting); the Final ends it and the higher score wins, equal is a tie; a forfeit is won by the one still there whatever the score; the game row it builds (seats, first seat, `SeatCount`, snapshot, move log) replays to the same game; the view hides what's closed while playing and reveals the Board — never the other spellings — after. |
| `Multiplayer/MatchRepositoryTests.cs` | Repository + InMemory DB | Matches grouped by the lobby they were played in: a lobby's matches oldest first with every player's session and score, only the matches the caller played in, another lobby with the same room code kept apart, no winner on a tie, history as one entry per lobby and paged by lobby, a match from before lobby ids as its own lobby, and a lobby whose only quiz was deleted not listed. InMemory, so the SQL translation of the grouped query is not covered. |
| `Multiplayer/AssociationMatchOrchestratorTests.cs` | Loop on its real background task + `FakeTimeProvider` + real session manager, lobby reset and repos on InMemory; SignalR mocked | The Duel in a lobby: exactly 2 players; no second start while running; countdown then board; moves broadcast, wrong Seat refused and nothing broadcast; moves before the board / without a Duel refused; the turn clock expiring at exactly 30s; a finished Duel recorded **once** (match, both sessions, the game with its moves and `SeatCount`) with the results links in `DuelEnded` and the lobby handed back un-readied; forfeit (and during the countdown) recorded with the right winner; an interrupted Duel writes nothing (checked by recording it anyway: the test fails); a rematch opened by the other player; the catch-up view. The first tests of a match loop. |
| `Multiplayer/QuizHubDuelTests.cs` | `QuizHub` via `HubHarness` (clients, groups and caller context mocked) | Picking a Board fills the server's format over the client's; everything the lobby shows of a pick is the quiz's own, not the payload's; a non-admin can't pick one in preview and gets no hint; `StartMatch` dispatches by format and relays the orchestrator's refusal; the move methods act as the signed-in account and relay the runner's sentence; `DuelState` to someone joining mid-Duel and not otherwise; leaving is `PlayerLeftAsync`. |
| `Multiplayer/QuizHubRejoinTests.cs` | `QuizHub` via `HubHarness` + `FakeTimeProvider` | The reconnect fix's server half: a rejoin moves the participant to the new connection id, is added to the group, gets the catch-up bundle, is **not** announced as a new arrival, and can use the `Context.Items` methods again; a first join is still announced. And the disconnect grace itself: a connection that doesn't come back is removed after 5s (not 4.9), `UserLeft` goes out and a Duel is left; one that rejoins inside the grace keeps its place. |
| `Multiplayer/QuizHubLobbyCapTests.cs` | `QuizHub` via `HubHarness` | The lobby size is clamped by the hub, not just the dialog: `0`, negatives and `1` become 2, `5000` becomes 10, an in-range size is kept; a lobby asked for with `0` still refuses the third player. |
| `Multiplayer/QuizHubTypingTests.cs` | `QuizHub` via `HubHarness` | Typing is told to the others and not to the one typing; refused from outside the lobby and during a match. |
| `Friends/FriendServiceTests.cs` | Service + real repos + InMemory DB | Ask, accept, decline, remove; asking twice is one request and asking back accepts; your own request isn't yours to accept; a block refuses without saying why; a closing account leaves the lists and returns with the account, and anonymising deletes its rows. Online for friends only, until the last tab closes; an invite is refused, with the reason, whenever it would lead nowhere. A name search: the exact name first, then typos and beginnings, five at most; never yourself, the guest, a closed account or someone who blocked you. A profile counts that friend's own plays and matches, and is refused to a stranger, while a request is pending and after a block. |
| `Messages/MessageServiceTests.cs` | Services + real Postgres repos on InMemory DB + `InMemoryMessageRepository` | Every message is announced to the other person and nothing goes in the bell; how many are unread, counted from the last one read; the list's last messages, newest first, without the text before a birth year; pages; only friends write, but what was written stays readable; the birth year is asked once, and 16 this year is too young; typing is told only to a friend who could read the message; a report copies ten before it, survives the original, and loses the copy when decided; only the receiver reports, and no moderator judges their own message; an account waits to close while its messages can't be deleted |
| `Multiplayer/QuizHubSuggestionTests.cs` | `QuizHub` via `HubHarness` | A player's Draft can be picked by the host only once its owner suggested it, only while they are in the lobby, and not if it was deleted or held since; the grant outlives the chat buffer; a private quiz of someone else's, a solo-only one, and a caller from another lobby are refused. |
| `Multiplayer/DuelReviewTests.cs` | Real Duel recorded by the orchestrator, then `AssociationPlayService` | Each player reviews the Duel from their own Seat (score, `mySeat`, seats, winner); the review still replays after the opponent deleted their session (`SeatCount`); a Duel session takes no moves over HTTP. |
| `Formats/PreviewFormatAccessTests.cs` | Service + real repo + InMemory DB; controller with a strict mock | A format in preview (Associations) is admin-only: a player doesn't get it from the catalogue, search, by id, its questions or a share link, and every authoring **and play** endpoint is 404 without touching the service; an admin gets all of it. The catalogue's `format` filter works for an admin and can't reach past the gate for a player. Each read is its own test because each is its own query. See [`associations.md`](../quiz/associations.md) §0. |
| `Formats/ClassicEntryPointGuardTests.cs` | Service + InMemory DB | Every Classic entry point refuses an Associations quiz — session create (user and guest), Start over, next question, resume, submit, the Classic update (which would otherwise zero the board's time) — each separately, because each fails differently without its guard. Also: a stranger gets the ordinary "not available", never a format hint; the format reaches both DTO projections. See [`associations.md`](../quiz/associations.md) §2. |
| `Auth/AuthenticationServiceTests.cs` | Service + Moq | Duplicate email/username rejected, missing default role rejected, bad credentials rejected, invalid/empty verification tokens rejected, logout no-op. |
| `Auth/NotACommonPasswordTests.cs` | Pure unit | Common/breached + single-repeated-char passwords rejected; strong passphrases pass. |
| `Visibility/QuestionVisibilityFilterTests.cs` | Filter + InMemory DB | Who may load a question: the guest-vs-owner-vs-stranger matrix over the `QuestionBase` global query filter, including the regression that made every public quiz built from newly-authored (`Private`) questions 500 for anonymous visitors, and the inverse guard that a Private question in a **Draft** quiz stays hidden. Asserts on the `Include`d navigation, not just the join row — the row always loaded; it was `Question` that came back null. See [`quiz-visibility.md`](../quiz/quiz-visibility.md). |
| `Visibility/QuizQueryFilterTests.cs` | Filter + InMemory DB | `Quiz`'s only global filter is soft delete. Pins that Draft and Unlisted quizzes are **not** hidden by EF (visibility is each entry point's job), and shows why: a stranger's session on an Unlisted quiz must still load its `Quiz`. Fails if a visibility filter is added back — read [ADR 0019](../adr/0019-quiz-visibility-is-enforced-at-each-entry-point.md) first. |
| `Playing/AnswerOptionOrderTests.cs` | Pure unit + InMemory DB | Answer options are shuffled at serve time, deterministically. Pins the whole positional distribution (not just "not first") and the exact permutation, because the two tempting simplifications — seeded `Random`, `string.GetHashCode()` — pass every behavioural test and break only across a restart or a runtime upgrade. See [`../adr/0006-answer-order-is-shuffled-at-serve-time.md`](../adr/0006-answer-order-is-shuffled-at-serve-time.md). |
| `Playing/MatchReadsTests.cs` | Service + real queries + InMemory DB | The two reads over a recorded match: the player roster, and who may see it. Pins the distinction the answer-row design rests on — `TimedOut` (sat a question out) is not `NotAnswered` (had left) — and the peer rule, the only place in this service where "not yours" still means yes. The negatives are the load-bearing ones: a stranger may not read a match session, and a single-player session is never peer-readable, so the rule cannot widen access to solo play. The Classic match loop that WRITES these rows is still untested — [`../quiz/multiplayer.md`](../quiz/multiplayer.md) §8 says why; the Duel loop is (`AssociationMatchOrchestratorTests`), and its harness is the pattern to copy. |
| `Playing/SessionResumeStateTests.cs` | Projection + InMemory DB | `QuizSessionDto.ResumeState` hands back exactly the question set, in the order, that the resume walk itself iterates. Every test is a way for the two to drift: an answered question or a wrong-version row makes the "Session In Progress" screen promise questions resume won't give. See [`../quiz/session-resume-screen.md`](../quiz/session-resume-screen.md). |
| `Playing/SessionHistoryPagingTests.cs` | Service + InMemory DB | The play-history list. Paging: sessions on a soft-deleted quiz are excluded from both the count and the page (they were counted but dropped — 22 cards on a page of 24), the last page holds exactly the remainder, the history's own page-size cap. Filters: title search, the quiz facets under the catalogue's field names, the computed `status` (abandoned wins over completed), half-open date ranges, `accuracy` vs `totalScore` sort, deterministic tie-breaking, the quiz's category and colours on each row, and that no filter widens past the caller's own sessions. InMemory doesn't reproduce the SQL paging push-down or prove the `CASE` translates — both were also checked against Postgres. See [`../quiz/user-stats-history.md`](../quiz/user-stats-history.md). |
| `Playing/SessionAbandonmentTimeoutTests.cs` | Service + InMemory DB | The abandonment check cannot void a session the catch-up walk would have resumed — stated behaviourally (a session at the walk's furthest reach is still resumable) so it survives a refactor of the arithmetic. Also the min()-of-two-caps deadline, and that a never-played session still ages out. See [`../adr/0008-abandonment-cannot-outrun-the-catch-up-walk.md`](../adr/0008-abandonment-cannot-outrun-the-catch-up-walk.md). |
| `Playing/TimedOutAnswerKeyTests.cs` | Real `SubmitAnswerService` + InMemory DB, seeded through a second context | A timed-out multiple-choice question names its correct option — every one for multi-select — though a timeout is never graded and grading is what used to load the options; without instant feedback it reveals nothing. Seeded through another context on purpose: with one, the options are already tracked and the bug can't show. |
| `Editing/QuizQuestionVersioningTests.cs` | Pure unit | The copy-on-write edit diff never mutates or deletes a live join row — it retires and inserts — so a session pinned to an older quiz version keeps its exact question set, order, points and time limits. See [`../quiz/quiz-editing.md`](../quiz/quiz-editing.md). |
| `Discovery/QuizVarietyOrderingTests.cs` | Pure unit | The catalogue's "variety" ordering interleaves categories, newest of each first, so a new user sees breadth instead of a wall of one category. Plain LINQ, so it runs identically here and in SQL. See [`../quiz/quiz-discovery.md`](../quiz/quiz-discovery.md). |
| `Questions/AcceptableAnswerRulesTests.cs` | Pure unit | What `Normalize` stores in the acceptable-answers JSON column. Every write path funnels through it — the per-type endpoints, AI import, CSV import — so this is what ends up persisted. |
| `Questions/PublicQuestionVisibilityTests.cs` | `QuestionService` + mocked repository | Who may make a question Public (staff only, 403 otherwise), that anything unrecognised is Private, that `"Global"` still means Public, and that an owner may keep an already-public question public. [`question-bank.md`](../quiz/question-bank.md). |
| `Questions/PickingScopeTests.cs` | Real `QuizService` / `QuestionService` + repositories + InMemory DB, running as an admin | Nobody adds someone else's private question to a quiz; a Public one is fine; an admin editing someone's quiz keeps its private questions; the own-or-public and public-only search clamps. [`question-bank.md`](../quiz/question-bank.md), "Picking". |
| `Ai/ScreenshotImport/ScreenshotImportServiceTests.cs` | Real `ScreenshotImportService` + repositories + InMemory DB, mocked model | Every review-row state from one read, where each answer came from, the type choice, thinking off and WebP for the read, an empty image costs no allowance, the per-image allowance (SuperAdmin unlimited), the off-switches, a non-image refused before any call, capitals recased by letter case only (a short answer like NATO kept), and that reads never take a quiz slot. [`screenshot-import.md`](../quiz/screenshot-import.md). |
| `Playing/GuestFreeQuizTests.cs` | Controller + mocked service | A guest's free quiz is spent when it **starts**: the cookie carries the session id from creation, a second quiz is refused however the first ended, a failed start spends nothing, a started session that still exists can be carried on with and one that is gone cannot, and `/finish` leaves nothing to come back to. |
| `Stats/UserStatsServiceTests.cs` | Service + InMemory DB | Profile play-stats inclusion rules, all three easy to get wrong and impossible to spot when wrong: guest sessions never count, abandoned sessions don't drag the average down, only graded answers reach accuracy — and Associations plays are left out, so scores stay on one scale. |
| `Users/UserServiceRoleTests.cs` | Service + real repo + InMemory DB | The privilege-escalation rules on "change user role": only a SuperAdmin may grant or remove SuperAdmin, and a protected account's roles can't be changed at all. Also pins the *inverse* of the guard it replaced — demoting the only unprotected SuperAdmin now succeeds — so the removed count-based lockout can't quietly come back. See [`../adr/0011-system-accounts-are-protected-rows.md`](../adr/0011-system-accounts-are-protected-rows.md). |
| `Users/UserServiceDeleteTests.cs` | Service + real repo + InMemory DB | Every cell of the administrative-delete matrix: an Admin may delete plain users only, a SuperAdmin anything unprotected, nobody a protected account or themselves. The load-bearing case is a protected account with **no roles at all** — the guest placeholder sails past the elevated-role check, so protection is the only thing stopping it. Until ADR 0011 the sole check was "is the caller an Admin?", and the deletion it allowed has no undo. |
| `Users/AccountClosureTests.cs` | Service + InMemory DB | Self-service closure: the three states (active / requested / anonymised), that a second request doesn't restart the 30-day clock, that the scrub keeps the row and destroys the person in it, that the sweep is idempotent, and that it skips protected accounts even if the request-time check were bypassed. See [`../auth/account-closure.md`](../auth/account-closure.md). |
| `Auth/AccountClosureLoginTests.cs` | Service + real repo + real closure service + InMemory DB | That signing in during the grace period actually cancels the closure — wiring across three classes, so nothing here is mocked that matters (see pattern E). Its twin test is the safety net: an **admin-deleted** account is also soft-deleted, and must stay locked out despite login's widened lookup. |
| `Users/EmailReservationTests.cs` | Real repo + real closure service + InMemory DB | Who owns an address, as signup sees it: live and closing accounts hold theirs, admin-deleted and anonymised ones don't. Four states in one query, and the query and the column states are written by different classes — a mock would let them drift, which is how a closing account's address came to read as free. |
| `Auth/AccountClosureExternalLoginTests.cs` | Service + real repos + real closure service + InMemory DB | The same claim for Google/Microsoft sign-in, both branches: an already-linked identity, and a first sign-in whose verified email matches a closing password account. It exists because the password-path test above passed while external sign-in still resolved its user through the filtered `GetByIdAsync` — a closing account came back null and a returning Google user was told `Invalid credentials`. The external-login repository is real here too: mocking it hides the bug, because the link row **is** found and it is the user lookup behind it that fails. |
| `Auth/InviteCodeServiceTests.cs` | Service + InMemory DB | Mint-time invite rules, load-bearing one being the escalation guard: a role-granting code is a second way to hand out that role, so an Admin must not be able to mint themselves a SuperAdmin code and walk around the guard on role updates. See [`../auth/invite-code-system.md`](../auth/invite-code-system.md). |
| `Auth/ExternalAuthenticationTests.cs` | Service + Moq + real TokenService | Google/Microsoft sign-in: login-or-link resolution, invite-gated external signup, and the signup-ticket boundary. The provider verifier is mocked (their crypto isn't ours to test); the ticket is a real signed JWT, so tamper rejection and "an access token is NOT a ticket" are asserted against the real implementation. See [`../auth/social-login.md`](../auth/social-login.md). |
| `Auth/PwnedPasswordsCheckerTests.cs` | Pure unit (internals) | The two pure halves of the k-anonymity lookup: how the hash is split, how the response is read. Worth testing because **every way it breaks looks like working** — a case change or a stray `\r` turns "breached" into "no match", which is what a healthy check returns for a good password. See [`../auth/password-policy.md`](../auth/password-policy.md). |
| `Ai/AiConfigurationResolverTests.cs` | Pure unit | The decision table behind "a broken AI configuration switches the feature off, it does not stop the app". Two properties matter more than the cases: no input ever throws, and unavailable implies `Enabled == false`. See [`../adr/0004-ai-misconfiguration-disables-the-feature.md`](../adr/0004-ai-misconfiguration-disables-the-feature.md). |
| `Ai/AiAccessTests.cs` | Reflection + Moq | AI is for Admins, SuperAdmins and Teachers: `AiQuizController` and `FactQuizController` carry `RoleRules.AiRoles` and no action reopens itself; `ai-import` (saves a reviewed quiz, calls no model) stays open to every signed-in user; the daily limit is none for a SuperAdmin, the default for Admin and Teacher, zero for anyone else. |
| `Ai/AiGenerationJobTests.cs` | Real job service, runner and repository over InMemory, reached through scopes as in the app; the generation, notifications and audit mocked | A generation as a background job (flow doc §3c): starting answers at once and hands the job to the worker; a second start while one runs returns the first; another author isn't held up; a return path outside the app is dropped; a job is its owner's alone; the outcome is stored as the body the synchronous endpoint returns — success, a question from grounding, a failure with its retry time; each stage is on the row while it happens; a crash, a stopping server and a restart each end the job readably; a job runs once; with nobody watching the author is notified with a link back, once, in words that fit the outcome, and not at all once collected; and a notification's link is a path inside the app or nothing; the recent list holds the author's successes newest first, collected or not, and stops at the sweeper's cutoff (checked by dropping the status filter, and the date window, 2026-12-10). |
| `Ai/OpenAiCompatibleQuizAiProviderTests.cs` | Pure unit (captured request) | What goes on the wire: `max_tokens` is the caller's ceiling plus the vendor's `ThinkingTokens` (nothing added to a call with effort `none`) — on the quiz ceiling and on a per-call one like the palette's. Too low cuts a reasoning model off before its answer. |
| `Ai/AiGenerationServiceAvailabilityTests.cs` | Service + Moq | `IsAvailableAsync` agrees with the gates inside `GenerateAsync`. The budget case is the one pinned: it's one `await` a refactor can quietly drop while everything compiles and every other test stays green — and the symptom is a live Generate button that 503s. |
| `Ai/AiJsonExtractorTests.cs` | Pure unit | The server's only look at model output: "is there a usable JSON object in here?" That answer decides whether a retry is worth a second call and whether the user's quota slot is released. Semantic validation is deliberately not here — it lives in `parse-ai-output.ts`. |
| `Ai/WikiTablesTests.cs` | Pure unit + a real page (`Fixtures/wikipedia-world-cup-finals.html`) | The Wikipedia table parser ([`../quiz/table-facts.md`](../quiz/table-facts.md)): rowspan and colspan on a grid, two-row headers merged, a full-width row as a `Group`, footnotes / sort keys / legend marks removed, line breaks and blocks spaced, fact-less columns dropped, prose tables and nested tables refused, same-shaped tables joined, section labels; the real *List of FIFA World Cup finals* reads one row per final with no marks left; money to the unit is rounded to three figures and nothing else is. Checked by breaking rowspan handling, and by not rounding (2026-12-10). |
| `Ai/WikipediaTableFactsTests.cs` | Pure unit + a fake Wikipedia handler | Which list is chosen (prefix, most words, fewest extra words, the neighbouring-pair rule, Albanian inflection); the sample's format, cap, eras, variety by seed, shares by table size and character cap; no list, an HTTP error, a slow or oversized page, an unconfigured language and the switch all give no facts without throwing; a page is fetched once; the service resolves as a typed HttpClient, as Program.cs registers it. Checked by removing the prefix rule, and by a second public constructor (2026-12-10). |
| `Seeding/ReferenceDataSeedingTests.cs` | The starter lookups in every environment (ADR 0052): a fresh Production database gets the four difficulties (Easy, Medium, Hard, Expert), four languages and 24 categories with their palettes, and no sample questions; a second start adds nothing; a table an admin filled is never added to; Development's sample questions are built on the starter lookups. Checked by skipping the seeding, and by seeding a table that already has rows (2026-12-12). |
| `Email/EmailCheckTests.cs` | The admin's email check against a stub Brevo: an accepted test returns Brevo's message id, sent to the address with the test subject; a refusal says what Brevo said (`Brevo refused it (401): Key not found`); an unreachable Brevo is reported, not thrown; real email still never throws; the delivery lookup asks for that message and reads its events, oldest first; a refused lookup is an error, not an empty answer; the status is the furthest the message got (delivered beats deferred); with no provider, the check says nothing was sent. Checked by putting deferred ahead of delivered, and by dropping Brevo's message from the error (2026-12-12). |
| `Email/EmailTemplatesTests.cs` | Pure unit | What every email keeps whatever its design (`docs/auth/email-design.md`): nothing passed in becomes markup, the link is encoded in the HTML and raw in the text, no images, Outlook on Windows kept from the web font, the signup question's "not me" answer in both parts. Checked by removing the encoding, the Outlook comment and the text answer (2026-12-28). |
| `Email/EmailSamplesTests.cs` | Pure unit + Moq | What System checks can preview and send: every method in `Emails` has a sample, every subject says it is a test, the named email is the one sent (none named is the plain test), an unknown name is refused with nothing sent. Checked by dropping a sample, the `[Test]` prefix and the lookup (2026-12-28). |
| `Ai/QuizGroundingTableFactsTests.cs` | Pure unit + Moq | Where a list's rows join grounding (ADR 0051): after an article, after a broad topic's articles, alone for not-found, too-thin, "none of these" and a search outage, not alone under `MinFactsAlone`, the author's article question still first, nothing changed without the fetcher. |
| `Ai/AiPromptBuilderTests.cs` | Pure unit | The prompt's invariants, asserted directly rather than golden-matched: an interesting quiz is asked for without loosening what is true in either mode, maths is asked for as plain Unicode text and LaTeX is forbidden, no entity ids ever reach the model, questions carry no category or language, the allowed-types and time-limit vocabularies are closed; with "Add pictures" on, an image search phrase — never a URL — on at most 10 questions, only on a question that asks about the picture and never as decoration; a level the author chose is what the questions are written for, with the ends described, and no level means none is aimed at; and a shape whose field list stays comma-correct with every optional field on; a list's rows named in the opening and given their rule (read a row whole, keep its values, one question per row), alone or beside an article, and no rule without them. A leaked primary key here would still generate a fine quiz, which is exactly why it needs a test. |
| `Ai/AiVocabularyTests.cs` | Service + Moq | The seeded "Unspecified" lookup is never offered to the model, case-insensitively and after trimming, while real names still reach the prompt. Regression test: the wizard used to send the whole lookup table, the model duly picked it, and the builder opened with a category the API refuses. See [`../adr/0007-a-forbidden-lookup-is-never-offered.md`](../adr/0007-a-forbidden-lookup-is-never-offered.md). |
| `Ai/AiGenerationServiceSourceModeTests.cs` | Service + Moq | Source mode (the author's own material): refused, before anything per-user, unless the vendor entry allows it; available only with both the vendor and the feature on, and closing it leaves Topic mode alone; material in an unsupported language refused without reserving quota; the prompt offers only the material's language, ignoring a named one. |
| `Ai/AiGenerationServiceGroundingTests.cs` | Service + Moq | Grounding inside a generation: a question to the author (language, article, outage) comes back **before** any allowance is reserved; a grounded prompt carries the article, asks for quotes and drops the from-memory rule; explanations state the fact rather than cite "the article"; a forged `Grounding` on the request is ignored; the prompt says when Wikidata facts follow the article. |
| `Ai/QuizGroundingTests.cs` | Pure unit + Moq providers | The grounding decision (§2e): the language from the author, the topic's own words, or the title tiebreak, else ask; an article picked, asked about, too thin, or declined; an outage asked about, and answered "from memory"; Wikipedia first and Microsoft Learn only when Wikipedia isn't sure (ADR 0039); a picked article fetched from the source it came from. |
| `Ai/QuizGroundingBroadTests.cs` | Pure unit + Moq planner and provider | A broad topic (§2f): grounded in several articles with nothing asked and the topic itself never looked up; one text with a marker line per article; unsure, thin, missing and unreachable subtopics dropped; two subtopics on one article counted once; too few articles written from memory; an outage asked about; each article cut to its first paragraph and whole paragraphs from a random place in the rest — in order, no heading lines, a different stretch on different reads. And when nothing is planned: a single subject, no plan, a picked article, "none of these", the switch off, a language still to settle. An article that never names the plan's anchor is left out as off topic, and an anchor not in the topic is ignored (checked by removing the filter, and by accepting any anchor, 2026-12-10). |
| `Ai/TopicPlannerTests.cs` | Real `TopicPlanner` + Moq model, ledger and quota | The plan call (§2f): the prompt names topic and language; its own reasoning effort and ceiling; a `TopicPlan` ledger row with the cost and no slot; planned once per topic and language; a pool asked for and a random part of it drawn; the next quiz on a topic draws what the last ones didn't, a new pool is asked for when it runs low — without what was used — and the old one starts over if that fails; one author's draws don't use up another's; an unusable reply is asked for once more, and two of them or a provider failure is no plan, never an error; the kind is read from `type` too; nothing spent when signed out, out of generations, over budget or switched off; and how a reply is read — single, broad, fenced, trimmed, capped, anything else refused; the pool is asked for as wide subjects, not single famous examples; a set is asked for by its members, with Wikipedia's qualifiers, and with an anchor, which is read when there is one and comes with every draw (checked by dropping it from the draw, 2026-12-10). |
| `Ai/QuizGroundingWikidataFactsTests` (in `WikidataFactsTests.cs`) | Pure unit + Moq | Wikidata facts go under a Wikipedia article only — never under a Learn page — and their absence leaves the article as it was. |
| `Ai/WikipediaSourceProviderTests.cs` | Real Wikipedia responses (recorded fixture) | A clear topic selected and cut to budget at a paragraph (or a word); a disambiguation page, or a stub with a longer runner-up, asks; a picked article fetched by title; the title tiebreak across editions; unreachable is an outcome, a passing error retried once, a lasting one *unavailable* — never "not found"; every request names itself and repeats come from the cache. |
| `Ai/MicrosoftLearnSourceProviderTests.cs` | Real Learn MCP responses (recorded fixture) | English only; a clear title used, a topic spanning pages asked about; nothing fetched for a topic Learn has nothing on; a page matched by its address; one-word overlaps never offered; only Learn documentation URLs are ever fetched; a gone page is not found, an outage unavailable. |
| `Ai/SourceRoutingTests.cs` | Pure unit | How several sources' answers combine (ADR 0038): a disambiguation page asks even when another source is sure; one sure source wins; two by the better title, a tie asks; offers merged best-first; unreachable sources named. Also `Settles`, and the candidate DTO's `provider` and `key`. |
| `Ai/SourceSelectionTests.cs` | Pure unit | The title rule that decides whether an article is a clear match — shared words, then precision; a redirect counts as the title; stubs skipped; a disambiguation page asks with the real articles; one word of three, or a title mostly about something else, asks; no shared word is not found. |
| `Ai/TopicLanguageTests.cs` | Pure unit | Telling English from Albanian by the topic's own words, and saying "can't tell" rather than guessing. |
| `Ai/SourceLanguageDetectorTests.cs` | Pure unit | The language of an author's material by function words across ten languages — Italian is not Albanian. |
| `Ai/SourceFileReaderTests.cs` | Pure unit | Text out of an uploaded .txt, .md, .docx or PDF (words spaced even when placed separately); a scan, a corrupt PDF, another format, an oversized or empty file refused by name; material in another language refused; long material cut at a word and said so. |
| `Ai/WikidataFactsTests.cs` | Real Wikidata entity answers (recorded fixture) | The facts under a grounded article: the right properties in the quiz's language, the latest dated figure with its year, units in words, a fact about itself left out, a value with no name in the language left out; whole lines within budget; a 429 or a timeout means no facts, never an error. |
| `Facts/FactQuizBuilderTests.cs` | The real shipped packs | Fact quizzes (`docs/quiz/fact-quizzes.md`): over 200 seeds, every key agrees with its fact; same-name capitals asked; Albanian genitive and definite forms; several wordings per quiz, a wording that can't be filled gives way; difficulty from popularity; types and languages a pack can't serve are refused. |
| `Facts/FactQuizControllerTests.cs` | Controller + real packs | `GET /quiz/fact-packs` and `POST /quiz/fact-quiz`: what a pack reports it can do; the reply grounded in `wikidata` with the facts as its source text; unknown pack → 404, unservable request → 400. |
| `Facts/FactQuizFixtureDump.cs` | Not a test | Re-records `fact-quiz-replies.json` for the frontend when `FACT_DUMP` is set; does nothing otherwise. |
| `Media/MediaProcessorTests.cs` | Pure unit; real audio fixtures (ffmpeg, commands in the file) | What an upload really is, from its bytes: a text file renamed `.png`, SVG and HTML refused; a PNG signature over garbage refused on decode; re-encoding strips EXIF/GPS; ≤1600 px WebP + 400 px thumb, no upscaling; side and pixel limits checked from the header; MP3/M4A/OGG accepted with their measured length; a 61 s clip refused; a long clip hidden after junk bytes refused; an MP4 named `.m4a` refused; tags stripped. Caught TagLib measuring a 61 s MP3 as 35 s. |
| `Media/MediaPipelineTests.cs` | Service + InMemory DB + in-memory storage (`MediaWorld`) | Upload, dedup by hash, the unsaved-upload cap and what it ignores, removed hashes; attach-on-save copies the asset's URL and kind, refuses unknown/removed assets and audio covers; quota charged on save not upload, daily limit with UTC reset, reuse free, same asset on edit not recharged, storage counts distinct files, a multi-question save tallied; the sweep's 24 h / 7 d / in-use / builder-copy / undo / tombstone / unreachable-bucket cases. |
| `Media/VideoCutPipelineTests.cs` | Service + real repos + InMemory DB + in-memory storage + a fake ffmpeg (`VideoWorld`); the runner reached through real scopes | A Video question's video from upload to sweep: signed URL vs through-API, the 200 MB and three-waiting-sources limits, not-a-video refused and deleted, 3 minutes, a source recorded without a URL, dedup, someone else's upload; every cut rule; the worker's three assets; a question saved while the cut runs attached later with its author notified; a failed or expired cut; one charge for three files; whose cut may go on a question (a copy shares it); the sweep keeping a saved question's reveal and frame and dropping the source and abandoned cuts. Caught nothing yet — written with the code; three were checked by breaking what they protect. See [`../media/video-cuts.md`](../media/video-cuts.md). |
| `Media/StockVideoTests.cs` | Each free-video library against canned API answers (fake `HttpMessageHandler`) + `VideoWorld` | Pexels: key sent, cached, over-long and off-host results dropped, the 720p file chosen, credit kept; Pixabay: `safesearch`, the 24-hour cache, credit; NASA: partner footage hidden at search and refused at import from its metadata, `~medium` and "Video: NASA", a 45-minute video refused before download, ids with spaces; Commons: a 720p transcode, non-commercial licences out; an unknown id is 404; a redirect off the library's hosts refused, on them followed; a library without a key disabled; a library video cut with no rights box and its credit on all three parts and the question; a second author may cut a shared library source but not someone's upload; `VideoRendition.Pick`; `MediaCredits.Line` for each library — each broken in turn on 2026-12-15 (credit not copied, ownership relaxed for uploads, off-host redirect followed, NASA metadata unchecked, question credit dropped) and failing; Commons takes only versions a browser plays (the `.mov`/`.mpd`/Theora versions listed for a real file) and `PlaysInBrowsers` per type; free-video imports have their own waiting limit of 10, apart from 3 uploads — both failed with the fix removed (2026-12-17); Pixabay's 429 says when its limit resets (`X-RateLimit-Reset`: seconds, minutes, or *later*) — failed with the old fixed message |
| `Media/VideoRightsTests.cs` | `VideoWorld`, plus a real `ModerationService` on the same database | The author's rights confirmation (ADR 0053): no upload starts without it, an uploaded source's cut refuses without it and records when and the source's hash. Removing any part of a cut removes all three, the question loses its video and cut, and the cut can't be attached again; the source is blocked by hash even after the sweep took its row. Each was checked by breaking it. See [`../media/copyright.md`](../media/copyright.md). |
| `Media/FfmpegVideoToolsTests.cs` | Real ffmpeg and ffprobe; `[FfmpegFact]` skips when they aren't on PATH | ffprobe's length, size and sound; HTML named `.mp4` and audio alone refused; a frame-accurate cut scaled to 720p with the source's title stripped; the stop frame's size; a portrait video keeps its short side at 720; no upscaling. Sources are generated with ffmpeg's test patterns, so no video is committed. |
| `Playing/WhatHappensNextPlayTests.cs` | Real `SubmitAnswerService` and `AnswerGradingService` + InMemory DB, seeded through a second context | The play payload never contains the reveal (serialised and searched); watching the lead-up costs no time (an answer that would have timed out without the lead-in scores); the answer and a timeout bring the reveal, with feedback or without, never under a cover; the review's reveal follows the key; an unready quiz can't start; the deadline's video allowance. See [`../quiz/what-happens-next-questions.md`](../quiz/what-happens-next-questions.md). |
| `Questions/WhatHappensNextQuestionTests.cs` | Pure unit + reflection + repositories on InMemory DB | Four options, one correct, each with text; never multi-select; the video endpoints and the create/update endpoints carry `RoleRules.VideoQuestionRoles`; never in the bank's multiple-choice list or its editor; its DTO reads Processing until attached; the solo-only and not-ready reads. |
| `Security/MediaEndpointTests.cs` | Pure unit (reflection) | `POST /api/media` needs sign-in, carries the `media-upload` rate limit and a request size cap; no question, quiz, AI-import or Associations write model has a URL or media-type property (ADR 0032). The stock-image endpoints need sign-in, search carries `media-search` and import `media-upload`; the import body has only `provider` and `id` (ADR 0035). |
| `Security/GlobalExceptionHandlerTests.cs` | Pure unit (`DefaultHttpContext`) | A `ServiceUnavailableException` is a 503 whose body says `isCustomMessage`, so the client shows its sentence; any other exception is a generic 500 without it. See [`error-handling.md`](error-handling.md).; a `VideoToolException` is a 503 the user is shown — *ffmpeg isn't installed* without the server's paths, else *couldn't be processed* — failed as the generic 500 before (2026-12-20) |
| `Media/StockImageTests.cs` | Providers over a fake `HttpMessageHandler` + `MediaWorld` | Wikimedia Commons, Pixabay, Pexels and NASA in the picker: the blended search (order, a busy source named, busy is never "nothing found"), NASA's credit rule, Pixabay's User-Agent; a source that can't be reached (network, timeout, a non-JSON answer) is a 503, not a 500; previews off the source's image host left out of the grid; the licence filter (PD, CC0, CC BY, CC BY-SA in; NC, ND, fair use, GFDL-only, non-free out), Commons' HTML Artist made plain, search order and dropped GIFs, a repeated search answered from cache, query and page validation, an unknown source refused and Pexels off without a key, the Pexels key sent bare; imports that store the image with the source's credit and download only from the source's host, a licence changed since the search refused, Commons thumbnails on `thumb.wikimedia.org` (the shape seen live) listed and imported, a protocol-relative or http Commons URL fetched over https, a download URL off the declared host (or not https) never fetched, the size cap with and without a Content-Length, the credit copied onto a question and cleared with the image, only https credit links kept, hand-uploaded bytes gaining the credit; the AI path (`AutoImportAsync`) — a result titled with the phrase preferred over the source's first (`RankByTitle`: whole phrase, then every word, then the rest), best Commons result, Pexels fallback, moving past a result that fails at import, 404 with nothing stored, 503 only when both sources are down, the phrase validated like a search. See [`media-pipeline.md`](../media/media-pipeline.md) §7. |
| `Moderation/ModerationTests.cs` | Service + InMemory DB (`ModerationWorld`), notifications and audit captured | Reports and the moderators' actions: a wrong-answer report needs the correct answer; unknown reason, no target and your own content refused; one open report per person per item, a resolved one doesn't block another; wrong answers go to the author with the reporter's words, staff content skips that step; 10 inappropriate-media reporters hide the image and 9 don't; offensive text holds every quiz the question is live in; 10 harmful reports hold a quiz; wrong answers never hide; the threshold is configurable; the author sees only wrong-answer reports on their own content and answers Fixed or Not a mistake (with a reason), each reporter told; the lanes — urgent at the first harmful report, with the author then escalated at 7 days or 5 reports, spam/copyright/other need attention; reporters never named; Reject restores media and releases holds; Uphold with remove takes the file out everywhere and blocks a re-upload; an upheld harmful report unpicks; picking notifies a community author and needs a Public, unheld quiz; hide/show by hand; an Unlisted quiz or private question you never played is the same 404 as an unknown id (and stores nothing), while someone who played it through its link can report it and its questions. See [`moderation.md`](../media/moderation.md). |
| `Moderation/HoldAndPickedEntryPointTests.cs` | Real `QuizService` + repo + InMemory DB | A held quiz at every entry point (ADR 0034, like ADR 0019): out of catalogue search and the paged public list; no listing and not in the sitemap; by id for the owner and admins only; never through a share link; played and hosted by its owner alone whatever the status or token. The catalogue's `picked` / `community` split, the sitemap holding picked quizzes only, house quizzes picked at creation, and a hidden image's URL never in a play payload. |
| `Moderation/AutoPickTests.cs` | Real `QuizService` + repo + InMemory DB; `QuestionService` + Moq | `quiz:autopick`: a holder's new quiz is picked but not house; staff always auto-pick, anyone else needs the permission. Editing a picked quiz without it unpicks it, with it keeps it, and a status-only change keeps it; a question edit without it unpicks every quiz the question is live in. The board save is in `AssociationBoardServiceTests`. See [`moderation.md`](../media/moderation.md) §5. |
| `Questions/QuestionDeleteTests.cs` | Real `QuestionService` + `QuestionRepository` + InMemory DB (`ModerationWorld`) | Deleting (ADR 0050): refused while in a quiz now, with the message's count and the usage naming the quizzes; kept (`DeletedAt`) when only deleted quizzes point at it, and gone from the bank; an older version doesn't count as used; never used is removed; someone else's private quiz counted, not named, except to admins. Each was checked by breaking it. |
| `Moderation/ReportFixTests.cs` | Service + InMemory DB (`ModerationWorld`), notifications and audit captured; the search's clamp and filter on the DB | Needs fixing (ADR 0049): an upheld report shows on its owner's quiz with reasons, reporters' words (never a harmful report's) and the note; open or rejected ones don't; someone else's quiz is a 404 and their questions aren't listed; only the author or a moderator marks it fixed; a held quiz comes back once fixed (owner told), stays held while anything else in it needs fixing or a harmful report is open, and a hold placed after the uphold stays; the bank's `needsFixing` filter, narrowed to your own questions unless admin; undo restores the flag and the hold at its old time, is the fixer's (not the author's after a moderator's fix), lasts 10 minutes, and leaves a moderator's later hold or release alone. Each was checked by breaking it. |
| `Moderation/CopyrightNoticeTests.cs` | Service + real repos + InMemory DB (`ModerationWorld`), notifications and emails captured | The takedown channel (ADR 0053): a notice needs contact details, the work, a full link, both statements and a signature (and stores nothing otherwise); its reference; the quiz read from every page of ours that names one, a share link resolved, an unknown page kept without one; a bot's hidden field answered and dropped; an open notice lists the linked quiz's cover and media; Removed takes the file off the question and the cover that shared it, blocks it, tells the author why (never who) and emails the claimant; it can hold every quiz the question is in; it needs a target; Rejected needs a reason and emails it; a decided notice can't be decided again; removals count against the author. One was checked by breaking it (the hidden field). See [`../media/copyright.md`](../media/copyright.md). |
| `Security/ModerationEndpointTests.cs` | Pure unit (reflection) | Both moderation controllers need a signed-in caller, and every `api/moderation` action — the copyright notices' included — is gated by a permission (`moderation:manage`, or `quiz:pick` for pick/unpick). The public copyright form needs no account but carries the `copyright-notice` rate limit. |
| `Security/FileStoreEndpointsTests.cs` | Pure unit (reflection) | No controller injects `IFileService`: the generic file store has no HTTP surface, because the old `/api/files` let any signed-in caller delete or list anyone's files. Scans every controller in the API assembly so a new one under any name is caught; also checks a known controller is in the set, so it can't silently check nothing. |
| `Security/QuestionEndpointsAuthTests.cs` | Pure unit (reflection) | Every `QuestionsController` action needs a signed-in caller: the class carries `[Authorize]` and no action has `[AllowAnonymous]`. By reflection so a new action is covered without a new test; also checks the search routes the finding was about are in the set, so it can't silently check nothing. |
| `Security/RateLimitPartitionTests.cs` | Pure unit (`DefaultHttpContext`) + one `WebApplication` | Which rate-limit bucket a request lands in (and that Admins get 120 media uploads an hour, everyone else 30): per user when signed in (two accounts on one school IP don't share), per IP when anonymous, `CF-Connecting-IP` / `X-Forwarded-For` / `X-Real-IP` can't choose the bucket (ADR 0027), a hub's connection traffic is exempt but its `negotiate` is counted — and that `MapHub` really tags every endpoint it maps, negotiate included, for all three hubs. See [`rate-limiting.md`](rate-limiting.md). |
| `Security/QuizReadAccessTests.cs` | Controller + Moq | Who reads a quiz by id and its questions: Public by anyone; Draft/Unlisted only by the owner, an admin, or (Unlisted) the share token — never a Draft by token; `/questions` (the answer key) owner/admin only at every status. A 404 for everyone else. The anonymous answer-key read found in production 2026-10-18. Also the shared-link preview card: anonymous, card fields only (pinned by property list), 404 for a Draft or a wrong token. See [`quiz-visibility.md`](../quiz/quiz-visibility.md). |
| `Discovery/QuizListingTests.cs` | Controller + real service and repo + InMemory DB | The quiz listing's two anonymous endpoints: a guest gets a Public Classic quiz's facts and `Cache-Control: public, max-age=300`; a Draft, Unlisted, soft-deleted or preview-format quiz is the same bare 404 as an unknown id **for a guest, the owner, an admin and a Teacher alike**; `/listings` holds exactly the eligible quizzes; the DTO has no field for status, share token, owner or questions. See [`quiz-listing.md`](../quiz/quiz-listing.md). |
| `Discovery/PlayedQuizTests.cs` | Service + real repo + InMemory DB | The catalogue's `played`: a quiz the caller finished alone or in a match; not one left halfway, still open or finished by someone else, and never for a guest. |
| `Discovery/QuizUpdatedAtTests.cs` | Service + InMemory DB; `QuestionService` + Moq | `Quiz.UpdatedAt` (the sitemap's lastmod) moves on a quiz edit and a status change, and every question type's edit touches the quizzes it is live in — a refused edit touches nothing. The bulk `UPDATE` itself can't run on InMemory (checked on PostgreSQL). |
| `Security/RolesEndpointTests.cs` | Controller + InMemory DB, JSON | `GET /api/Roles` and `/{id}` return `RoleDTO` — no `concurrencyStamp`, `userRoles` or `rolePermissions` in the JSON, `isActive` and `description` still there — and a missing role is 404. |
| `TestSupport/TestCurrentUserService.cs` | Helper | Test double for `ICurrentUserService` (drives the DbContext query filters). Its `IsAdmin` defaults to **true**, which short-circuits every filter to "see everything" — so a visibility test must set `IsAdmin = false` explicitly or it proves nothing. |

### Frontend — unit tests (`src/**/__tests__`)

| File | Covers |
| --- | --- |
| `src/features/what-happens-next/__tests__/play-phase.test.ts` | Every path through a Video question on screen: lead-up, split, answer, reveal, result; one tap when autoplay is refused; a video found unplayable after that; a hidden video; events out of order change nothing. |
| `src/features/what-happens-next/__tests__/cut-rules.test.ts` | The editor's handles obey the API's cut rules — the same table as `VideoCutPipelineTests` — and 2,000 drags of any handle anywhere never leave an invalid cut. |
| `src/features/what-happens-next/__tests__/video-cut-editor.test.tsx` | The cut editor: no file can be chosen until the rights box is ticked (ADR 0053), and *What can I upload?* goes to `/copyright`; the preview keeps playing from the file; change or remove the video; the two-step walkthrough; the handles, frame steps, ⏮ ⏭ and ±5 landing on the stop point; the cut saving itself once the handles rest, and once an upload left mid-way finishes; the status line or card. |
| `src/features/what-happens-next/__tests__/free-video.test.tsx` | Find a free video: only the libraries switched on, each named and linked; search, pick, import by provider and id with no rights box; the preview from the library, the title and the credit line linked; the default cut saved from the imported source; *Getting the video from Pexels…* while it imports — failed with the credit line removed; suggestions drawn from `SUGGESTED_TOPICS` and searched on open, an empty Search answered with a hint, *Something else*; a library that doesn't answer shown in the results' place with Try again and the other libraries — each failed with its behaviour removed (2026-12-17) |
| `src/features/what-happens-next/__tests__/api-message.test.ts` | `apiMessage`: the API's sentence from ProblemDetails (`title`), a custom 503 and the old `{ message }`; the fallback for a 500 or a network error — failed against the old `{ message }`-only reader |
| `src/pages/Dashboard/Pages/Application/components/__tests__/email-check-card.test.tsx` | System checks → Email: Send is never disabled; pressed with no address or a malformed one it says so, and sends once the address is good — failed with the button disabled again; the picked email's HTML is in the preview frame, which can't run scripts; the answer names the message it is about, and the next can be sent while that one is followed |
| `src/pages/Quiz/components/__tests__/catalogue-filter-bar.test.tsx` | The catalogue's one search: matching categories offered, accents ignored; picking one sets the filter and clears the text; Enter alone never picks; a chosen category isn't offered. The results bar shows the starting English as a removable chip — each failed with its behaviour removed (2026-12-22) |
| `src/pages/Quiz/Sessions/components/quiz-taking-process/__tests__/quiz-countdown.test.tsx` | The 3-2-1 before the first question asks for it once, after 3-2-1 and GO, though the page re-renders; *Start now* skips to GO and asks only once — each failed with its behaviour removed (2026-12-22) |
| `src/pages/Quiz/Multiplayer/components/__tests__/join-form.test.tsx` | The lobby page's code form after a failed join: Try again with no code asks for one, cleared on typing; Enter while joining doesn't join twice — each failed with its behaviour removed (2026-12-22) |
| `src/pages/Quiz/Multiplayer/components/__tests__/join-lobby-dialog-view.test.tsx` | Join a lobby: Join is never disabled; pressed with no code it asks for one, cleared as the user types — failed with the message removed |
| `src/features/what-happens-next/__tests__/what-happens-next-question.test.tsx` | The player as a user meets it: no options or clock during the lead-up, the reveal nowhere on the page before the answer, pick-then-lock-in, the reveal playing then the result marked, a video that can't play (by `error`, or by `play()` failing, after a refused autoplay or not) never leaves the player stuck, one tap when sound is refused. Each was checked by breaking it.; a free clip's credit behind an ⓘ, none for the author's own (failed with the ⓘ removed) |
| `src/features/what-happens-next/__tests__/cut-scrubber.test.tsx` | The three handles by keyboard: named, valued, 0.1 s and 1 s steps, the 25-second rule holding on End; a non-video and a 201 MB file refused before upload. |
| `src/pages/Quiz/Sessions/components/quiz-taking-process/__tests__/what-happens-next-flow.test.tsx` | The quiz waits for a reveal: without instant feedback it moves on when the video ends and not before; with it, Next and the countdown appear only then. |
| `src/pages/Quiz/Sessions/components/quiz-results/__tests__/quiz-overview.test.tsx` | The results entrance: the score counts up from 0 on arrival (screen readers get the final value), sits at rest once seen and under reduced motion; the timed-out pill, so the score adds up. Each was checked by breaking it. |
| `src/pages/Quiz/Sessions/components/quiz-results/__tests__/question-review.test.tsx` | The review steps through the questions and stops at both ends; question types and outcomes are named in words. |
| `src/pages/Quiz/Multiplayer/components/lobby/__tests__/lobby-actions.test.tsx` | *Ready up* turns green when you are ready, *Start* blue once everyone is; why Start is blocked; what a guest gets; nothing before a pick. |
| `src/pages/Quiz/Multiplayer/hooks/__tests__/use-lobby-connection.test.tsx` | A failed join's error stays while *Try again* runs and goes once it works. |
| `src/pages/Quiz/Multiplayer/hooks/__tests__/use-lobby-chat.test.ts` | Who is typing: lapses unless they keep typing, ends with their message only, and is sent once per interval and again right after a message. |
| `src/pages/Quiz/Multiplayer/components/lobby/__tests__/lobby-chat-view.test.tsx` | The chat names a player once per run of messages and never yourself; the typing line for one, two and more players, without you. |
| `src/features/friends/__tests__/friends.test.tsx` | *Add* beside a player: asks, becomes *Asked*, accepts someone who asked first, absent for friends and blocked; the Friends page: a failed search beside the field, typing narrows your friends and everyone is searched only when asked, close names to pick from and what you already have with them, each list's own action, a confirmation before removing or blocking. The friends panel: what its button counts, who is online first and the latest conversation on top, how many are unread, former friends, messages being down, closing when the page changes. *Play*: invites to the lobby you are in, or opens one and invites only once its page is open, and nobody if that failed; a dialog comes first each time. A friend's profile: opens from the row, leads to the chat, goes back to where it came from, and hides the numbers once you aren't friends. *Invite friends*: only friends who are online and not here yet; closing forgets who was asked. |
| `src/features/messages/__tests__/chat-heads.test.tsx` | The pictures in the corner: who wrote is there until removed and back with their next message; pressing one opens the chat, it makes way for the panel, and it stays once read. |
| `src/features/messages/__tests__/conversation.test.tsx` | A conversation: Enter sends and Shift+Enter doesn't; an unsent message stays in the box; older ones go above and only the newest is marked seen; the birth year comes first; who is typing, until it lapses; one time under what someone says in one breath; a closed conversation has no box but can be reported, and not your own words. |
| `src/pages/Classroom/__tests__/display-page.test.tsx` | `/screen`: a way home except while a game is on; a code that is too short is explained, not a dead button. |
| `src/pages/Classroom/__tests__/controller-reveal.test.tsx` | Revealing a Column asks first; *Don't ask again in this game* counts only together with Reveal, and then the next one goes straight through. |
| `src/pages/Quiz/Multiplayer/components/lobby/__tests__/lobby-chat-window.test.tsx` | The chat window under `lg`: headed by the other players, 👍 until something is written and then the text, Escape closes the emoji picker before the window, the time above the first message and after a quiet stretch. |
| `src/pages/Quiz/Multiplayer/components/lobby/__tests__/selected-quiz-display.test.tsx` | Before a pick, the line above the button opens the picker as the button does, once, and the keyboard too — failed with the shared click handler removed. |
| `src/features/notifications/__tests__/lobby-invite.test.tsx` | An invite opened from the bell asks before joining, goes nowhere on *Not now*, and says so when the lobby is gone — failed when the bell navigated directly. |
| `src/pages/Quiz/Multiplayer/components/lobby/__tests__/quiz-suggestion.test.tsx` | A suggested quiz in the chat: one press picks it for the host, nothing to press for anyone else, *Picked* once it is the lobby's quiz. |
| `src/lib/__tests__/authHelpers.test.ts` | `encode`/`decode`, `hash`, `sanitizeUser`, `requireAdmin`. |
| `src/lib/__tests__/token-store.test.ts` | In-memory access-token get/set/clear. |
| `src/lib/__tests__/date-format.test.ts` | Date formatting + graceful fallbacks. |
| `src/lib/__tests__/canonical-link.test.tsx` | The canonical link is the route's own address — no query string, no trailing slash — and updates the Worker's link rather than adding a second. |
| `src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/components/paste-questions/__tests__/paste-format.test.ts` | Paste questions' format: its own example parses with `parseAiOutput` into one Private draft of each type; difficulty names are the live ones, never Unspecified. |
| `src/pages/Dashboard/Pages/Question/Components/Screenshot-Import/__tests__/review-model.test.ts` | Screenshot import's review rows: a duplicate starts unticked, a picture-is-the-question row is kept only once a picture is added (and sends its asset id), unmatched category/language block saving, type switching keeps the answer, and what each save sends. |
| `src/pages/Quiz/components/quiz-filters/__tests__/default-language.test.ts` | The catalogue starts on English (by name), the visitor's own language choice wins and is remembered, a late-arriving lookup still applies the default, and a page reset isn't remembered. |
| `src/common/Notifications/__tests__/notifications.test.ts` | Notifications store (pre-existing). |
| `src/common/Notifications/__tests__/top-notification.test.tsx` | A quiz toast closes itself, but not while the pointer is on it or its ✕ has the focus, and stays a second once let go — each failed with its behaviour removed (2026-12-22) |
| `src/hooks/__tests__/use-disclosure.test.ts` | `useDisclosure` hook (pre-existing). |
| `src/components/ui/dialog/__tests__/dialog.test.tsx` | Dialog component (pre-existing). |
| `src/components/ui/dialog/confirmation-dialog/__tests__/confirmation-dialog.test.tsx` | Confirmation flow (pre-existing). |
| `src/components/ui/form/__tests__/password-toggle.test.tsx` | The eye button on every password field: it shows and hides the password in both the default and minimal fields, never submits the form, and isn't added to other fields. |
| `src/components/ui/form/__tests__/form-drawer.test.tsx` | `FormDrawer`'s outside-click check, for what the form opens on `<body>`: a walkthrough over the page (the video cut editor's) whose Next button replaces itself on click must not close the drawer — it did, 2026-12-08 — while a press on the page itself still does. `flushSync` stands in for the browser committing a click's update between listeners, which jsdom doesn't. Failed with the old click-time check. |
| `src/components/ui/__tests__/searchable-select.test.tsx` | `SearchableSelect` (the category picker): opens on its search field with the chosen option marked; typing narrows the list ignoring case and accents; Enter picks the first match, ↑ / ↓ move from the chosen option; "Nothing matches" with no match; a click picks. |
| `src/pages/Dashboard/Pages/Question/Components/__tests__/create-multiple-choice-question.test.tsx` | A new multiple-choice question in the question bank starts with four answer options, with and without StrictMode. Both, because they disagreed: the old seeding Effect gave 2 in production and 4 (2, twice) under StrictMode, so a StrictMode-only test passed with the bug in place. |
| `src/pages/Dashboard/Pages/Question/Components/__tests__/question-type-chooser.test.tsx` | The type chooser: four types on page one, From a screenshot on page two (hidden until paged to); arrows, dots and ← / →; no pager with one page; Video Question only for the video roles; its create drawer from the bottom; the video and the one option that happens required; marking an option unmarks the others. Each was checked by breaking it. |
| `src/pages/Dashboard/Pages/Question/Components/__tests__/question-usage.test.tsx` | *Used in*: the first three quizzes then *+N more* / *Show less*; your quizzes linked to their page, someone else's public one to its listing, private ones counted, history mentioned; the delete dialog refuses (Delete off, quizzes listed) while it's in a quiz, and says a history-only question stays in old results. Each was checked by breaking it. |
| `src/pages/Dashboard/Pages/Question/Components/__tests__/what-happens-next-bank.test.tsx` | The bank's Video Question card (video status, options, the one that happens) and its edit drawer — from the bottom, filled with the question's text, its cut and the option that happens. Each was checked by breaking it. |
| `src/pages/Dashboard/Pages/Quiz/components/__tests__/create-quiz-method-dialog.test.tsx` | The create dialog by role: a player's *Create* goes straight to the builder, with no dialog (no AI, no Associations: one way to build); a Teacher, Admin or SuperAdmin gets *Manually* and *With AI* (`ai-access.ts`). |
| `src/pages/UserRelated/Signup/__tests__/signup-error-message.test.ts` | A failed signup shows the server's own sentence: a field rule's message from a validation failure (a too-common password), not the generic "One or more validation errors occurred." title; a service rule's `detail`; a plain fallback otherwise. |
| `src/pages/UserRelated/Signup/__tests__/signup-auth-config-storm.test.tsx` | Signup when `auth-config` is unreachable: **exactly one** request (regression guard for the request storm — see [social-login.md](../auth/social-login.md)), and the flow falls back to **open signup** rather than the invite gate (since the public launch). |
| `src/hooks/__tests__/use-guest-quiz-session.test.tsx` | Guest session startup **rendered inside `StrictMode`**: the first question is asked for only when the 3-2-1 is over (`beginQuiz`), never for a resumed session; the hook leaves its loading state with a question, surfaces a failed creation as an error, and creates exactly one session per mount. Guards the hang where a mutation resolved into a detached observer and the page waited forever — see [guest-play.md](../auth/guest-play.md) § "Why this hook awaits its mutations". |
| `src/hooks/__tests__/use-quiz-session.test.tsx` | Starting a session: kept whole, the full-screen flag included; the first question asked for only after the countdown; a quiz of videos goes straight in — each failed with its behaviour removed (2026-12-22) |
| `src/pages/UserRelated/AccountOverlay/__tests__/use-account-overlay.test.tsx` | Closing the account overlay while a navigation blocker refuses it: the overlay still reads open and the URL keeps `?settings=`. Guards the in-place edit of the live search params that shut the overlay under its own unsaved-changes dialog — see [account-overlay.md](account-overlay.md). |
| `src/pages/UserRelated/AccountOverlay/__tests__/account-overlay-leaves-page-guards-alone.test.tsx` | A closed account overlay mounted after the `<Outlet />`, beside a page guarding its exit: leaving the page is still asked about. Guards the always-on `useBlocker` that registered last and silenced the quiz builder's leave prompt — React Router asks only the last blocker (`use-navigation-guard.ts`, "One blocker at a time"). |
| `src/components/ui/__tests__/button.test.tsx` | `Button` renders normally, and as its child element under `asChild` (Radix `Slot` accepts one element child — the layout `<span>` used to make two and throw). The only `asChild` callers are error screens, so this breaks exactly when it's needed. |
| `src/lib/__tests__/font-defaults.test.ts` | The default app and quiz fonts agree between `global.css` (which paints before any JS runs) and the constant `SettingsApplier` applies. They disagreed for months, so every first paint flashed the wrong typeface. |
| `src/pages/Dashboard/.../Create-Quiz-Form/__tests__/question-history.test.ts` | The builder's removal Undo stack: three removals walk back newest first, each to its old position; an index past the end clamps; a question already back stays put. See [quiz-editing.md](../quiz/quiz-editing.md), "Removing a question". |
| `src/pages/Dashboard/.../Create-Quiz-Form/__tests__/edit-copy.test.ts` | A saved question as a copy (Private, fresh negative option ids, accepted answers as `{ value }` rows, a null explanation dropped) and as an in-place draft (same id, visibility and option ids); `sameContent` tells opened from changed; saved vs draft is decided by shape, not id sign. |
| `src/pages/Dashboard/.../Create-Quiz-Form/__tests__/question-removal-flow.test.tsx` | `QuizQuestionProvider` through its own dialogs: Remove asks and Cancel keeps the question; two removals undo one at a time back into place; "Don't ask again" turns the setting off; with it off a removal is immediate and still undoable; Edit a copy swaps a saved question for a draft at the same position. |
| `src/pages/Dashboard/.../Create-Quiz-Form/__tests__/builder-question-editor.test.tsx` | How the builder shows a saved question by the server's edit rule: refused → the reason and *Edit for this quiz*; unanswered yet → "Checking…"; allowed → straight into the editor with no notice. |
| `src/pages/Dashboard/.../Create-Quiz-Form/components/overview/__tests__/review-model.test.ts` | The quiz overview's card model: a new question and one from the bank read the same — multiple choice keeps its options in order, true/false becomes two options with exactly one correct, a typed answer's other spellings are read from either shape with blanks and repeats of the answer dropped, and a blank image or explanation counts as none. See [quiz-overview.md](../quiz/quiz-overview.md). |
| `src/pages/Dashboard/.../Create-Quiz-Form/components/overview/__tests__/use-drag-reorder.test.ts` | Where a dragged question goes (`reorderTarget`): in one column, past a neighbour's middle; in the masonry, the card the pointer is over — never a card it is merely level with, nothing over a gap or outside the list, and one answer where the old reading-order rule flipped between two every frame. |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/extract-quiz-suggestions.test.ts` | The quiz-level title, category and language are read out of the model's reply **in the parser** — the one place a generated and a pasted reply both pass through. Guards the regression where a pasted reply carrying all three was never enriched and the wizard demanded them by hand. |
| `src/pages/Quiz/Sessions/.../__tests__/resume-projection.test.ts` | `projectResume` agrees with `ResolveAndResumeAsync`: the inclusive `elapsed <= timeLimit` boundary, truncated seconds, the walk restarting from the front of the list, and the abandonment deadline that runs **before** the walk. Written as the server's rules rather than the function's branches, with numbers sitting on each boundary. See [`../quiz/session-resume-screen.md`](../quiz/session-resume-screen.md). |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/parse-ai-output.test.ts` | The trust boundary for model output: JSON found inside a chatty, fenced reply; category, language and visibility come from the quiz, never the model; `allowPartialMatch` is always false; unusable questions are dropped **with a reason** while the rest survive; time limits snap to a value the builder can display and are raised to the time it takes to read the question (20 seconds at least; 10 for a short true/false); difficulty is matched by name with a reported fallback; and a reply with nothing usable fails with an actionable message. |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/question-checks.test.ts` | The parser's per-question checks: duplicate options, a contradictory key, an answer given away in the question (and kept for a fact quiz, `answerMayBeInText`), a repeated stem, a quote that isn't in the source. |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/fact-quiz-replies.test.ts` | Real fact-quiz replies from the server's builder (every pack, both languages, every type) parse with nothing dropped — the guard that builder and parser agree. Re-record with `FactQuizFixtureDump`. |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/auto-images.test.tsx` | "Add pictures": the parser keeps the model's `imageQuery` only as a plain phrase (links, file names and long descriptions dropped), on at most 10 questions, drops it when the question's own text already names the subject (decoration — the question stays), and attaches nothing itself; the review's note (`describePictures`) — nothing with pictures off, *the AI wrote no question that asks about one* with them on and none named, what was added and what wasn't found; `ReviewChips` is one line of chips, nothing with nothing to say, and a press opens a chip's detail — including what the parser dropped, by count (`describeImport`), with the reasons behind the press; `DifficultySlider` is a slider with one stop per level that names the level, reports a move by id, and is nothing with fewer than two levels; `useAutoImages` asks `POST /media/stock/auto` once per phrase under the app's real query defaults, hands the builder each found picture with its credit, lists the questions that got none, is never pending when no picture was asked for, and *Skip* goes on at once. See [`media-pipeline.md`](../media/media-pipeline.md) §8. |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/ai-generation-job.test.ts` | The wizard's side of a background generation (`runAiJob`, API mocked, fake timers): starts a job, follows its stages and resolves as the old request did; waits between polls; joins a running job without starting another; takes a finished one without polling; a failure and a question from grounding reject as the errors the wizard already shows; rides out a few failed polls and stops after too many, saying the quiz is still being written; stops when the page stops watching. And the card's steps (`generationSteps`): which is ticked, turning or ahead for each stage and mode. |
| `src/features/notifications/__tests__/in-app-link.test.ts` | A notification's link is only followed when it is a path inside the app (`inAppLink`) — the client's own check of the rule the API applies before storing one. |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/recent-generations.test.tsx` | The wizard's *Recent generations* list (flow doc §3c, "Coming back to one later"): nothing when there are none; each named by its topic or as material, *Not opened yet* on the ones never collected; the pressed one opened; no second open while one is opening or a generation runs; the newest five, the rest on *Show all*; why one didn't open. Checked by inverting the *Not opened yet* mark, and by dropping the five-row cut (2026-12-10). |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/catalogue-gap.test.ts` | Which lookups generation needs that an instance has none of — "Unspecified" doesn't count — and how the list reads. The wizard blocks Generate on any (2026-12-12). |
| `src/pages/Dashboard/.../Quiz/api/__tests__/ai-generate-error.test.ts` | What the wizard says when starting a generation fails: the server's own AI error as it is; a refused request's reason, from model validation or a domain rule; a crash as the server's; 502–504 as restarting; 404 as the site and server being different versions; 429 with its wait; the connection blamed only when nothing answered. Checked by dropping the refused-request branch (2026-12-12). |
| `src/pages/Dashboard/.../AI-Quiz/__tests__/source-note.test.tsx` | The line above a generated quiz saying what it was written from: one article named and linked; a broad topic's articles each named and linked, and the topic itself never called an article (flow doc §2f); an article with no address as plain text; "too few articles" said; a quiz from a list's entries alone names and links the list, and entries beside an article are named after it (table-facts.md); nothing when grounding is off. |
| `src/pages/Quiz/Sessions/.../__tests__/question-display.test.tsx` | What one question can send to the server: Submit stays disabled until something is chosen; an answer is submitted **at most once** (lock-in click, then Submit, is still one call); multi-select sends every chosen id; a timeout submits `isTimedOut` and **not** the unsubmitted selection; an answer made in time is never also timed out; a typed answer is trimmed and submits on Enter. Asserts on `onSubmit`, the only thing the server sees. |
| `src/pages/Quiz/Sessions/.../__tests__/quiz-timer.test.tsx` | `QuizTimer` under re-render pressure: it keeps counting while a parent re-renders faster than its own interval with a fresh `onTimeUp` each time, fires `onTimeUp` exactly once, and neither gains nor loses time across a pause/resume. Fake timers drive `Date.now()`, which is what makes a deadline-anchored countdown testable. See [`quiz-timer.md`](../quiz/quiz-timer.md). |
| `src/pages/Quiz/components/quiz-card/__tests__/card-model.test.ts` | `quizSizeLabel`: a Classic card counts its questions (singular for one); an Associations card says "Associations board", never "0 questions". `quizBadge`: New for 14 days, Played instead once finished. |
| `src/pages/Dashboard/Pages/Quiz/api/__tests__/association-quiz.test.ts` | The board builder: the zod schema mirrors the API (every Tile and solution required, a blank Tile reported at its own path, board time 1–30 minutes, the API's 60–1800s, at most four other spellings); the author's minutes reach the API as whole seconds; spellings split and trimmed; payload keeps board order; an edit read comes back in board order; `quizEditPath` sends each format to its own editor on the right dashboard. |
| `src/pages/Dashboard/Pages/Quiz/components/Association-Board-Form/__tests__/board-explainer.test.tsx` | The board builder's *How a board works* dialog: two steps forwards and back, closing on the last; remembered only with *Don't show this again* ticked (closing alone isn't "I've got it"); reopened, it starts from step 1 (failed with that reset removed). |
| `src/pages/Quiz/Associations/board/__tests__/board-model.test.ts` | What the Associations screens derive from the server's view: the countdown corrected for a client clock that runs fast, never below zero; `formatClock` rounds up so 0:00 means time is really up, and `clockReadout` switches from "m:ss min" to "ss sec" under a minute; Tile and target labels; which targets still take a Guess; the timeline's wording; the score breakdown adds up to the score with Final-collected Columns counted once; `coachStep` — the first-play guide points at a Tile, then at that Tile's Column (or the next open target), and stops at the first Guess, a dismissal or the end; counting only moves since a point (development), a resumed game shows it again at the step it stands at. |
| `src/pages/Quiz/Multiplayer/utils/__tests__/room-code.test.ts` | What a paste into a room-code field becomes: the code out of an invite link (`?code=`) or a lobby link, nothing for a link without one, and a plain code stripped of spaces, quotes and extra characters. |
| `src/pages/Quiz/Multiplayer/utils/__tests__/lobby-start.test.ts` | Why the host's Start is disabled: a Classic quiz needs ≥2 players all ready; a Board is a duel for **exactly 2** ("one too many in the room"), checked before readiness; nothing starts without a pick; a pick without a format is Classic. |
| `src/pages/Quiz/Associations/duel/__tests__/duel-model.test.ts` | The Duel screen from the reader's seat: finding it by username (any case), the turn prompt (open / guess or pass / endgame turns left / the other player's turn), the outcome for winner, loser, a forfeit and a tie, and each move in words with who made it. |
| `src/context/__tests__/lobby-rejoin.test.ts` | The reconnect fix's client half: after an automatic reconnect the provider re-invokes `JoinSession` for the lobby it's in — the latest one, not after leaving, not when in none — and a refused rejoin is reported with the hub's own sentence and forgotten. |
| `src/pages/Quiz/components/__tests__/quiz-palette-default.test.ts` | A quiz with no readable palette is painted in the app's primary colour: `DEFAULT_QUIZ_PALETTE[0]` equals `--primary` from `global.css` (converted from HSL), and a missing, malformed or empty palette falls back to it. See [`category-palettes.md`](../entities/category-palettes.md). |
| `src/pages/Quiz/Sessions/api/__tests__/shared-quiz-summary.test.ts` | A shared quiz becomes a complete summary: `sharedQuizToSummary` carries the category's palette and gradient over, and leaves them unset when there are none so the default applies. |
| `src/pages/Quiz/__tests__/quiz-play-path.test.ts` | Play and results routes by format: a Board goes to `/associations/...`, Classic to `/quiz/...`, and the share token travels with either. |
| `src/features/reports/__tests__/reports.test.tsx` | The report dialog asks for the correct answer before sending a wrong-answer report and posts the right body; the API's refusal (already reported, own content) shows inline; a guest gets a sign-in prompt, not the form. The hidden-media cover fetches the file only when a signed-in player chooses Show anyway, and offers a guest nothing. The community notice shows once, then the switch is immediate; the pick badge is for picked community quizzes, never house ones; the dialog shows it's sending and can't be sent twice; the queue opens on the first lane with work and an empty lane points to the busy ones; the builders warn only an author whose save will unpick (`editUnpicks`), and the question editors only when the question is in a picked quiz (`PickedQuestionNotice`). See [`moderation.md`](../media/moderation.md). |
| `src/features/copyright/__tests__/copyright.test.tsx` | The public notice form: both statements and a reply address before anything is sent; the body it posts without an account, and the reference shown in its place; the API's refusal inline. The moderators' Copyright tab: the earlier-removals count, Remove media disabled until something is chosen, then asked for and sent with the hold and the note; Reject only with a reason (checked by breaking it). |
| `src/features/reports/__tests__/needs-fixing.test.tsx` | The needs-fixing notice: reasons, reporters' words and the moderator's note, *Mark as fixed* asked first, then posting the target, its toast's Undo posting the undo; folding to its first line in the same box (outline kept, remembered) and back; no button for someone else's question; a bank card shows it only for its own question; the filter's `needsFixing` rule; the quiz page row's badge and its *Edit in Questions* link. Each was checked by breaking it. |
| `src/features/media/__tests__/media-picker.test.tsx` | The picker's precheck mirrors the API (type, size, audio allowed or not); an upload (through the dialog, or a file dropped straight on the button without it) hands the form an asset id and skips the global toast; a refusal shows the server's own message inline; a cover picker refuses audio without a request; preview and Remove; the credit line links to the source page with `noopener noreferrer`, or is plain text without one. |
| `src/features/media/__tests__/add-media-dialog.test.tsx` | The picker's one window: it opens on **Upload** and asks no image source before a search; each result names its source and one that didn't answer is named; a device upload hands back the asset and closes. The search: it sends the source and query; searching from inside the quiz builder's form doesn't submit the quiz (React bubbles a portalled form's submit up the component tree); choosing a result imports it by provider and id only; the photo source is offered only when the site has a key, and no source is named; a busy source and a refused import are explained in place with the dialog still open. `QuestionMedia` keeps an outside image's credit behind an ⓘ until pressed, and shows none for the author's own image. See [`media-pipeline.md`](../media/media-pipeline.md) §7, §9. |
| `src/pages/UserRelated/Profile/components/__tests__/avatar-uploader.test.tsx` | Picking a photo opens the crop dialog and uploads nothing; Cancel closes it, still uploads nothing and frees the object URL; a type the server won't take (GIF) is refused with a toast and no dialog. Guards the old flow, where the picked file went straight up and the round avatar squeezed it. |
| `src/pages/UserRelated/Profile/lib/__tests__/crop-avatar.test.ts` | `rotatedBoundingBox` keeps the size at 0°/180°, swaps the sides at 90°/270° and past 360° (the rotate button never wraps), grows at 45°; `avatarFileName` follows the blob the browser produced, so Safari's PNG fallback isn't uploaded as `.webp` for the server to reject. |
| `src/components/ui/__tests__/sliding-pill-presence.test.tsx` | A screen holding a `SegmentedControl` or `Tabs` can leave through `AnimatePresence` after the pill has moved. Guards the empty page *Choose another board* left on Host a board. Fails for both controls without the fix. See [motion.md](motion.md), "A sliding pill and AnimatePresence". |
| `src/pages/Quiz/Sessions/components/quiz-results/__tests__/match-outcome.test.ts` | A match's result in words: won and against whom, your place and who won, a shared first as a tie, nothing for single player. |
| `src/pages/Quiz/components/__tests__/play-again-button.test.tsx` | *Play again* never starts a quiz on the press: a match offers *Play together* (a lobby with the quiz picked, opened even when the hub refuses the quiz) and *Play alone*; single player asks to start. |
| `src/pages/UserDashboard/__tests__/use-play-review.test.tsx` | The history's review panel in the URL: opens over the list, steps in place, Back closes it, closing leaves no spare history entry, a panel opened by its address closes to the list, and Ctrl-click stays a plain link. |
| `src/pages/Dashboard/Pages/Quiz/components/AI-Quiz/__tests__/topic-clarify-card.test.tsx` | The AI's question about an unfinished topic: a suggestion is picked, the author's own words are the start and can be added to, *Continue* with nothing added says so, *Use it as it is* always works, and the card has its own words when the AI sent none. |
| `src/pages/UserDashboard/__tests__/history-days.test.ts` | The play history's day headings: calendar days rather than 24-hour spans, the weekday this year and the year otherwise, neighbours grouped in the list's own order. |
| `src/pages/UserRelated/Profile/components/__tests__/quiz-history-columns.test.ts` | `formatSessionDuration` reads the API's TimeSpan string **with** fractional seconds (the real wire shape), without, with hours and with days folded into hours; null for an unfinished session or an unreadable value. Guards the parser that read the fraction as the whole value and left every history row's Duration as "—". |
| `src/lib/__tests__/build-cache.test.ts` | Long-term caching stays safe: the build has its own folder (`build.assetsDir`, not `assets`), nothing in `public/` lands in it, and `public/_headers` gives `immutable` to exactly that folder. Guards against freezing an unhashed image for a year. Runs in the `node` environment (it imports `vite.config.ts`). See [`frontend-worker.md`](../deployment/frontend-worker.md), "Caching". |
| `worker/__tests__/preview.test.js` | The frontend Worker's link-preview text: the quiz's own title and description, a description built from the facts when there is none ("6 questions · History"), an uploaded image's path made absolute, long descriptions cut to 200, which paths count as a share link, and attribute escaping. See [`frontend-worker.md`](../deployment/frontend-worker.md). |
| `worker/__tests__/listing.test.js` | The quiz listing's Worker logic: the slug (diacritics, 60-character cut at a word, empty for a non-Latin title), which paths are listings, page vs 301 (query kept) vs 404 (never redirected first) vs fail-open, the `#root` HTML (facts, Play link per format, nothing it must not show, every value escaped), the sitemap XML (UTC lastmod) and `isIndexable` — only a picked quiz's page is indexable, a community one is served `noindex`. See [`quiz-listing.md`](../quiz/quiz-listing.md). |
| `src/pages/Dashboard/Pages/Quiz/api/__tests__/use-copy-quiz-link.test.tsx` | Copy link: a Public quiz copies its listing URL with no API call, an Unlisted one mints its share token and copies the share link. |
| `src/components/ui/__tests__/data-table-row-click.test.ts` | Which clicks on a table row open it: a plain cell does, a button in the row doesn't, and a click from a portalled menu or dialog (Radix renders them outside the row, React bubbles them in anyway) doesn't — so the ⋯ menu's Delete never also opens the quiz. |
| `src/loaders/__tests__/quiz-selection.loader.test.ts` | `/choose-quiz`'s loader warms the exact cache key the page reads on its first render (page 1, no search, default sort, no facets, Picked) and the three filter lookups, and both shelves (New picks always, boards only for a role that is shown them). Guards the bug where it warmed `/quiz/public` while the page read `/quiz/search` — fails if the loader goes back to it — and the shelves dropping in cold over the grid's entrance (2026-12-10). See [`loading-states.md`](loading-states.md) §6. |
| `src/layouts/__tests__/active-nav-id.test.ts` | Which dashboard nav item a URL lights: the first segment after the dashboard root, or the item that claims it through `activeOn` — `/dashboard/quiz/37` lights Quizzes. Guards the last-segment lookup that lit nothing on any page below a section. |

The signup-storm test is worth copying as a pattern: it mocks `@/lib/Api-client` to reject, then
**counts calls over a time window** rather than asserting on rendered output. Render assertions
can't see a retry loop — the DOM looks identical whether a failed request fired once or a
thousand times. Any query whose failure has a designed fallback deserves this shape.

The timer test is the same idea from the other end: the bug it guards against was invisible to
every static assertion, because a frozen countdown renders perfectly valid markup. What exposes it
is **re-rendering on a schedule and asserting the DOM changed anyway**. Any component driven by a
`setInterval` or an animation frame is worth this shape — the failure mode is always "correct in
isolation, broken by whatever the parent happens to do".

The guest-session test is a third variant: **the wrapper is the test.** It renders the hook inside
`<React.StrictMode>` because the bug it guards only exists during StrictMode's mount → unmount →
remount, and it passes against the broken code without that wrapper. Any hook that starts a request
from a mount effect deserves this shape — the app runs under StrictMode, so a test that doesn't is
testing a component the app never renders.

### Frontend — Storybook stories (`*.stories.tsx`)

Twenty-seven story files exist, covering the notification surfaces, dialogs and data table (both tones), the
loading and split-flap views, the AI quiz wizard (including its generating overlay), the quiz
overview (hidden answers and Reveal, the editor dialog's Next — `quiz-overview.stories.tsx`), the
create-quiz method dialog, the multiplayer lobby and game, the quiz interface, the Video
question player (every phase, and *Interactive* end to end with ffmpeg test-pattern clips), its video
editor and its scrubber, the
"Session In Progress" screen, and the error boundaries. These power Storybook and Chromatic
visual review.

They are **not** a substitute for the unit suite and are not asserted on in CI today (see the
`storybook` project note under §6). What they are good for is the states that are painful to
reach by hand: `active-session-view.stories.tsx`, for instance, anchors its timestamps to
`Date.now()`, so leaving a story open really does run the countdown out and flip the screen
through each of its outcomes.

---

## 3. How to run

### Backend

Requires the **.NET 8 SDK**.

```bash
# all backend tests
dotnet test OxygenBackend/QuizAPI.Tests/QuizAPI.Tests.csproj

# one class
dotnet test OxygenBackend/QuizAPI.Tests/QuizAPI.Tests.csproj --filter "FullyQualifiedName~AnswerGradingServiceTests"

# one test
dotnet test OxygenBackend/QuizAPI.Tests/QuizAPI.Tests.csproj --filter "Name=SingleSelect_CorrectOption_IsCorrectAndScored"
```

### Frontend

Requires **Node 22**.

```bash
npm ci                              # first run, or after dependency changes

npx vitest run --project unit       # run the unit suite once (CI mode)
npx vitest --project unit           # watch mode while developing
npx vitest run --project unit src/lib/__tests__/authHelpers.test.ts   # a single file

npm run storybook                   # browse component stories
```

> `npm test` runs `vitest` across **all** workspace projects, including `storybook`,
> which needs a Playwright browser. For day-to-day work use `--project unit`.

### End-to-end

Requires PostgreSQL on localhost:5433 (`docker compose -f docker-compose.dev.yml up -d`), the
.NET 8 SDK and `npx playwright install chromium` once. Full guide: [`e2e-testing.md`](e2e-testing.md).

```bash
npm run test:e2e                    # starts the API and the SPA on their own ports, runs, stops
npm run test:e2e:ui                 # Playwright UI mode
```

### Everything (as CI sees it)

```bash
dotnet test OxygenBackend/QuizAPI.Tests/QuizAPI.Tests.csproj
npm ci && npx vitest run --project unit
npm run typecheck:e2e && npm run test:e2e
```

---

## 4. Conventions & patterns

Copy the nearest existing test — these are the four shapes you'll reuse.

### A. Backend pure logic (xUnit)

For dependency-free logic (scoring, validators). Pattern: `QuizScoringTests.cs`.

```csharp
[Theory]
[InlineData(PointSystem.Standard, 1)]
[InlineData(PointSystem.Double, 2)]
public void MultiplierFor_ReturnsConfiguredMultiplier(PointSystem system, int expected)
{
    Assert.Equal(expected, QuizScoring.MultiplierFor(system));
}
```

### B. Backend service with a database (xUnit + EF Core InMemory)

For services that query the DbContext. Pattern: `AnswerGradingServiceTests.cs`. Each test
gets a uniquely-named in-memory database, so tests never bleed into each other.

```csharp
private static ApplicationDbContext NewContext() =>
    new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options,
        new TestCurrentUserService());   // IsAdmin = true bypasses query filters
```

Seed the entities the code under test reads, `SaveChangesAsync`, then call the service.
InMemory doesn't enforce foreign keys, so you only seed what the method actually touches.

### C. Backend service with mocked dependencies (xUnit + Moq)

For services whose collaborators are interfaces (repositories, token service, email).
Pattern: `AuthenticationServiceTests.cs`.

```csharp
private readonly Mock<IUserRepository> _users = new();
// ...
_users.Setup(r => r.EmailExistsAsync("new@example.com", It.IsAny<CancellationToken>()))
      .ReturnsAsync(true);

await Assert.ThrowsAsync<ConflictException>(() => CreateSut().SignupAsync(ValidSignup()));
```

Moq returns a completed `Task` for un-configured async methods, so you only set up the
calls whose return value matters. Start with the guard / failure paths — they're the
highest-value and need the least wiring.

### D. Frontend (Vitest)

Pure logic — pattern: `src/lib/__tests__/authHelpers.test.ts`:

```ts
import { describe, test, expect } from 'vitest';
import { requireAdmin } from '../authHelpers';

test('throws for a regular user', () => {
  expect(() => requireAdmin({ roles: ['User'] })).toThrow('Unauthorized');
});
```

Hooks / Zustand stores — pattern: `use-disclosure.test.ts` (use `renderHook` + `act`).
Components — pattern: `confirmation-dialog.test.tsx` (use `render`, `screen`,
`fireEvent`/`userEvent`, and import `@testing-library/jest-dom` for matchers).

---

### E. When a mock is the wrong tool

Patterns B and C are both legitimate and the choice between them is not stylistic.

**Mock when the thing under test is one class's decision.** "Does signup reject a breached
password?" needs a checker that says *breached* on demand, not a real HTTP call. The test is fast,
and a failure points at one file.

**Use the real collaborators when the thing under test is the wiring between classes.**
`AccountClosureLoginTests` is the reference: "signing in cancels a pending closure" is a claim about
`LoginAsync`, `AccountClosureService` and `UserRepository` agreeing with each other. A
`Mock<IAccountClosureService>` there would assert only that `LoginAsync` called a method — it would
keep passing if the closure service stopped clearing `IsDeleted`, and keep passing if the lookup
silently reverted to the filtered one. Both are the bug.

**The failure mode to watch for is a stub that has gone stale.** When `LoginAsync` changed from
`GetByEmailAsync` to `GetByEmailIncludingDeletedAsync`, two tests in `AuthenticationServiceTests`
were still stubbing the old method. The mock returned `null`, login threw, and both tests **stayed
green** — including one that would now pass with the password check deleted entirely. Nothing warns
you: Moq answers un-configured calls with a default rather than complaining.

So, when you change a method a mocked collaborator exposes, grep the test project for the old name
in the same change. And if a test's assertion would survive deleting the behaviour it names, it is
testing the mock.

## 5. Adding a new test — step by step

**Backend service (e.g. `SubmitAnswerService`):**

1. Add a file under `OxygenBackend/QuizAPI.Tests/` in a folder matching the area
   (e.g. `Quizzes/SubmitAnswerServiceTests.cs`).
2. Pick the pattern: does it hit the DbContext (→ pattern **B**, InMemory) or talk to
   interfaces (→ pattern **C**, Moq)? Many services use both — real context for data,
   mocks for side-effects like Hangfire/email.
3. Seed/stub only what the method under test reads. Name tests
   `Method_Condition_ExpectedResult`.
4. Run `dotnet test`. No CI change needed — the project globs all `*Tests.cs`.

**Frontend:**

1. Add `<name>.test.ts(x)` in a `__tests__` folder next to the code (the established
   convention here), or co-locate as `<name>.test.ts`.
2. Pure logic → plain Vitest; hook → `renderHook`; component → Testing Library.
3. Run `npx vitest --project unit` in watch mode. CI picks it up automatically.

**End-to-end (Playwright):** first check it belongs there — a claim about the seams between the
SPA, the API and the browser, or a whole journey. Then follow the step-by-step recipe and checklist
in [`e2e-testing.md`](e2e-testing.md) §6 and §12.

**Good next targets:** `QuizSessionService`, `SubmitAnswerService`,
`SessionAbandonmentService` on the backend; the zod schemas in the `api/` folders and
the filtering helpers (`src/lib/filtering`) on the frontend.

---

## 6. CI & the deploy gate

`.github/workflows/tests.yml` runs all three suites on every push and pull request to `main`
(`backend-tests`, `frontend-tests` and `e2e-tests` jobs). A red suite fails the check. The E2E job
runs PostgreSQL as a service and uploads the Playwright report as an artifact —
[`e2e-testing.md`](e2e-testing.md) §5.

**Nothing blocks a deploy today.** The frontend deploys itself (Cloudflare builds `main`, and the
`Production build` step above mirrors it), but the API is deployed by hand: SSH to the server,
`git pull`, rebuild the container ([`production-topology.md`](../deployment/production-topology.md)).
There are no deploy workflows to gate — the `.github/workflows.disabled/` folder this section used
to point at does not exist. So the check is a habit: **deploy only a commit whose *Tests* run is
green.** An automatic deploy after a green run is the open item in
[`known-issues.md`](../deployment/known-issues.md), "Operations / deployment".

Optionally protect `main` (GitHub → Settings → Branches) and mark **Backend (.NET) tests**,
**Frontend (Vitest) tests** and **End-to-end (Playwright) tests** as required status checks.

---

## 7. Setup notes & known gaps

- **The test project compiles against `QuizAPI`'s real constructors, so it breaks silently
  when they change.** It had drifted out of compilation: `AuthenticationService` gained an
  `IPasswordResetTokenRepository` and an `IBreachedPasswordChecker`, and `IEmailSender.SendAsync`
  gained a `textBody` parameter, without the two auth test classes being updated — so nothing in
  `QuizAPI.Tests` ran at all, and the failure looked like a build error rather than a red test.
  Fixed 2026-09-05. **When you add a constructor parameter to a service that has tests, build the
  test project in the same change** — the solution note below is why it's easy to miss locally.

- **`InternalsVisibleTo`.** `QuizAPI.csproj` exposes its internals to `QuizAPI.Tests`.
  `PwnedPasswordsChecker` deliberately keeps its hash-splitting and response-parsing helpers
  internal — they're implementation, not API — but they're the parts worth unit-testing without
  the network.

- **Solution reference.** The test project still isn't in `QuizAPI.sln` (checked 2026-09-10).
  CI targets the `.csproj` directly so it isn't required, but to see tests in Visual Studio's
  Test Explorer, add it once:

  ```bash
  dotnet sln OxygenBackend/QuizAPI/QuizAPI.sln add OxygenBackend/QuizAPI.Tests/QuizAPI.Tests.csproj
  ```

- **Storybook test project.** In CI since 2026-12-22 (`story-tests` in `tests.yml`):
  `npx vitest run --project storybook` opens every story in a real Chromium and fails on one that
  crashes or whose `play` fails. About 30 seconds; locally it needs `npx playwright install chromium`
  once. Everyday work still uses `--project unit`, and `npm test` (all projects) runs both.

- **Out of scope this pass.** The Classic multiplayer match loop has no automated tests yet (the
  hub and the Associations Duel loop do — `QuizAPI.Tests/Multiplayer/`), and the E2E suite
  doesn't play multiplayer either. Sign-in, signup, route guards, Classic and guest play are
  covered end to end since 2026-09-30 — [`e2e-testing.md`](e2e-testing.md) §3 lists what is and
  isn't.
