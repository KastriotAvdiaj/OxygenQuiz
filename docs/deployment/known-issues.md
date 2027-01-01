# Known Issues & Deferred Improvements

A running backlog of things worth fixing **eventually** but that are **not active
threats or blockers** — so they don't get lost, and so day-to-day work can stay
focused on what matters. When you spot a similar "should fix someday, not now"
item, add it here instead of letting it float.

**Priority key**

- **P2** — address before / around a public production launch.
- **P3** — cleanup / nice-to-have; do it when you're in the area.

Auth-specific enhancements are tracked in [authentication.md](../auth/authentication.md)
("Recommended improvements"); the security-review status lives in
[handoff-1.md](../handoff-1.md). This file is the catch-all index.

---

## Open exploits

None open in code. The fix below is live only once the backend is rebuilt on the VPS.


- ~~**P1 — Answer keys and Unlisted quizzes are readable anonymously by id (found 2026-10-18).**~~
  **Fixed 2026-10-18** — `/questions` is owner/admin only at any status, `/{id}` opens a non-Public
  quiz only to its owner, an admin or its share token; both answer 404 otherwise
  (`QuizReadAccessTests`, `quiz-visibility.md` "Reading a quiz by id"). Live once the backend is
  rebuilt. Was:
  `GET /api/quiz/{id}` and `GET /api/quiz/{id}/questions` refuse only a **Draft** to non-owners.
  Verified in production: `/api/quiz/20/questions`, signed out, returns every question with
  `answerOptions[].isCorrect` — the answer key of any Public quiz. And because ids are sequential, the
  same two calls hand anyone the title, description and full content of every **Unlisted** quiz,
  which defeats "only people with the link". Playing is not affected (`QuizPlayAccess` still needs
  the token). The only client of `/questions` is the owner/admin quiz page.
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/QuizzesController.cs` (`GetQuizById`,
  `GetQuizQuestions`)

- ~~**P1 — Any signed-in user could delete or list anyone's files (found 2026-10-23).**~~
  **Fixed 2026-10-23** — `FilesController` (`/api/files`) removed; nothing called it. Live once
  the backend is rebuilt. Was: `DELETE /api/files/{id}` with no ownership check, `GET` listing any
  owner's files, and `POST` writing up to 100 MB of extension-checked bytes under any owner name.
  Guarded by `Security/FileStoreEndpointsTests.cs`; see
  [`../media/file-storage.md`](../media/file-storage.md), "No public endpoints".
  → `OxygenBackend/QuizAPI/Controllers/Files/FilesController.cs` (deleted)

## Security hardening (defense-in-depth — no known active exploit)

- ~~**P2 — The origin answers on its bare IP (found 2026-10-17).**~~ **Fixed 2026-10-18** — Hetzner
  firewall `firewall-1` allows 80/443 from Cloudflare's ranges only (22 open, key-only); the bare-IP
  `curl.exe -k` now times out, and the API still answers through Cloudflare. Was: 80/443 accepted anyone, so
  `curl -k https://89.167.23.147 -H "Host: api.oxygenquiz.com"` reaches the API without Cloudflare.
  The rate limiter no longer trusts headers a direct caller could forge (ADR 0027), so this is now a
  "keeps floods and scanners off the box" item rather than a limiter bypass. Fix: the Hetzner Cloud
  Firewall steps in `production-topology.md`, "Locking the edge".
  → Hetzner Console (no code)
- **P3 — No per-account login throttle (found 2026-10-17).** The `auth` policy bounds attempts per
  IP; the limiter can't see the email in the body, so guesses spread across many IPs against one
  account aren't slowed. Deferred: needs a failed-attempt counter per account in
  `AuthenticationService.LoginAsync` (with a lockout that can't be used to lock someone else out).
  The Cloudflare edge rule narrows it meanwhile.
  → `OxygenBackend/QuizAPI/Services/AuthenticationService/AuthenticationService.cs`

- ~~**P1 — `UserAnswersController` had no authorization at all.**~~ **Fixed 2026-09-26.** No
  `[Authorize]` on the class and no global fallback policy, so `GET /api/useranswers/session/{id}`
  returned any session's answers *with the answer key* to anyone holding the id, and
  `DELETE /api/useranswers/{answerId}` let an anonymous caller delete answers from any completed
  session by walking integer ids. Nothing in the frontend called either route. Now the class needs
  a signed-in caller, the read is owner-or-admin (404 otherwise, like `QuizSessionsController`), and
  the delete is `Admin,SuperAdmin` only.
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/UserAnswersController.cs`
- ~~**P2 — The session DTO carried the answer key mid-quiz.**~~ **Fixed 2026-09-26.** On a quiz
  without instant feedback, the network tab showed the key and verdict for every answered question
  before the end. See [`../quiz/quiz-grading.md`](../quiz/quiz-grading.md), "What the session
  response reveals, and when".
  → `OxygenBackend/QuizAPI/Mapping/EntityMappers.cs`
- ~~**P2 — SVG uploads allowed.**~~ **Fixed.** Dropped `.svg` from `FileService`'s
  image allow-list — uploads are served from the app's own origin, so a crafted
  SVG opened directly would have executed script (stored XSS).
  → `OxygenBackend/QuizAPI/Controllers/Files/Services/FileService.cs`
- ~~**P2 — Hangfire dashboard has no auth filter.**~~ **Fixed.** The dashboard
  is now only mapped outside `Production`. A role-based authorization filter
  wasn't viable yet because this API only does JWT-bearer auth (header-based),
  and a dashboard opened directly in a browser has no header to check —
  that becomes the right fix once there's a cookie-based admin login.
  → `OxygenBackend/QuizAPI/Program.cs`
- ~~**P2 — Public user-read endpoints leak email.**~~ **Fixed.** Added
  `[Authorize]` to `GET /api/users/{id}`, `GET /api/users/username/{username}`,
  and `POST /api/users/batch` — confirmed nothing in the frontend calls them
  anonymously.
  → `OxygenBackend/QuizAPI/Controllers/Users/UsersController.cs`
- ~~**P2 — `QuizHub.SelectQuiz` trusted the client's quiz id.**~~ **Fixed.** The host's
  selection is now validated server-side via `IQuizService.CanHostQuizAsync` (Public quiz or one the
  host owns), so a crafted SignalR call can't host an arbitrary quiz regardless of the picker UI.
  Part of the quiz-visibility rework — see `docs/quiz/quiz-visibility.md`.
  → `OxygenBackend/QuizAPI/Hubs/QuizHub.cs`
- ~~**P1 — Quiz session endpoints have no authentication or ownership checks.**~~
  **Fixed (2026-06-23).** `QuizSessionsController` now carries `[Authorize]`, and
  every session-scoped action verifies ownership before acting: a new
  `IQuizSessionService.GetSessionOwnerAsync` backs a controller helper that
  returns **404** for a session the caller doesn't own (so ids can't be probed).
  The acting user is always taken from the JWT, never a client-supplied `userId`
  — create / resume / resolve-and-resume / abandon-and-restart pin to the
  authenticated identity, and `GET user/{userId}` is restricted to the caller's
  own history (admins exempt). The global `cleanup` endpoint is now
  `[Authorize(Roles = "Admin,SuperAdmin")]`. The shared `QuizSessionService` and
  the anonymous `GuestQuizSessionsController` (which guards itself per-request via
  `IsGuestSession`) were deliberately left untouched, so guest play and SignalR
  multiplayer are unaffected.
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/QuizSessionsController.cs`
- **New (2026-06-22) — guest singleplayer play.** Signed-out visitors can now
  play one free singleplayer quiz per browser (soft, cookie-based limit; no
  persistence; multiplayer stays fully login-gated). Full design, security
  model, and lifecycle in [`guest-play.md`](../auth/guest-play.md).
- ~~**P2 — Admin-facing totals exposed with no auth.**~~ **Fixed (2026-06-23).**
  `TotalsController` now carries `[Authorize(Roles = "Admin,SuperAdmin")]`, matching
  the rest of the dashboard surface. (The only caller is the admin Dashboard, which
  already sends the bearer token.)
  → `OxygenBackend/QuizAPI/Controllers/Totals/TotalsController.cs`
- ~~**P2 — Exported files served without `Content-Disposition: attachment`.**~~
  **Fixed (2026-06-23).** Both export controllers were already returning files via
  the `File(content, contentType, fileDownloadName)` overload, which sets
  `Content-Disposition: attachment` — so downloads were never actually served
  inline. The remaining gap (the content-sniffing vector) is now closed with a
  global `X-Content-Type-Options: nosniff` response header, so a browser can't
  MIME-sniff an export into something executable.
  → `OxygenBackend/QuizAPI/Program.cs` (nosniff middleware),
  `OxygenBackend/QuizAPI/Controllers/Statistics/StatisticsController.cs`,
  `OxygenBackend/QuizAPI/Controllers/DataTransfer/DataTransferController.cs`
- ~~**P2 — Signup password policy has no complexity requirement.**~~
  **Fixed (2026-06-23).** Minimum length raised to 12 (from 8), and signup now
  screens the password against a local common/breached-password blocklist
  (`NotACommonPassword`) plus a trivial-pattern check — rather than hand-rolling
  composition rules, per current NIST guidance. The embedded list is a small,
  self-contained subset; it can be swapped for the full "Have I Been Pwned"
  Pwned Passwords dataset (local copy or k-anonymity range API) if stronger
  coverage is wanted later.
  **Follow-up done (2026-09-02):** the range API is now called on signup and on
  password reset (`PwnedPasswordsChecker`), screening against ~850M breached
  passwords. The 78-entry local list stays — it is what remains when the network
  check fails open, so it is load-bearing rather than superseded. The minimum
  length moved the other way, from 12 to a configurable 8, which is the NIST
  floor and is only defensible *because* the screening got stronger; the two
  changes belong together. Reasoning in
  [`../auth/password-policy.md`](../auth/password-policy.md). The frontend signup schema mirrors the new 12-char
  minimum.
  → `OxygenBackend/QuizAPI/DTOs/Authentication/SignupDTO.cs`,
  `OxygenBackend/QuizAPI/DTOs/Authentication/NotACommonPasswordAttribute.cs`,
  `src/lib/Auth.tsx`
- ~~**P2 — Login form shipped baked-in admin credentials.**~~ **Fixed (2026-07-04).**
  `LoginForm` initialized its state with a real admin email
  (`kaloti.avdiaj@gmail.com`) and the password `admin`, which were compiled into
  the **public** production JS bundle — exposing the admin email and strongly
  implying the admin password. Reset both to empty strings. **Follow-up: change the
  seeded admin password** if it is still `admin` (that pair was publicly visible
  until this deployed). → `src/pages/UserRelated/Login/LoginForm.tsx`
- **P2 — Dev values live in the always-loaded base config, with no Production
  overlay.** `appsettings.json` sets `Jwt:Issuer` to `https://localhost:8000`,
  `Jwt:Audience` to `https://localhost:5173` and `AllowedHosts` to `"*"`.
  `appsettings.Production.json` overrides **only** `Cors`, so in production the
  correct values come from the compose `environment:` block alone, and `Program.cs`
  merely *warns* rather than refusing to start. One dropped or mistyped env var and
  the production API silently issues localhost-scoped tokens — which fail
  validation in confusing ways rather than failing loudly at boot.
  _Fix:_ move the real values into `appsettings.Production.json` so the compose file
  is a belt-and-braces override rather than the only source, and/or promote the
  `Program.cs` warning to a hard failure in Production (same convention as the
  `Jwt:Key` and enabled-provider-without-client-id guards).
  → `OxygenBackend/QuizAPI/appsettings.json:8-12`,
  `OxygenBackend/QuizAPI/appsettings.Production.json`,
  `OxygenBackend/QuizAPI/Program.cs`
- ~~**P3 — `AllowedHosts: "*"`.**~~ Superseded by the P2 entry directly above, which
  covers `AllowedHosts` along with the two `Jwt` values that have the same problem.
  → `OxygenBackend/QuizAPI/appsettings.json`
- ~~**P2 — No email provider, so no transactional email is ever sent.**~~
  **Resolved 2026-09-03. Confirmed:** a password-reset message was received in a
  Gmail inbox (not spam), from `no-reply@oxygenquiz.com`, with the link pointing at
  `https://oxygenquiz.com/reset-password?token=…` — **unwrapped**, so Brevo is not
  routing reset tokens through its click-tracking redirector and no tokens reach its
  click logs. Original detail follows. Brevo is configured and
  live: `oxygenquiz.com` is authenticated (Brevo code, DKIM ×2, DMARC) with a `send`
  branded subdomain, the API key is in `.env.prod`, the VPS egress IP is on Brevo's
  authorized list, and the backend logs `[Email] Brevo sender active` at boot. Every
  send now logs a line either way, so the silence that hid this for months is gone.
  **Do not strike this entirely until a message has actually been observed arriving** —
  "the sender initialised" is not "mail is delivered", and confusing the two is the
  exact error this entry existed to record. Notes from the two intermediate states
  follow.
- **P2 — (superseded) No email provider is *deployed*, so no transactional email is sent yet.**
  *(Was "none is configured"; the code half landed 2026-09-02.)* `BrevoEmailSender`
  now implements `IEmailSender` against Brevo's transactional API and is selected
  automatically whenever `Email:Brevo:ApiKey` is set, falling back to the logger
  otherwise. **What remains is not code:** verify `oxygenquiz.com` as a Brevo sending
  domain (a TXT ownership code, DKIM, and DMARC into Cloudflare — **not** SPF, which
  Brevo only needs for a dedicated IP), add the VPS host's public IP to
  Brevo's authorized-IP list if key IP-blocking is enabled, and put `BREVO_API_KEY`
  into `~/OxygenQuiz/.env.prod`. Until then production still logs instead of sending —
  but it now says so at `Error` on every boot instead of doing it silently, which was
  the actual defect. Grep `[Email]`. Original report follows.
- **P2 — (original) No email provider is configured, so no transactional email is ever sent.**
  `IEmailSender` has exactly one implementation, `LoggingEmailSender`, which writes the
  message to the log and returns — and that is what production runs. Two features
  depend on it and both are therefore inert in production rather than broken in any
  visible way:
  **email verification** (a new signup's confirmation link goes to the backend
  container's stdout, so nobody can ever confirm an address that wasn't
  provider-verified) and **password reset**
  ([`../auth/password-reset.md`](../auth/password-reset.md)), where a locked-out user
  has no route back into their account at all.
  Neither logs an error; both look like they worked. `email-verification.md` has said
  "swap for a real provider in prod" since it was written and this was never tracked
  anywhere, which is why it is here now.
  _Fix:_ a Resend or Postmark implementation over `HttpClient`, registered in place of
  the logger but falling back to it when no key is set (the `Ai` resolver is the pattern
  — [`../adr/0004-ai-misconfiguration-disables-the-feature.md`](../adr/0004-ai-misconfiguration-disables-the-feature.md)),
  plus SPF/DKIM on `oxygenquiz.com` and the key in `.env.prod`. Also set
  `App:FrontendBaseUrl` in production — links currently fall back to the first CORS
  origin, which happens to be right rather than being meant.
  → `OxygenBackend/QuizAPI/Services/Email/`, `Program.cs`, `.env.prod`
- **P3 — Broad CORS.** The policy uses `AllowAnyHeader` + `AllowAnyMethod` with
  credentials. It's origin-restricted, so low risk, but tighten the header/method
  surface if practical. → `OxygenBackend/QuizAPI/Program.cs`
- ~~**P1 — Question search endpoints are public *and return the answers*.**~~ **Anonymous half
  fixed 2026-09-26:** `QuestionsController` carries a class-level `[Authorize]`, so every question
  read — the searches, the legacy lists, by id, by category/difficulty — needs a signed-in caller,
  and `QuestionEndpointsAuthTests` fails if an action is ever opened with `[AllowAnonymous]`. The
  frontend only calls these routes from the dashboards, which are signed-in already.
  *(Was: `GET /api/questions/search` and the type-specific variants had no `[Authorize]`, and
  `AnswerOptionDTO.IsCorrect` / `CorrectAnswer` gave anyone the answer to every global question.)*
- **P2 — Any signed-in user can still read the answers to global questions.** The rest of the
  finding above: the "all" searches return the full authoring DTOs to every account, so the answer
  key is one sign-up away rather than one GET away. It still defeats
  [`../adr/0006-answer-order-is-shuffled-at-serve-time.md`](../adr/0006-answer-order-is-shuffled-at-serve-time.md)
  for a determined player.
  _Fix:_ the authoring DTOs and the browsing DTOs need to stop being the same type — project a
  variant without `IsCorrect` / `CorrectAnswer` for callers who are neither the question's owner nor
  an admin. The dashboard's question bank and the quiz builder's question picker (which uses the
  "all" scope for players too) need to be checked for what they show without the flags.
  → `OxygenBackend/QuizAPI/Controllers/Questions/QuestionsController.cs`,
  `Mapping/EntityMappers.cs` (`ProjectMultipleChoice`),
  `DTOs/Question/QuestionDTOs.cs` (`AnswerOptionDTO.IsCorrect`),
  `src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/components/question-select/`
- **Proposal — screenshot import and pasted questions (accepted and built 2026-11-10).** Admins
  make questions from screenshots; every user pastes questions from their own AI into the
  builder; the picker stops offering other people's private questions (it does today, through
  query-filter rule 4). [`../proposals/screenshot-import.md`](../proposals/screenshot-import.md).
- **Proposal — one media pipeline for quizzes and questions.** Phase 1 (pipeline, R2, uploads,
  quotas, sweep) is built — [`../media/media-pipeline.md`](../media/media-pipeline.md) — and phase 2
  (reports, moderation, picked catalogue) — [`../media/moderation.md`](../media/moderation.md) — and
  phase 3 (the Wikimedia/Pexels picker) and phase 4 (AI-added images) — media-pipeline.md §7–8. Video
  is the one part left for later. See
  [`../proposals/media-pipeline.md`](../proposals/media-pipeline.md).
- ~~**P3 — Image upload allow-list drifted from `FileService`'s.**~~ **Fixed 2026-10-24** — there is
  one pipeline now; `ImageUploadController` is gone and question/quiz media is decided from the bytes
  by `MediaProcessor` ([`../media/media-pipeline.md`](../media/media-pipeline.md)).
- **P3 — Avatars still use the old file store, on the VPS disk** (2026-10-24). `AvatarService` writes
  through `FileService` to `wwwroot/uploads/files`, not through the media pipeline to R2, so avatars
  stay on one machine and aren't swept. Folding them in needs a `User.AvatarAssetId` reference (the
  sweep only sees question and quiz references) and a moderation path for an avatar (there is no
  report on a user yet) — deliberately left out of the media proposal's phases.
  → `OxygenBackend/QuizAPI/Controllers/Users/Services/AvatarService.cs`
- **P3 — A credited quiz cover shows without its credit in link previews** (2026-10-24). A cover
  from Wikimedia Commons is the `og:image` of the quiz's listing and share link, and WhatsApp, Discord
  and X render it with no room for a credit line. The page the preview links to carries it (under
  the cover), which is the usual reading of CC BY for a thumbnail; a stricter reading would leave
  credited covers out of `og:image`. → `worker/preview.js`
- **P3 — Pexels not yet run against the live service** (2026-10-24). Commons was checked live: its
  search answers, licences and authors are as the provider expects, and resized images now come from
  `thumb.wikimedia.org` — which the first version didn't allow, so the picker showed one result in
  twenty-four and imports were refused until the host was added. Pexels is tested against recorded
  responses only; there's no key on the build machine. First thing after adding the key: one search
  and one import (production-topology.md, "Free images").
- **P3 — AI pictures share the hourly upload limit** (2026-10-24). Each picture the wizard finds is an
  import, and imports count towards the 30-an-hour upload limit (`media-upload`; 120 for Admins since 2027-01-01). Two or three
  picture-heavy generations in an hour can reach it; the rest of that quiz's pictures then come back
  as "none found" rather than "try later". Raise the limit, or give `stock/auto` its own, if authors
  hit it. → `RateLimitingExtensions.cs`, `StockImagesController.Auto`
- **P3 — Pre-pipeline image files are still on the uploads volume** (2026-10-24). The
  `AddMediaPipeline` migration cleared every URL pointing at them; the files in
  `wwwroot/uploads/*.{png,jpg,gif}` (not `uploads/files/`, which holds avatars) are dead weight.
  Remove by hand once — [`production-topology.md`](production-topology.md), "Old image files".
- **P3 — Speed-bonus latency credit is a fixed 2s a client can under-report into.**
  Scoring trusts a client-reported think time (`ClientElapsedMs`) when it's within
  `MaxLatencyCreditSeconds` of the server's own window — see
  [quiz-grading.md](../quiz/quiz-grading.md#latency-compensated-timing). This is a
  deliberate trade (it stops ping from deciding close matches, and the fallback on
  any failed check is the server window, so a bad report can never _help_), but a
  tampered client can still shave up to the full credit off its time: `2 × 500 /
timeLimit` points, i.e. ~33 pts on a 30s question but ~100 pts (10% of base) on a
  10s one — the fixed credit is proportionally largest exactly where matches are
  tightest. Changing the _client clock_ does nothing (the value is a monotonic
  `performance.now()` delta, never a timestamp), and timeouts/correctness are
  untouched by it.
  _Fix options, cheapest first:_ (1) lower `MaxLatencyCreditSeconds` — config-only,
  no redeploy; (2) scale it against the question, `min(2s, 10% of timeLimit)`;
  (3) the principled one — cap the credit at the connection's _measured_ RTT
  (SignalR already tracks ping) instead of a constant. Consider (3) before any
  competitive ladder or public leaderboard ships.
  → `OxygenBackend/QuizAPI/Services/Scoring/QuizTiming.cs`,
  `Controllers/Quizzes/Services/QuizSessionServices/QuizSessionOptions.cs`
- ~~**P2 — The `Quiz` visibility query filter is silently replaced by the soft-delete filter.**~~
  **Resolved 2026-09-22 — by removing the dead filter, not by reviving it.** EF Core 8 keeps only
  the last `HasQueryFilter` per entity, so the visibility filter had never run since soft delete
  was added. An audit found every entry point already enforces visibility itself, so there was no
  exposure; and making the filter work broke Unlisted plays and background reads in tests. Full
  reasoning in [ADR 0019](../adr/0019-quiz-visibility-is-enforced-at-each-entry-point.md);
  `QuizAPI.Tests/Visibility/QuizQueryFilterTests.cs` fails if a visibility filter is added back.
  → `OxygenBackend/QuizAPI/Data/ApplicationDbContext.cs`
- **P3 — Hidden admin pages still call the API before they 404.** Found 2026-09-30 by the
  end-to-end suite. `/dashboard/*` is meant to be indistinguishable from a page that doesn't exist
  for a non-admin (`adminAuthLoader`, `notFoundOnDenied`). The page does end on the 404 — but React
  Router runs a child route's loader **in parallel** with its parent's, so `/dashboard/users`' own
  loader runs alongside the admin gate. It gates itself on the `user:view` *permission*, which the
  plain User role holds (`PermissionSeeder`), so it goes on to `GET /api/users`, gets a 403, and the
  global error toast says "Request failed with status code 403" over the 404. Not a data leak (the
  API refuses), but it tells a player the page exists, which is what the 404 is for. Any other
  child loader that fetches will do the same.
  _Fix:_ make each child loader wait for the parent's gate (or repeat the role check, not a
  permission check, before fetching). `e2e/access-control.spec.ts` has the failing test, marked
  `test.fixme` — remove the `fixme` with the fix.
  → `src/routes/Router.tsx` (the `users` child of `/dashboard/*`), `src/lib/Auth.tsx`

## Code quality / cleanup

- **P3 — About half the `LiftedButton`s have no icon (2026-10-20).** The rule since 2026-10-20 is that
  every one leads with an icon naming its action (`CLAUDE.md`, Styling). A rough count found 51 of 97
  without one. Bring them in line when touching each screen, or in one sweep. Also: the email-change
  confirmation's *Done* (`IdentityEditors.tsx`) and the invite-code dialog's *Done*
  (`InviteCodes.tsx`) are flat `Button`s, against the user-facing-button rule.

- ~~**P2 — `UserAnswer.ToDtoList()` silently drops multiple-choice options.**~~ **Fixed 2026-09-26:**
  `GetSessionAnswersAsync` now projects in SQL with `ProjectUserAnswer`, and the compiled twin is
  deleted. Kept below for the reasoning. The sibling of the
  bug fixed on 2026-09-10, and the reason it is still here is that it does not throw.
  `ToDtoList` compiles `QuizSessionMappers.ProjectUserAnswer` — an expression written to be
  translated to SQL — and runs it against loaded entities. Its only caller,
  `UserAnswersService.GetSessionAnswersAsync`, includes `QuizQuestion → Question` and
  `AnswerOption`, but the projection also reads
  `((MultipleChoiceQuestion)ua.QuizQuestion.Question).AnswerOptions`, which is **not** included.
  That navigation is initialised to an empty `List<>` on the model, so instead of a
  `NullReferenceException` every multiple-choice answer comes back with `AnswerOptions: []` — a
  review screen with no options to show, and a response that looks structurally valid.
  Compare `ProjectSession`, whose compiled twin hit a *reference* navigation and at least failed
  loudly (see `Mapping/EntityMappers.cs`).
  _How to fix:_ either add `.ThenInclude(q => ((MultipleChoiceQuestion)q).AnswerOptions)` to the
  query, or — better, and consistent with what `GetSessionDtoAsync` now does — project in SQL with
  `.Select(QuizSessionMappers.ProjectUserAnswer)` and delete the compiled twin. Verify against a
  session containing a multiple-choice answer; a True/False-only session cannot reproduce it.
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/Services/QuizSessionServices/UserAnswerService/UserAnswersService.cs`,
  `OxygenBackend/QuizAPI/Mapping/EntityMappers.cs`

- **P3 — `POST /api/quizsessions/cleanup-abandoned` is now a duplicate trigger.** The admin
  endpoint that ran the abandoned-session sweep by hand was, until 2026-09-10, the only thing that
  ever ran it (the `BackgroundService` written for the job was never registered — see
  [`../quiz/quiz-playing-architecture.md`](../quiz/quiz-playing-architecture.md) §4b). Now that
  `abandoned-session-sweep` runs every five minutes through Hangfire, the endpoint is a manual
  kick for a job with a schedule and a dashboard. Harmless, and worth either keeping deliberately
  (say so in the summary) or dropping in favour of Hangfire's own "trigger now".
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/QuizSessionsController.cs`

- **P2 — calling `api` directly instead of `apiService` silently yields the whole
  `AxiosResponse`.** Only `apiService` unwraps `.data`; the raw `api` instance's success
  interceptor returns the response untouched. The
  mistake compiles: `api.post(url, body)` annotated `Promise<Thing>` type-checks fine, because
  axios infers its response type from the expected return type — and the caller then reads
  `undefined` off an `AxiosResponse`. This shipped: the quiz share button produced
  `/play/shared/undefined` for as long as it existed, and `create-share-link.ts` has been fixed
  to use `apiService`. **The pattern is still there in ~14 other files.** Most are mutations
  whose response body nobody reads, so it is dormant rather than wrong; the ones that *do* read
  a response are worth checking — `get-individual-question.ts`, `get-total-users.ts`,
  `get-categorized-quizzes.ts`. Note also that `apiService` had no `patch` until 2026-09-08,
  which is why the app's only PATCH calls reach for the raw instance: a gap in the wrapper
  pushes people to the escape hatch. Worth an ESLint `no-restricted-imports` on `api` outside
  `src/lib/`, with explicit opt-outs for the callers that genuinely want headers.
  → `src/lib/Api-client.ts` (the rule is already documented in the `api` doc comment and in
  [`error-handling.md`](../development/error-handling.md))

- **P2 — an authored `ValidationFailure` reaches the user as generic form copy.** A
  `Result.ValidationFailure("Existing session is already completed.")` is rendered by the global
  axios interceptor as *"Some of the details weren't accepted. Please check the form and try
  again."* — `parseApiError` classifies the body as `generated` (machine field validation) and
  substitutes `FIELD_ERROR`, while the caller's own `extractErrorMessage` finds the real string. So
  the same failure shows two different messages at once: the accurate one inline, the misleading
  one in a toast, on a screen with no form on it. Either `ValidationFailure` should serialise as an
  authored `ProblemDetails`, or `parseApiError` needs to tell the two apart — the current
  discriminator (`errors` key) cannot.
  → `src/lib/Api-client.ts`, `OxygenBackend/QuizAPI/Controllers/BaseApiController.cs`,
  [`error-handling.md`](../development/error-handling.md)

- **P3 — the "Session In Progress" screen can briefly disagree with the server.** It is built from
  a list read (`findActiveSessionForQuiz`), and the session can be abandoned between that read and
  the button press — so it can show `0 / 8 · Session In Progress` for a session the server already
  considers finished. Both actions are now idempotent, so the first click resolves it (Resume →
  results, Start over → new attempt) rather than erroring. Making the screen itself truthful would
  need the read to be authoritative, or a re-check on mount.
  → [`../quiz/session-lifecycle.md`](../quiz/session-lifecycle.md) §4

- **P3 — `GET /api/Authentication/signup-config` is dead.** It was superseded by
  `auth-config`, which returns the invite flag alongside the social-login config and
  the password floor. The old endpoint is still routed and commented "kept for
  compatibility", but nothing in `src/` calls it and the client module that did
  (`Signup/api/signup-config.ts`) was deleted. Remove it, or say in the comment what
  compatibility it is for.
  → `OxygenBackend/QuizAPI/Controllers/Authentication/Authentication.cs`,
  [`invite-code-system.md`](../auth/invite-code-system.md)

- **P3 — `GET /api/admin/invite-codes` returns every row, unpaginated and unfiltered.**
  Every other list in the app goes through the `PagedResponse`/`FilterQuery` framework
  (see [`filtering.md`](../quiz/filtering.md)); this one materialises the whole table and
  maps it in memory. Fine at 25 codes, not at several hundred — and the admin page has no
  way to filter to "available" or to one label. Worth converting the day a batch gets big.
  → `OxygenBackend/QuizAPI/Services/Invitations/InviteCodeService.cs`,
  `src/pages/Dashboard/Pages/InviteCodes/InviteCodes.tsx`

- ~~**P3 — `IUserService` is registered twice in `Program.cs`.**~~ **Already fixed** (found
  stale 2026-09-26): `Program.cs` has a single `AddScoped<IUserService, UserService>()`.

- **P3 — Multiplayer & singleplayer gameplay UIs diverged (being unified).**
  The live multiplayer match screen (`MultiplayerGame.tsx`) was built with its
  own bespoke question/answer markup (`QuestionPanel` + `AnswerInput`), visually
  unlike the singleplayer experience (`QuestionDisplay` + the per-type answer
  components, `QuizTimer`, `QuestionMedia`). They drift independently and a
  styling change to one silently skips the other.
  _In progress (2026-06-22):_ the multiplayer **question screen** now reuses the
  singleplayer leaf components via an adapter
  (`MultiplayerQuestionView`) + a shared `QuestionCard`. Remaining divergence is
  the inherently multiplayer-only phases (pre-match countdown, between-question
  reveal/scoreboard, final results) — those have no singleplayer equivalent, so
  they stay multiplayer-specific; only their theming should be kept in line.
  _Redesigned (2026-07-30):_ those multiplayer-only phases (countdown, reveal,
  final results) got a full visual pass — borders removed, a shared
  `FloatingAvatarCluster` component now shows live per-player state (idle /
  submitted / correct / incorrect) across the countdown, question, and reveal
  phases with submission toasts, and the results screen spotlights the winner's
  avatar instead of a generic trophy. This is expected, intentional divergence
  per the note above (multiplayer-only phases, theming-only alignment) — see
  `src/pages/Quiz/Multiplayer/components/game/floating-avatar-cluster.tsx` and
  the `MultiplayerGame.stories.tsx` Storybook coverage for the current spec.
  → `src/pages/Quiz/Multiplayer/components/game/`,
  `src/pages/Quiz/Sessions/components/quiz-taking-process/`
- ~~**P1 — Questions could not be selected from the public pool.**~~ **Fixed (2026-07-31).**
  Every checkbox in the "Select Questions from Pool" dialog rendered disabled, so the manual quiz
  builder could not reuse an existing question at all — only newly authored ones.
  `CommonSelectQuestionCard` gates selection on the quiz context's `isQuestionModalOpen`
  (`disabled={finalSelectionDisabled || !isQuestionModalOpen}`), and that flag was only ever set
  by `SelectQuestionComponent`'s internal `handleOpen`. When the trigger moved into the "add
  question" Popover, the dialog became **controlled** — `create-quiz.tsx` renders it with
  `open={isPoolOpen}` and the menu item calls `setIsPoolOpen(true)` directly, which never reaches
  `handleOpen`. In that path the component renders no trigger of its own, so the flag stayed
  `false`: dialog open, everything un-selectable, `cursor-not-allowed` on every row.
  Fixed by syncing the context flag to the dialog's actual visibility with an effect on `isOpen`,
  rather than to the act of clicking a trigger, so the controlled and uncontrolled paths behave
  identically.
  → `src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/components/question-select/question-select.tsx`
- **P3 — Dead controller.** `AnswerOptionsController.cs` is entirely commented
  out (no live route). Delete the file.
  → `OxygenBackend/QuizAPI/Controllers/Questions/AnswerOptionsController.cs`
- **P3 — Class/route name mismatch.** The class `QuizController` lives in a file
  named `QuizzesController.cs`, so its routes resolve to **`/api/Quiz`**, not the
  expected `/api/quizzes`. Confusing when reading or calling the API; rename the
  class (and file) for consistency.
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/QuizzesController.cs`
- **P3 — Create responses omit nested names.** `POST /api/Quiz` and
  `POST /api/QuestionCategories` return blank `category` / `language` / `user`
  fields, because the service maps the just-created entity _before_ EF loads its
  navigation properties. (The `GET` detail endpoints return them fully populated,
  so it's cosmetic.) _Fix:_ reload the entity with includes before mapping.
  → `QuizService.CreateQuizAsync`, `QuestionCategoriesController.PostQuestionCategory`
- **P3 — Quiz delete with sessions → 500.** Deleting a quiz that already has
  sessions/answers throws an FK error surfaced as a generic 500 instead of a
  friendly 409 ("can't delete a quiz that has been played").
  → `QuizService.DeleteQuizAsync`
- **P3 — Validation messages thrown as `InvalidOperationException` never reach the user.**
  `GlobalExceptionHandler` maps only the `AppException` family to real status codes; everything
  else falls through to **500 "An unexpected error occurred."** with the message deliberately
  withheld. Several services throw `InvalidOperationException` for what are plainly user-facing
  validation failures — e.g. `"At least one answer option must be marked as correct."`
  (`QuestionService`) and the AI import's `"One or more selected questions do not exist."`
  (`QuizService`) — so the user sees a generic 500 and the actual reason is only in the server log.
  This is the same defect class as the multiplayer join errors fixed on 2026-07-31.
  _Fix:_ audit those throw sites and use `AppValidationException` (→ 400) where the message is
  meant for the caller. Found while adding the classification checks, which use the right type.
  → `QuizAPI/Middleware/GlobalExceptionHandler.cs`, `QuestionService`, `QuizService`
- ~~**P3 — `GET /api/Roles` returns full `Role` entities.**~~ **Fixed 2026-09-26.** Both reads
  (`GET /api/Roles`, `GET /api/Roles/{id}`) return `RoleDTO` — `id`, `name`, `isActive`,
  `description` — so the concurrency stamp and the navigation collections no longer leave the
  server. Same JSON field names as before for everything the UI reads. Pinned by
  `RolesEndpointTests`. See [`docs/auth/user-role-management.md`](../auth/user-role-management.md).
- **P3 — Build warnings.** ~130 compiler warnings, mostly nullable-reference and
  a couple of duplicate `using` directives (`Program.cs` → `System.Text`;
  `TotalsController.cs` → `QuizAPI.Models`). Chip away incrementally.
- **P3 — `!` on EF navigations can crash after the FK is cleared.** When a
  tracked entity's foreign key is set to `null` and `SaveChanges` runs, EF
  relationship fixup also nulls the matching navigation property. So any
  `session.CurrentQuizQuestion!.Question`-style read _after_ the question is
  cleared NREs at runtime — the `!` only silences the compiler, it doesn't guard
  anything. One instance (in `BuildResultDto`, on Incorrect/TimedOut answers) is
  fixed by capturing the question before `ClearCurrentQuestion`, but the
  null-forgiving pattern recurs across the quiz-session services. _Fix:_ audit
  for `!` on EF navigations that are dereferenced after a clear/`SaveChanges`,
  and capture the reference before mutating the FK (or null-check instead of `!`).
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/Services/QuizSessionServices/` (esp.
  `SubmitAnswerService`, `QuizSessionService`, `AbandonmentService`)
- **P3 — Difficulty and language admin views have no paging at all.** Unlike the
  categories view (which uses `useSearchQuestionCategories` + `PaginationControls`),
  `difficulty-view.tsx` and `language-view.tsx` call `useQuestionDifficultyData({})` /
  `useQuestionLanguageData({})` — endpoints that return the **entire** lookup table — and
  render every row. Fine today (4 difficulties, 4 languages, and a fresh instance starts
  with fewer; see *Seed / reference data* below) and it means nothing is hidden, but the
  page grows without bound and there's no search or filter to narrow it.
  Surfaced on 2026-08-05 when `DataTable`'s internal pager was removed: until then these
  two views were silently capped at the first 10 rows by a client-side `pageSize: 10`,
  which looked like paging but couldn't page a `<11`-row table and hid rows 11+ on a
  bigger one. Removing it made the gap visible rather than creating it.
  _Fix when either lookup grows:_ add `search-question-difficulties` /
  `search-question-languages` endpoints mirroring the categories one (`FilterFieldSet` +
  `PagedResponse`), then wire the views to `PaginationControls` exactly as
  `category-view.tsx` does.
  → `src/pages/Dashboard/Pages/Question/Entities/Difficulty/Components/difficulty-view.tsx`,
  `src/pages/Dashboard/Pages/Question/Entities/Language/components/language-view.tsx`,
  `src/pages/Dashboard/Pages/Question/Entities/Categories/Components/category-view.tsx`
  (the pattern to copy)
- **P3 — Dashboard pages call `window.scrollTo` on page change, which is a no-op.**
  `Quizzes.tsx` and `Users.tsx` scroll to the top after a pagination click with
  `window.scrollTo(0, 0)`. Nothing happens: `html`/`body` are pinned
  (`overflow: hidden`, see [`RESPONSIVE.md`](../RESPONSIVE.md)) and inside the dashboard
  the scrolling element is `<main class="flex-1 overflow-y-auto">` in
  `dashboard-layout.tsx` — not the window, and not the app-shell container that
  `scrollAppToTop()` targets either. So paging to page 5 leaves you halfway down the
  table. _Fix:_ a small dashboard-scroll helper alongside `src/lib/app-scroll.ts` (a ref
  on the layout's `main`, or an id + `getElementById`), then use it in both handlers —
  and delete the dead `window.scrollTo` calls rather than leaving them to look correct.
  → `src/pages/Dashboard/Pages/Quiz/Quizzes.tsx`,
  `src/pages/Dashboard/Pages/User/Users.tsx`, `src/layouts/dashboard-layout.tsx`,
  `src/lib/app-scroll.ts`

## Seed / reference data

- ~~**P3 — Only a small amount of reference data ships, and none of it is seeded.**~~ **Fixed
  2026-12-12** — production restarted empty on 2026-12-06, nobody imported the starter files, and AI
  generation failed on the missing difficulties six days later. The starter categories, difficulties
  and languages are now seeded in every environment, into a table that has never had a row
  ([ADR 0052](../adr/0052-the-starter-lookups-are-seeded-in-every-environment.md)), from
  `OxygenBackend/QuizAPI/Data/ReferenceData/`. Still open: growing the starter set.

## Repo hygiene

- **P3 — Two branches are not in `main`, and about forty merged ones are still around.**
  `feature/paid-plans-entitlements` is held on purpose; `feature/featured-quizzes` is simply not
  merged yet. Why, and the three small things to fix when both merge (two ADRs share the number
  0026): [`../development/unmerged-branches.md`](../development/unmerged-branches.md).
- ~~**P2 — Committed build artifacts.**~~ **Fixed.** Untracked the
  recursively-nested `publish/` tree (~355 files) and added it to `.gitignore`.
  It contained stale copies of the JWT key from before it was rotated
  (`750dd69`); the key is no longer live, and the decision was made to keep
  the old commits as-is (no history rewrite) and rely on making the repo
  private at publish time instead of rewriting shared git history.
- **P3 — Tracked `.env` files.** `.env.production` / `.env.development` are
  tracked despite being listed in `.gitignore`. Only URLs today, but the pattern
  risks leaking a future secret. _Fix:_ `git rm --cached` them.
- **P2 — Private keys committed to the (public) repo.** `certs/` is tracked and
  contains mkcert **local-dev** material, including private keys:
  `create-ca-key.pem` (the mkcert root CA key) and `create-cert-key.pem`. These
  only cover `localhost` dev HTTPS — **not** the Cloudflare Origin cert, which
  lives only on the VPS at `/etc/ssl/cloudflare/` and is _not_ in git. Limited
  blast radius (the CA is only trusted on the dev machine that installed it), but
  a private key must not sit in a public repo. _Fix:_ `git rm -r --cached certs/`,
  add `certs/` to `.gitignore`; then **rotate the mkcert CA** (`mkcert -uninstall`
  → regenerate → recreate localhost certs) so the already-in-history key is
  worthless without a history rewrite. → `certs/`
- **P3 — Build artifacts tracked again.** `bin/` and `publish/` trees are back
  under source control (e.g. `OxygenBackend/QuizAPI.Tests/bin/…`,
  `OxygenBackend/QuizAPI/publish/publish/…`), despite the earlier cleanup. No
  secrets in them (config comes from env), but it's repo bloat. _Fix:_ untrack and
  gitignore `**/bin/`, `**/obj/`, `**/publish/`.
- **P3 — CRLF/LF line-ending churn on some frontend files.** `src/lib/Api-client.ts`,
  `src/context/multiplayer-context.tsx`, and
  `src/features/notifications/components/use-notification-hub.ts` show whole-file
  diffs (hundreds of lines) even when only a couple of lines changed, because their
  line endings flip between CRLF and LF. Content is identical; the diffs are just
  noise (and can hide the real change in review). _Fix:_ add a `.gitattributes` with
  `* text=auto eol=lf`, then renormalize once (`git add --renormalize .`).

## Operations / deployment

- **P2 — The API is deployed by hand, from a machine with the SSH key, and nothing checks the tests
  first (found 2026-12-10).** An AI change that broke every AI request passed review; it was caught
  only because it was tried on a second machine, and a production fix then waited on a device with
  the key. The suites now cover AI (`e2e/ai-generation.spec.ts`), but a deploy still doesn't wait for
  them. Fix: a GitHub Actions job that runs after *Tests* goes green on `main`, SSHes in with a
  **deploy-only key** kept as a repository secret, and runs the documented `git pull` + `up -d --build`
  with `--env-file .env.prod` — then calls a health URL and fails loudly if the API doesn't answer.
  Needs the key made on the server, its public half in `authorized_keys` limited to that command,
  and the private half added to GitHub's secrets.
  → `.github/workflows/`, [`production-topology.md`](production-topology.md)
- **P2 — No database backup, and none off the server (found the hard way, 2026-12).** The old
  Hetzner server was lost with its database and its `.env.prod`; nothing had ever been copied off it,
  so production restarted empty on the netcup server (2026-12-06, [`server-setup.md`](server-setup.md)).
  The new server has no backup either. `deploy/backup-postgres.sh` doesn't fit: it was written for the
  unadopted design B (`/opt/oxygenquiz/deploy`), and it keeps the dumps on the same disk. Fix: a nightly
  cron on the server running `pg_dump` from the root compose file, gzip, upload to a **separate private
  R2 bucket** (not the public media one) with its own token, keep ~14 days, and test a restore once.
  Until then, dump by hand before anything destructive and copy it to the desktop (`cheatsheet.md`).
  → `deploy/backup-postgres.sh`, the server's crontab
- ~~**P2 — No page per quiz for search engines (found 2026-10-18).**~~ **Fixed 2026-10-20** — every
  Public quiz has a listing at `/q/:id/:slug`, rendered by the Worker for crawlers, plus
  `/sitemap.xml` ([`quiz-listing.md`](../quiz/quiz-listing.md), ADR 0028). Was: nothing was
  indexable per quiz: `/quiz/:id/play` starts a game and the catalogue is one URL.
- ~~**P3 — Hashed build files aren't cached long-term (2026-10-18).**~~ **Fixed 2026-10-18** — the
  build writes to `dist/_app/` (`build.assetsDir`) and `public/_headers` caches `/_app/*` for a year,
  `immutable`; `/assets/*` and `index.html` still revalidate (`frontend-worker.md`, "Caching";
  `build-cache.test.ts`). Was: Vite's hashed output and `public/assets/` (unhashed images) shared
  `dist/assets/`, so an `immutable` rule there would have frozen a replaced image for a year.
- **P3 — A rollback can leave a stale tab's browser holding HTML at a chunk URL (2026-10-18).** A
  missing `/_app/` file is answered with `index.html` *and* the immutable header (the SPA fallback
  answers every unknown path; `run_worker_first` as a path list turns off its navigation-only mode).
  Harmless while that chunk name stays dead. If a version containing it is promoted again, a browser
  that asked for it in between keeps getting HTML for it — the page shows `StaleVersionNotice`, and a
  reload doesn't help until the browser's cache is cleared. Deferred: the fix is answering `/_app/`
  misses with a 404 through the Worker, which bills every asset request; the case needs a rollback
  *and* a tab that stayed open across the deploy. → `wrangler.jsonc`, `worker/index.js`
- ~~**P2 — `www.oxygenquiz.com` is down (found 2026-10-20).**~~ **Fixed 2026-10-20** — a Cloudflare
  Redirect Rule ("Redirect from WWW to root" template: `https://www.*` → `https://${1}`, 301, query
  string preserved) sends every `www` URL to the apex; checked with
  `www.oxygenquiz.com/choose-quiz?category=History` landing on the apex with the filter applied. Was: It answers Cloudflare **522** (Cloudflare
  reached for an origin server and got no answer), so `www` is not served by the Worker as
  `production-topology.md` used to say. Its DNS record is a proxied `CNAME www → oxygenquiz.com`
  (checked 2026-10-20), but the apex is a Worker *custom domain*, which answers for that exact
  hostname only — so Cloudflare follows the CNAME, finds no origin behind it, and times out. Anyone
  typing `www.` sees an error page, and search engines see two hosts.
  Fix (dashboard, no code): a **Redirect Rule** sending `www.oxygenquiz.com/*` to
  `https://oxygenquiz.com/${1}` with a 301, keeping the query string (Rules → Redirect Rules, the
  "Redirect from WWW to root" template). It runs at Cloudflare's edge before any origin is asked,
  so the dead target stops mattering; keep the CNAME proxied (orange cloud) or the rule never sees
  the request. Deploying the rule warns that `www` "may not be proxied" — a false alarm with this
  CNAME: choose *Ignore and deploy rule anyway*, not *Create a new proxied DNS record*. Then check `curl -sI https://www.oxygenquiz.com/choose-quiz` returns
  `301` with `location: https://oxygenquiz.com/choose-quiz`. The quiz listing's canonical URLs are
  on the apex, so this also settles which host search engines index.
  → Cloudflare dashboard (oxygenquiz.com zone)
- **P3 — Wrangler isn't pinned (2026-10-18).** It isn't in `package.json`, so Workers Builds' `npx
  wrangler deploy` uses whatever is latest. `assets.run_worker_first` as a path list needs a 2025+
  Wrangler; `wrangler deploy --dry-run` with 4.151 accepts it. Pin it as a devDependency the next
  time `package-lock.json` is touched.

- ~~**P2 — Frontend deploys never activated (stale bundle served).**~~ **Root-caused + fixed
  (2026-07-04).** Every `wrangler deploy` uploaded the new assets but then **errored at the final step**
  — `wrangler.jsonc` declared no `routes` and the Worker had no `*.workers.dev` subdomain, so wrangler
  had "nowhere to publish" and aborted before promoting the new version. Result: the fixed bundle was
  uploaded but the **old bundle kept being served**, so production `oxygenquiz.com` still called
  `https://localhost:7153` (→ `ERR_CONNECTION_REFUSED` / CORS) even though the committed code and
  `.env.production` were correct. The site stayed reachable the whole time because the **custom-domain
  binding** (added via the dashboard) serves the last good assets independently of the failing deploy
  step. _Fix applied:_ added `workers_dev: false` + `custom_domain` `routes` for `oxygenquiz.com` and
  `www.oxygenquiz.com` to `wrangler.jsonc`, so `wrangler deploy` (and the Git build) now finish and
  promote the new version. → `wrangler.jsonc`
  - **Regressed then re-fixed (2026-07-05).** The `custom_domain` routes above worked for the first
    deploy but broke every deploy after: because the domains already existed, wrangler's re-assertion
    (`PUT .../workers/scripts/oxygenquiz/domains/records` with `replace_state=true`) returned **409
    Conflict**, aborting with "Some triggers failed to deploy" / "No targets deployed" — so the old
    bundle kept serving again. Confirmed via `WRANGLER_LOG=debug` (the 409 is otherwise hidden behind a
    generic "a request failed"). It is **not** a permissions issue — it fails the same way with a
    full-rights local login. _Fix:_ stop wrangler from managing the domains — **removed the `routes`
    block** and set **`workers_dev: true`**. The domains stay attached in the **dashboard** (which serves
    the latest promoted deploy), and the workers.dev URL is the target that lets wrangler promote each
    new version. → `wrangler.jsonc`
  - **Still worth doing:** pick **one** deploy path (Git build from `main` _or_ manual `wrangler`, not
    both racing); always `npm run build` before deploying (the API URL is baked in at build time); after
    a deploy, confirm the newest version is **Active** under Workers & Pages → oxygenquiz → Deployments
    and hard-refresh (Ctrl+Shift+R).
- ~~**P1 — Every branch push deployed to the live site.**~~ **Fixed 2026-09-28.** The Git build's
  **Version command** (used for non-production branches) was `npx wrangler deploy`, the same as the
  production deploy command, so a push to any branch replaced the live site with that branch's build.
  On 2026-09-27 `feature/account-identity` (not merged into `main`) went live and took the landing
  redesign and the Associations pages off the site; `ui-polish-ai-wizard-and-fixes` and
  `chore/portfolio-readiness` had gone live the same way earlier. _Fix:_ Version command →
  `npx wrangler versions upload` (Worker → Settings → Builds). Branches now build as previews only;
  `main` is the only branch that deploys. See `frontend-deploy-explained.md` §6.
- **P3 — Stale CORS origins in `appsettings.Production.json`.** Still lists the old
  AWS hosts (`*.cloudfront.net`, `*.amplifyapp.com`) instead of
  `https://oxygenquiz.com`. Prod works because the compose file injects
  `Cors__AllowedOrigins` via env vars at runtime, but the committed file is
  misleading. _Fix:_ update it to the real domain (or delete the key and rely on
  the env var). → `OxygenBackend/QuizAPI/appsettings.Production.json`
- **P2 — EF migrations run at startup.** `context.Database.MigrateAsync()` runs
  on boot; with more than one instance starting together this races. Only matters
  once you scale past a single instance. _Fix:_ run migrations as a one-off step
  in the deploy pipeline. → `OxygenBackend/QuizAPI/Program.cs`
- **P3 — Single-instance scaling ceiling.** Live match state lives in in-memory
  singletons (`InMemoryQuizSessionManager`, `MatchOrchestrator`), so the backend
  can't be horizontally scaled and a deploy/restart drops in-flight matches.
  Acceptable at current scale. _Path when needed:_ SignalR Redis backplane +
  shared session store; move uploads to object storage.
- **P3 — Frontend dependency vulnerabilities (21 left after `npm audit fix`, 2026-10-03).**
  `npm audit fix` cleared the non-breaking ones, `axios` (which ships) among them. What is left needs
  a major upgrade each, so do it as its own task, not with `--force`:
  - **Shipped: `react-router-dom` 6** — open redirect via a backslash in `<Link>`/`navigate`
    (GHSA-wrjc-x8rr-h8h6); fixed only in v7. **Mitigated in our code**: every `?redirectTo=` goes
    through `safeRedirectPath` ([`../auth/authentication.md`](../auth/authentication.md)), the only
    place the app navigates to a URL from the query string. Upgrading to v7 is the real fix.
  - **Dev tooling only, never in the bundle:** Vite ≤ 6 / its esbuild (dev server readable by other
    sites), Vitest ≤ 4 (`@vitest/mocker`, `@vitest/browser`, `@vitest/coverage-v8`, Storybook's
    `experimental-addon-test`), Tailwind 3's watcher chain (`chokidar` → `braces`/`micromatch`/
    `fast-glob`), Storybook 8 add-ons (`uuid`), `eslint-plugin-storybook`. Fixes: Vite 8, Vitest 5,
    Tailwind 4, Storybook 9. Risk is a dev server reachable by untrusted people.

## Multiplayer / Game State

- **P3 — Associations duels are only linked from the lobby review and the history's lobby rows.**
  The in-lobby review (`MatchReviewDialog`) embeds a Classic match's question review; for a duel
  it shows a link to the duel's results page, in a new tab. Embedding the board and move log
  there, and deciding what a duel should show in a lobby row beyond score and outcome, was
  deferred on 2026-10-11 to keep that change to Classic matches.
  → `src/pages/Quiz/Multiplayer/components/review/`, [`../quiz/multiplayer.md`](../quiz/multiplayer.md) §7.6
- **P3 — The Multiplayer history tab has no search or filters**, and the grouped query behind it
  (`MatchRepository.ListLobbiesForUserAsync`: `GROUP BY COALESCE(LobbyId, Id)`) is only tested
  on the InMemory provider. Run it once against Postgres before relying on it.
  → `OxygenBackend/QuizAPI/Repositories/MatchRepository.cs`

- ~~**P2 — The lobby's player cap was only enforced by the client.**~~ **Fixed (2026-10-07).**
  `QuizHub.CreateSession` passed the caller's `maxPlayers` straight to `InMemoryQuizSessionManager`,
  which only refuses joins when `MaxPlayers > 0`, so a crafted hub call with `0` made a lobby with
  no cap and a large number skipped the dialog's 2–10 clamp. The hub now clamps to
  `[MinLobbyPlayers, MaxLobbyPlayers]` (2–10) — clamped, not refused, since the dialog never sends
  anything else. → `OxygenBackend/QuizAPI/Hubs/QuizHub.cs`, `QuizHubLobbyCapTests.cs`

- ~~**P2 — Clicking a header link during a match froze the question timer.**~~ **Fixed
  (2026-08-02).** Three faults in a line, none of which looks like a timer bug on its own.
  `useNavigationGuard` is armed for the whole session, but `<LeaveLobbyDialog>` was rendered only
  inside `<LobbyPageView>` — and `MultiplayerLobbyPage` early-returns `<MultiplayerGame>` before it.
  So mid-match a blocked navigation showed **nothing** and left the blocker stuck in `blocked` with
  no reachable `proceed()`/`reset()`. Each further click minted a new blocker object and re-rendered
  the game subtree; `<QuizTimer onTimeUp={() => setTimedOut(true)}>` handed it a fresh callback
  identity, which sat in the countdown effect's dependency list, so the effect tore down its
  interval and **re-anchored the deadline to `now + <rounded display value>`** every time. Clicking
  faster than the 250ms interval meant it never ticked at all, while the server ran the question out
  and scored it unanswered. Fixed at all three layers — dialog rendered in both branches (with
  match-specific copy), call site memoised, and the timer's effect reduced to primitive
  dependencies with anchoring allowed only on a new question or a resume.
  → `quiz-timer.tsx`, `MultiplayerLobbyPage.tsx`, `multiplayer-question-view.tsx`,
  `leave-lobby-dialog.tsx`, [`quiz-timer.md`](../quiz/quiz-timer.md)
- ~~**P3 — A 30s question could open at 32 or 34 seconds.**~~ **Fixed (2026-08-02).** The server
  sends `QuestionDeadlineUtc` as an absolute timestamp and the client computed
  `deadline − Date.now()` — a subtraction that only means anything if the two machines agree on the
  time. A phone with a drifted clock read the difference as free seconds. `useMatch` now derives the
  offset from the same event (`deadline − limit` *is* the server's clock at send), re-measured per
  question so an NTP correction mid-match can't leave a stale value, and the remaining time is
  clamped to the question's limit as a ceiling. Latency folds into the offset in the player's
  favour, which is the safe direction — the server's own deadline check is the authority.
  → `use-match.ts`, `multiplayer-question-view.tsx`, [`quiz-timer.md`](../quiz/quiz-timer.md)
- **P3 — Navigating away mid-match doesn't leave the session.** The nav-guard dialog's confirm calls
  `blocker.proceed()` and nothing else, so the player navigates away while the server still counts
  them as a participant for the round. Today the round simply ends when the deadline passes and they
  score zero, which is survivable; a `LeaveSession` on confirm would end the round as soon as the
  remaining players have answered. Same gap existed before the dialog was reachable mid-match — it's
  just visible now.
- ~~**P3 — New joiners could read chat from before they arrived.**~~ **Fixed (2026-07-31).**
  `JoinSession` replayed the whole 50-message buffer to every caller. Now
  `Participant.FirstJoinedAt` stamps the first join and `GetMessagesSinceJoinAsync` filters the
  catch-up to messages at or after it. The stamp is deliberately not refreshed on rejoin, so a
  refresh or reconnect keeps the history it already had.
  → `QuizHub.JoinSession`, `InMemoryQuizSessionManager`,
  [`multiplayer.md`](../quiz/multiplayer.md#45-chat)
- ~~**P2 — "Accept partial answers" did nothing.**~~ **Fixed (2026-07-31).** The quiz builder
  renders a switch promising "Correct if the answer is contained in what they type — 'the Eiffel
  Tower' matches 'Eiffel'". `AllowPartialMatch` was persisted, round-tripped through the DTOs and
  the CSV import, and **read by no grader at all** — the setting was inert, so authors were
  configuring behaviour that never happened and players were marked wrong for answers the UI said
  would be accepted. Also: neither grader trimmed, so `" Paris"` was graded wrong, and the matching
  logic was duplicated between `AnswerGradingService` and `TestQuestionService`, meaning "test this
  question" could disagree with playing it. All three fixed by extracting
  `Services/Grading/TypeTheAnswerMatcher.cs` as the single source of truth, with unit tests.
  _Second pass, same day:_ the first implementation used raw `string.Contains`, which matched the
  builder's original wording but had no word boundaries — it accepted `"concatenate"` for `"cat"`,
  `"Bart"` for `"art"` and `"13"` for `"3"`, making short answers guessable by typing a long enough
  sentence. Replaced with **whole-word containment** (contiguous token run), and **normalisation**
  was split out as an always-on step rather than something bundled into the toggle: accents,
  punctuation, collapsed whitespace and a leading article are now forgiven on every typed answer,
  no toggle. The builder's helper text was updated to match. Two limits are documented rather than
  fixed: containment can't reject a negation (`"not Paris"` contains `"Paris"`), and space-less
  scripts (CJK) fall back to substring because word boundaries don't apply.
  _Third pass (2026-08-02):_ that space-less-script fallback was gated on "both sides are a single
  token", which is true of any one-word answer against a one-word submission — so single-word
  expected answers quietly reverted to raw substring and the `"cat"`/`"concatenate"`, `"one"`/
  `"money"` and `"3"`/`"13"` cases came straight back. `"art"`/`"Bart Simpson"` kept passing only
  because that submission is two words, which is why the tests failed 3-of-4 rather than 4-of-4. The
  fallback is now gated on the expected answer actually being written in a space-less script
  (Han, kana, Thai, Lao, Khmer, Myanmar).
  → `Services/Grading/TypeTheAnswerMatcher.cs`, `QuizAPI.Tests/Grading/TypeTheAnswerMatcherTests.cs`,
  `type-the-asnwer-question-form.tsx`,
  [`typed-answer-matching.md`](../quiz/typed-answer-matching.md)
- **P3 — Multi-select is all-or-nothing; 2-of-3 scores zero.** A player who knows 2 of 3 correct
  options scores the same as one who knows none. _Contemplation only, nothing decided._ The blocker
  isn't the arithmetic — it's that `IsCorrect` is a `bool` from `DetermineCorrectnessAsync` through
  `QuizScoring`, `UserAnswer`, `PlayerRoundResult` and both results UIs, plus the historical
  comparability of existing stats. Schemes, costs and the open questions (does partial credit earn
  the speed bonus? what does the results screen show? what counts as "correct" for stats?):
  [`proposals/partial-credit.md`](../proposals/partial-credit.md).

- ~~**P3 — Lobby full error lacks specific UI feedback.**~~ **Fixed (2026-07-31).** The earlier
  note here was itself wrong: the join flow never surfaced `"This lobby is full."` at all.
  `AddParticipantAsync` threw `InvalidOperationException`, and SignalR only relays `HubException`
  when `EnableDetailedErrors` is off — so the browser got "An unexpected error occurred", and
  `multiplayer-context.tsx` then discarded that too in favour of a hardcoded
  `"Failed to join session. The room may not exist."`. **A full lobby was reported as a
  nonexistent one.** Fixed end to end: `SessionJoinException` carries a `JoinFailureReason`
  (`not-found` / `full`), `QuizHub.JoinSession` rethrows it as `HubException`, and the client
  unwraps SignalR's prefix instead of overwriting the message.
  _Same change:_ a mistyped code no longer strands the player on the lobby route. `CheckSession`
  lets `JoinLobbyDialog` verify before navigating, and the lobby page's `JoinForm` fallback — which
  a stale invite link still reaches — leads with the reason and a way back to the menu instead of
  presenting a second, bare code form. `Groups.AddToGroupAsync` also moved after the participant
  add, so a rejected joiner no longer stays subscribed to the group.
  → `OxygenBackend/QuizAPI/Hubs/QuizHub.cs`, `.../InMemoryQuizSessionManager.cs`,
  `src/context/multiplayer-context.tsx`, `src/pages/Quiz/Multiplayer/components/join-lobby-dialog.tsx`,
  `.../components/lobby/join-form.tsx`, [`multiplayer-join.md`](../quiz/multiplayer-join.md)
- ~~**P2 — Host cannot start another match after the first one ends.**~~ **Fixed (2026-07-31).**
  `MultiplayerSession.QuizState` only ever moved forward (`Lobby → … → QuizEnded`) and nothing put
  it back, so `StartMatchAsync`'s `!= QuizState.Lobby` guard rejected every match after the first —
  one game per lobby, forever. Added `IMatchOrchestrator.ResetToLobbyAsync`, which returns the
  session to `Lobby` and drops the finished match's runtime state (questions, scores, round
  answers) while keeping `SelectedQuiz` so a rematch is one click. It runs from `RunMatchAsync`'s
  **`finally`**, so a match that crashes or is cancelled mid-question also releases the lobby
  instead of stranding it in `QuestionActive`. The "already started" guard is now **loop liveness**
  (`MatchCts != null`) rather than the phase enum — using a forward-only phase as a mutex was the
  root mistake. Ready flags are cleared on reset (broadcast as `PlayerReadyChanged`) so a rematch
  needs a fresh opt-in. No frontend change was needed. See
  [`multiplayer.md`](../quiz/multiplayer.md#3-session-lifecycle).
  → `OxygenBackend/QuizAPI/Services/QuizSessionServices/MatchOrchestrator.cs`, `IMatchOrchestrator.cs`

## AI quiz creation (2026-07-17 — see docs/quiz/ai-quiz-architecture.md)

- ~~**P2 — Orphan questions if quiz-create fails (AI flow).**~~ **Fixed (2026-07-17).**
  The AI import used to create each question with its own committed request, then create
  the quiz separately — so a failure after the questions were created left Private,
  quiz-less "orphan" rows. Added a transactional `POST /api/quiz/ai-import` that creates
  the questions, the quiz, and the join rows in a **single** transaction (reusing the
  `BeginTransactionAsync` pattern already in `CreateQuizAsync`), so a failure rolls back
  everything. The wizard now calls this one endpoint instead of the per-question loop.
  → `QuizService.CreateAiQuizAsync`, `DTOs/Quiz/AiQuizImportCM.cs`,
  `QuizzesController` (`ai-import`), `src/pages/Dashboard/Pages/Quiz/api/create-ai-quiz.ts`
- ~~**P3 — Manual flow silently orphaned questions on quiz-create failure.**~~
  **Improved (2026-07-17).** The manual builder still creates questions first (this is
  _intentional_ — a user's hand-authored questions are worth keeping if the quiz save
  fails, and can be reused). The only defect was that the outcome was silent. On failure
  after questions were created, the user is now told their questions were saved to their
  bank and can be reused, instead of a generic error.
  → `src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/create-quiz.tsx`
  _Revisited (2026-07-31):_ the message covers a failure of the **quiz** call only. A failure
  inside the question loop itself is still silent — see the P2 immediately below.
- **P2 — Partial failure inside the manual question loop leaves untracked orphans.**
  `handleQuizSubmit` fires the new questions through `Promise.all`. That rejects on the **first**
  rejection, but the other in-flight POSTs are not cancelled and keep committing — so a failure on
  question 3 of 20 can leave anywhere from 0 to 19 orphan questions, with no record of which, no
  cleanup, and a generic "Failed to create quiz" from the outer `catch`. The "your questions were
  saved" message does **not** fire here, because that branch only runs when the quiz call fails.
  Distinct from the intentional non-atomicity above: that one is a considered trade-off, this is
  an unhandled case.
  _Newly reachable:_ the "category/language can't be Unspecified" rule (2026-07-31) means a quiz
  with an Unspecified category now fails **every** question POST at once, turning the most likely
  mistake into a partial-failure storm.
  _Half fixed (2026-09-10):_ the pre-flight check below now exists. `handleQuizSubmit` refuses an
  Unspecified category or language before it writes anything, so the likeliest cause of a mass
  failure no longer reaches the loop — and the AI path that was seeding that value has been closed
  at the source (see [`../adr/0007-a-forbidden-lookup-is-never-offered.md`](../adr/0007-a-forbidden-lookup-is-never-offered.md)).
  The `Promise.all` defect itself is untouched: any *other* per-question failure — a rejected
  image, a 500, a dropped connection on question 3 of 20 — still orphans the rest.
  _How to fix (cheap, frontend-only):_ swap `Promise.all` for `Promise.allSettled`; if any question
  failed, stop **before** creating the quiz and report which ones rather than proceeding. (The
  pre-flight half of this suggestion is done; this is the remaining half.)
  → `src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/create-quiz.tsx` (`handleQuizSubmit`)
- **P3 — Manual quiz create is N+1 requests across two transactions.** A 20-question quiz is 21
  requests: 20 concurrent question POSTs to the shared per-type endpoints, then one quiz POST.
  The two halves are in different transactions, which is what makes the orphan cases above
  possible at all, and the request count scales with quiz size.
  _How to fix:_ generalise the **existing** atomic AI path rather than inventing anything — the
  transactional `POST /api/quiz/ai-import` already creates a quiz, its new questions and the join
  rows in one transaction, and already handles the mixed "new questions inline, existing ones by
  id" case the manual builder needs. Widen its contract (it isn't AI-specific), move
  category/language inheritance into the service beside the check already there, and point
  `handleQuizSubmit`'s non-AI branch at it. Requires deciding explicitly what happens to authored
  questions on failure — atomic means rolled back, which contradicts today's "we saved your
  questions" behaviour, so either accept that or make saving-to-bank a deliberate affordance.
  Care needed around edit mode's versioning rules and image association.
  Full write-up: [`proposals/quiz-creation-atomicity.md`](../proposals/quiz-creation-atomicity.md).
  → `QuizService.CreateAiQuizAsync`, `QuizzesController` (`ai-import`),
  `src/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/create-quiz.tsx`
- **P3 — Adding a new question type is shotgun surgery.** A 4th question type touches
  ~8 files (`types.ts`, `constants.ts`, the quiz context's `getValidationSchema`, three
  create mutations, the display cards, plus the AI feature's `prompt.ts` + `parse-ai-output.ts`),
  and mirror work on the backend (`QuestionDTOs.cs`, `EntityMappers.cs`, `QuestionService`,
  DbSets). This is a _pre-existing_ coupling the AI feature widened by two files. Not worth
  fixing at the current type count, but the target shape is documented for when it is:
  a per-type **registry** so a new type is one module. See
  [`ai-quiz-architecture.md`](../quiz/ai-quiz-architecture.md) §12.
- ~~**P2 — The LLM chooses `allowPartialMatch`, with no guidance and no review prompt.**~~
  **Fixed (2026-07-31).** `prompt.ts` asked the model for `"allowPartialMatch": boolean` on every
  TypeTheAnswer question and `parse-ai-output.ts` passed it through unchanged. Unlike
  `isCaseSensitive`, which the prompt annotates "almost always false", there was **no rule telling
  the model when partial matching is appropriate** — so the choice was arbitrary. Harmless while the
  flag was inert; once it started grading (same day), an unguided `true` on a short answer silently
  produced a question a player could pass by typing a sentence containing the word, with nothing in
  the review step drawing attention to it.
  Fixed by removing the field from the prompt and hard-coding `allowPartialMatch: false` in the
  parser. `.passthrough()` means a model that emits it anyway isn't an error — the value is ignored.
  The author opts in during review, where they can see the answer it applies to. `isCaseSensitive`
  is deliberately still model-chosen: it's a property of the content, the prompt gives it a default,
  and getting it wrong makes a question *harder* to guess, not easier.
  → `src/pages/Dashboard/Pages/Quiz/components/AI-Quiz/prompt.ts`, `parse-ai-output.ts`,
  [`typed-answer-matching.md`](../quiz/typed-answer-matching.md)
- ~~**P3 — Prompt logic will duplicate in C# at Phase 2.**~~ **Now real — tracked below.**
  It happened: `AiPromptBuilder.cs` landed alongside `prompt.ts` in slice 2.0. See
  "Prompt now exists in two languages" under *AI quiz generation* below.
- **P3 — AI parser restates some validation rules.** `parse-ai-output.ts` re-encodes a few
  rules already in the `create*QuestionInputSchema` Zod schemas (kept separate on purpose —
  builder vs API shapes differ, e.g. `acceptableAnswers`). Track as drift risk; unify only
  where shapes align.

## AI quiz generation — Phase 2 (2026-08-09 — see docs/quiz/ai-quiz-generation-flow.md)

- **P2 — Source mode has never been measured (§9.16).** Built and closed: no vendor entry sets
  `AllowsSourceMode`. Before one does, add source topics to `eval/` and run them against that
  model — the decision should rest on a number, as Topic mode's did.
- **P3 — The own-AI path has no material mode (§9.17).** Topic-only today; the prompt already
  supports `sourceText`.

- ~~**P2 — Grounding has no wizard UI (flow doc §9.18).**~~ **Done 2026-10-29.** Grounding is
  complete and switched off; turning it on is `Ai:Source:Enabled`.
- ~~**P2 — Grounding has no safe way to pick a source yet.**~~ **Addressed 2026-10-29** by title
  matching (flow doc §2e); the original finding, kept for the record: Phase 2b assumes "the first
  non-disambiguation hit" is the right Wikipedia article. Measured 2026-10-28, it is the wrong
  article in 3 of 5 English cases (`Human respiratory system` → *Human body*), and Albanian
  coverage is uneven enough that `Historia e Kosovës` is a 276-word stub — short enough to look
  grounded and too short to carry ten questions. Disambiguation itself *is* reliably detectable
  (`ppprop=disambiguation`); choosing between real articles is not. Proposed gates, source tiers
  and rejected alternatives:
  [`proposals/topic-disambiguation-and-source-tiers.md`](../proposals/topic-disambiguation-and-source-tiers.md).
- **P2 — Broad topics are unmeasured on the real model (flow doc §2f, ADR 0045).** Built
  2026-11-12 with unit tests only: nothing has shown how DeepSeek sorts topics into one subject or
  many, whether its article titles resolve, or whether the questions spread across the articles.
  _Before trusting it:_ run the eval's `en-07`, `en-08` and `sq-07`, and check that the older
  topics are still planned as single subjects ("World War II in the Balkans" is the borderline
  one). Switch: `Ai:Source:Broad:Enabled`.
- **P2 — Asking about unfinished topics is unmeasured on the real model (flow doc §2g, ADR 0054).**
  Built 2026-12-21 with unit tests only. The risk is a question about a topic that was fine.
  _Before trusting it:_ run the eval, whose topics are all complete (a `topic` entry under *asked* is a
  false alarm), and try a few cut-off ones in both languages. Switch: `Ai:Source:Broad:AskWhenUnclear`.
- **P3 — The topic plan ignores the author's extra instructions.** "General knowledge — only
  Europe" plans for general knowledge; the instruction still reaches the quiz prompt, which can
  only use the articles it was given. Pass it to `TopicPlanner` (and into its cache key).
- **P3 — A broad quiz's questions don't say which article they came from.** The review lists the
  articles once. Asking for a source marker per question and showing it on the row would let the
  author check a question against its article in one click.
- **P3 — No source beyond Wikipedia and Microsoft Learn for topics they cover badly** (recent
  events, niche subjects). A search-then-quote tier — our code searches and fetches, the model
  still only reads what it is handed — is the shape that keeps the quote check; ADR 0045 records
  why a model-driven web search was not chosen.
- **P3 — Fact quizzes: the Albanian forms were written without a native speaker's review.** The
  genitive and definite forms in `capitals-of-europe.json` (`forms`) were drafted on 2026-11-01;
  the less certain ones are *Moldavisë/Moldavia* (Wikidata says *Molldavi*), *Kopenhaga*,
  *Nikozia*, *Irlandës*, *Bosnjës dhe Hercegovinës*. Review once, then this goes.
- **P3 — Wikimedia rate-limits shared addresses.** From a cloud sandbox, Wikipedia and the
  Wikidata API both answered 429 after a handful of requests (2026-10-30, 2026-11-05). Production
  sends a descriptive User-Agent from its own address at a few requests per generation, well
  under the published limits — but if it ever happens there, grounding reports Wikipedia as down
  and asks, and the Wikidata facts are left out silently. A Wikimedia API token raises the limits
  if it's needed.
- **P3 — Fact quizzes: typed answers accept only Wikidata's aliases.** Kyiv's English aliases
  include *Kiyev* and *Kiovia* but not *Kiev*, so a player typing the common spelling is marked
  wrong; Malta's Albanian aliases include *Kryeqyteti i maltes*. A per-pack alias override (like
  `labelOverrides`) is the fix when the review of a pack finds one.
- **P3 — A clear but general article beats a better page offered as a question (ADR 0038).**
  "Entity Framework Core migrations" is written from Wikipedia's *Entity Framework*: two of four
  topic words, all of the title's — clear by the rule — while Learn's *Migrations Overview* (the
  right page) only matches through its address and is offered as a question that never gets
  asked. Coverage ½ is what lets a title answer half a topic; raising it would also stop some
  good matches. Measure on the eval before changing it.
- **P3 — `TitleMatch` counts a title word twice when two of them match one topic word.**
  "About branches and branch policies" scores two shared words with "Git branching" (both
  *branches* and *branch* match *branching*), so its coverage can pass 1. Harmless so far — it
  only re-orders a question — but the overlap should count topic words, not title words.

Found while building slice 2.0 (topic + source-text generation via DeepSeek, server-side).
The live register with full reasoning is
[`ai-quiz-generation-flow.md`](../quiz/ai-quiz-generation-flow.md) §9 — this section is the
index. **The feature is off by default (`Ai:Enabled=false`), so none of these can bite
production until it's switched on** — with one historical exception, the former P1 below, which
turned out not to be an AI issue at all and was therefore never covered by that kill switch.
Worth remembering as a reasoning failure: "the feature is off" only protects you from bugs that
are actually *in* the feature.

- ~~**P1 — An AI-generated quiz can be unplayable: `next-question` 500s.**~~ **Fixed
  (2026-08-19), and it was misdiagnosed here — it was never an AI bug.** Moved to
  [`quiz/quiz-visibility.md`](../quiz/quiz-visibility.md), "Questions inside a quiz you may
  play", which is now its permanent home.

  The entry said the 500 hit "guests and therefore presumably for everyone". That presumption
  was the whole error: the quiz played fine signed in, and **only** broke for anonymous
  visitors. Rule 4 of the `QuestionBase` global query filter — "the question is in a quiz you
  can see" — opened with `_current.UserId != null &&` wrapping *both* halves of its OR, so a
  guest failed the clause before `Status == Public` was ever evaluated. Questions authored in a
  quiz are `Private` (both the AI import and the manual builder), so rule 3 didn't save it
  either, and the question was filtered out.

  The earlier narrowing was right about *where* and wrong about *why*: the `QuizQuestion` join
  row has no filter, so `FirstAsync(Include(Question))` returned a row with `Question` null —
  query filters apply to included navigations — and `ToCurrentQuestionDto` threw a
  `NullReferenceException` on `qq.Question.Text`. Quizzes 25–31 worked because their questions
  aren't `Private`.

  **Scope was underestimated too.** This was never limited to AI quizzes or to `Ai:Enabled` —
  *every* public quiz built from newly-authored questions, manual included, was unplayable
  logged out. Two follow-ups landed with the fix: that catch now logs the exception type as
  structured data (the flat message is most of why this cost weeks), and
  `QuizAPI.Tests/Visibility/QuestionVisibilityFilterTests.cs` covers the guest case plus the
  inverse, that a Private question in a Draft quiz stays hidden.
  → `OxygenBackend/QuizAPI/Data/ApplicationDbContext.cs` (the `QuestionBase` filter),
  `Controllers/Quizzes/Services/QuizSessionServices/QuizSessionService.cs`
- ~~**P2 — EF migration for `AiGenerationUsages` is not generated.**~~ **Fixed (2026-08-09).**
  `dotnet ef migrations add AddAiGenerationUsage` — it applies on boot. The first attempt
  failed to build on an unrelated mistake worth remembering: `AiPromptBuilder.cs` imported
  `QuizAPI.Models.Questions`, which doesn't exist. `QuestionType` is declared in plain
  `QuizAPI.Models` even though the file sits under `Models/Questions/` — the namespace does
  not follow the folder there, unlike `Models/Quiz/`.
  → `OxygenBackend/QuizAPI/Models/Ai/AiGenerationUsage.cs`, `Services/Ai/AiPromptBuilder.cs`
- ~~**P2 — Prompt now exists in two languages.**~~ **Fixed (2026-08-09).** Slice 2.1 shipped
  with the frontend rather than after it: `buildPrompt` is gone from `prompt.ts` and the copy
  button fetches `POST /api/quiz/ai-prompt`, so `AiPromptBuilder.cs` is the only prompt in the
  codebase and the two paths cannot diverge. `prompt.ts` keeps only the numeric limits the UI
  clamps against.
  → `OxygenBackend/QuizAPI/Services/Ai/AiPromptBuilder.cs`,
  `src/pages/Dashboard/Pages/Quiz/components/AI-Quiz/prompt.ts`
- **P2 — Quota concurrency can't be proven by the current test project.** `TryReserveAsync`
  closes a real check-then-act race with a Postgres transaction-scoped advisory lock
  (`pg_advisory_xact_lock`), which is a **no-op on every other provider**. `QuizAPI.Tests`
  uses EF InMemory — no transactions, no advisory locks — so a concurrency test written
  there would go green while proving nothing, which is worse than having no test. _Fix:_
  run "ten parallel reserves against a cap of five commit exactly five" against a real
  Postgres (Testcontainers, or a dedicated test database) before trusting the cap.
  → `OxygenBackend/QuizAPI/Repositories/AiGenerationUsageRepository.cs`,
  `Services/Ai/AiQuotaService.cs`
- ~~**P2 — Rate limiting partitions by IP; quota partitions by user.**~~ **Fixed (2026-08-09).**
  The `ai` policy now partitions on the authenticated user id (prefixed `user:`), falling back
  to `ip:` for anonymous callers, so a classroom, library or office behind one NAT no longer
  shares the 6/min burst window. This is only safe because the endpoint is `[Authorize]` — the
  id comes from a signed token, so a caller can't mint fresh partitions. **Don't copy the
  pattern to `auth` or `guest`:** on an anonymous endpoint the IP is the only unforgeable key,
  which is why those two stay as they are.
  → `OxygenBackend/QuizAPI/Middleware/RateLimitingExtensions.cs`
- **P3 — A committed generation whose response never arrives is still charged.** If the
  connection drops after `CommitAsync` but before the browser has the payload, the user
  spent a slot on a quiz they never saw, and a retry costs another. _Fix:_ response caching
  keyed on the `RequestHash` already stored on the usage row (plan §9.5) makes the retry
  free and idempotent. → `Services/Ai/AiGenerationService.cs`, `AiQuotaService.CommitAsync`
- **P3 — `SaveChangesAsync` inside the quota transaction flushes the whole change tracker.**
  Safe today: generation runs in its own request scope and touches nothing else. It stops
  being safe the moment generation is called from inside a larger unit of work, and it
  would fail quietly — by committing someone else's half-finished writes. _Fix when it
  matters:_ revisit before moving generation into another service.
  → `OxygenBackend/QuizAPI/Services/Ai/AiQuotaService.cs`
- **P3 — Quota window is the UTC day.** A user in UTC+13 sees their daily allowance reset
  mid-afternoon. Deliberate: a client-supplied timezone is a quota reset the client can ask
  for. _Fix if anyone complains:_ a rolling 24-hour window, not a client offset.
  → `AiQuotaService.WindowStart`
- ~~**P3 — `GET /api/quiz/ai-quota` reports the kill switch but not the spend cap.**~~
  **Fixed (2026-08-13).** `enabled` now means "would a generation be attempted at all": the
  endpoint calls `IAiGenerationService.IsAvailableAsync`, which is
  `Ai:Enabled && !IsOverBudgetAsync`. The server-side option beat the client-side one because
  hiding the button only after the first `FeatureDisabled` makes every user pay a click to
  discover the outage, and forgets on reload. The frontend needed no change — `generationBlocked`
  in the wizard already keyed off `quota.enabled === false`. Worth knowing when you next touch
  the gates: `IsAvailableAsync` must stay exactly the conditions that make `GenerateAsync`
  return `FeatureDisabled`, so both of those gates now carry a comment pointing at it.
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/AiQuizController.cs`,
  `Services/Ai/AiGenerationService.cs`
- ~~**P3 — `POST /ai-prompt` shares the `ai` rate-limit policy with generation.**~~
  **Fixed (2026-08-09).** It became real as soon as the frontend landed — the wizard calls
  `ai-quota` on mount and `ai-prompt` on every copy, so a page load plus two copies would
  have spent half of generation's 6/min budget, throttling the fallback along with the thing
  it's a fallback for. The policy now sits on the `ai-generate` action, not the controller.
  → `Controllers/Quizzes/AiQuizController.cs`
- **P3 — `QuestionsReturned` counts array elements, not usable questions.** The browser
  parser may drop several of them, so the quality metric on every usage row is optimistic.
  _Fix:_ have the client report back what survived parsing, or treat the number as an upper
  bound and don't tune the prompt on it. → `Models/Ai/AiGenerationUsage.cs`
- **P3 — One retry costs two provider calls but only one quota slot.** Deliberate — the user
  shouldn't pay for the model failing to follow instructions — but a bad-output streak
  roughly doubles cost per successful quiz. `EstimatedCostUsd` sums both attempts, so the
  budget cap still sees the truth. Watch the ratio of `Released`-with-`ModelOutputInvalid`
  rows to `Succeeded` ones. → `AiGenerationService.CallWithOneRetryAsync`
- **P3 — Cost estimates are flat; DeepSeek's pricing stopped being.** *(Was P3 "announced
  multiplier", raised to P2 when it took effect on **2026-08-16**, lowered back to P3 on
  **2026-08-31**: the configured vendor is now Groq, whose rates are flat, so this describes a
  vendor nothing selects. It is dormant, not fixed — selecting `deepseek` from the `Ai:Vendors`
  catalogue brings it straight back, which is exactly the trap a catalogue entry makes easy to
  fall into. Read this before selecting it. The entry's own last suggestion — "a flat-rate vendor
  removes the question entirely" — is what happened.)* V4-Flash is
  now **$0.22 / $0.66 per 1M off-peak** and **double that during 01:00–04:00 and 06:00–10:00
  UTC**. Two things were wrong and one is fixed: the configured constants were $0.14 / $0.28,
  two versions stale, **corrected 2026-08-22**; the flat model still can't express peak hours, so
  a peak generation is recorded at half its cost. That matters beyond reporting — `DailyBudgetUsd`
  and `MonthlyBudgetUsd` are enforced against the estimate, so an under-estimate loosens both caps
  by the same factor. Seven of twenty-four hours are peak, so realistic exposure is well under 2×.
  _Fix:_ branch on the UTC hour in `EstimateCost`, or halve both caps and accept them being tight
  off-peak. A flat-rate vendor removes the question entirely. Full reasoning in
  [`ai-quiz-generation-flow.md`](../quiz/ai-quiz-generation-flow.md) §9.14.
  → `OxygenBackend/QuizAPI/Services/Ai/AiQuotaService.EstimateCost`,
  `Services/Ai/AiOptions.cs`, `appsettings.json`

- ~~**P2 — The cost constants can belong to a different vendor than `Ai:BaseUrl`, and nothing
  notices.**~~ **Fixed (2026-08-31)** — by the second option below, the one this entry proposed.
  The five values are now one named `Ai:Vendors` entry selected by a single `Ai:Vendor`, so they
  cannot be set apart; a zero cost rate is refused at startup rather than defaulted; and the
  duplicate vendor block left `appsettings.Development.json` entirely, so the convention no longer
  has to hold. Overriding the flat keys individually still works for back-compatibility and warns.
  See [`../adr/0004-ai-misconfiguration-disables-the-feature.md`](../adr/0004-ai-misconfiguration-disables-the-feature.md).
  The original report follows. Not hypothetical: development ran against Groq (`openai/gpt-oss-120b`) for days
  while `InputCostPerMillionUsd` / `OutputCostPerMillionUsd` still held DeepSeek's
  $0.22 / $0.66, because `BaseUrl` and `Model` had been overridden in user-secrets and the two
  cost values had not. Every `AiGenerationUsages` row in that window is priced wrong, and since
  `DailyBudgetUsd` and `MonthlyBudgetUsd` are enforced against the estimate, both caps were off
  by the same factor. Found 2026-08-26; the dev values are now Groq's $0.15 / $0.60 and the
  whole vendor block lives together in `appsettings.Development.json` rather than half in
  user-secrets. That is a convention, not a mechanism — the next override puts it right back.
  _Fix:_ a startup check pairing the `BaseUrl` host against the configured rates, or a single
  `Ai:Vendor` value that supplies BaseUrl, Model, rates and `ReasoningEffort` as one unit.
  → `Services/Ai/AiOptions.cs`, `appsettings.Development.json`, `Program.cs`

- **P3 — `MaxOutputTokens` can exceed a free tier's whole per-minute allowance.** Vendors reserve
  `max_tokens` against the rate limit before generating, so an 8,000 setting plus a ~900-token
  prompt is refused outright on Groq's free 8,000 TPM ceiling — permanently, since one request is
  over budget on its own. Hit on 2026-08-22 and diagnosed from the 413 body. Handled rather than
  fixed: the provider now classifies an upstream rate limit (429, **or Groq's 413 +
  `rate_limit_exceeded`**) and returns advice the user can act on instead of the generic outage
  line. _The setting itself is per-vendor and can only be got right at config time_ — the rule is
  in `AiOptions.MaxOutputTokens` and
  [`ai-quiz-generation-flow.md`](../quiz/ai-quiz-generation-flow.md) §2b.
  **Update 2026-08-31:** the default is now **4,000**, which fits an 8,000 TPM tier and still
  covers a 15-question quiz — the app's own maximum — so the shipped configuration no longer
  trips this. It stayed at 8,000 for so long because development overrode it in **user-secrets**,
  so the only environment anyone exercised was the one environment the default did not reach;
  production would have hit it on the first generation. Worth remembering as its own lesson: a
  non-secret in the secrets layer hides a broken default rather than fixing it. The underlying
  point stands — a vendor entry with a tighter TPM needs this lowered again, and nothing checks.
  → `OxygenBackend/QuizAPI/Services/Ai/OpenAiCompatibleQuizAiProvider.cs`,
  `Services/Ai/AiOptions.cs`

- **P3 — A quiz doesn't record which model wrote it.** The usage row carries the model
  (`AiGenerationUsage.Model`) and the wizard now names the model *currently* configured, but a
  saved quiz has no link back to the generation that produced it — `ai-import` creates it like any
  other quiz. So after a model or vendor change, "which one wrote this quiz?" is unanswerable.
  _Fix if it ever matters for support rather than curiosity:_ a column on `Quiz` plus a migration.
  Deliberately out of scope for the 2026-08-22 provider rename.
  → `OxygenBackend/QuizAPI/Models/Ai/AiGenerationUsage.cs`,
  `Controllers/Quizzes/Services/QuizServices/QuizService.cs`
- **P3 — No per-question progress during a generation.** The wait itself is no longer blind or
  bound to the request: since 2026-11-14 a generation is a background job with real stages and
  a notification (docs/quiz/ai-quiz-generation-flow.md §3c), so Cloudflare's 100s proxy timeout
  no longer applies to it. What remains of slice 2.2 is streaming the questions as they are
  written. → docs/quiz/ai-quiz-generation-plan.md §6.2
- **P2 — Background generation has not been tried in a browser (2026-11-14).** The server side
  was run end to end (PostgreSQL, fake provider: start, poll, notify, collect, and the migration
  `AiGenerationJobsAndNotificationLink` applied to an empty database). The wizard's side has
  unit tests only: the progress card, *Keep browsing*, the notification's toast and link, and
  rejoining a job on reopening the wizard all need a pass by hand, and with the real model.
- **P3 — A restart loses generations in flight.** The job queue is in the API process (ADR
  0046). An interrupted job ends as a readable failure and its quota slot is released, but the
  author has to press Generate again. Move the queue out of process before running a second
  instance.
- **P3 — A job picked up on another device arrives without its form.** The same for one opened
  from *Recent generations* (2026-12-10). The questions are
  delivered, but the topic and options live in the first browser's draft; answering a question
  from grounding there would send an empty topic. Return the job's request with it, or refuse
  to rejoin a `NeedsChoice` job whose draft is missing.
- **P3 — A generation can't be cancelled.** Leaving doesn't stop it and nothing else does.

## Auth enhancements

Detailed in [authentication.md](../auth/authentication.md) "Recommended improvements":
refresh-token reuse detection, "log out everywhere", a stale-token cleanup job,
and tightening `ClockSkew`. All **P3**.

## Quiz editing (2026-07-02 — see docs/quiz/quiz-editing.md)

- ~~**P3 — Editing a saved question as a copy leaves the original behind.**~~ **Fixed
  (2026-10-21, ADR 0031).** Your own question that no other quiz uses and nobody has answered is
  now edited in place; only the rest are copied.
- **P2 — The Questions page edits a played question in place (found 2026-10-21).** The builder
  refuses this (ADR 0031), but `PUT /api/questions/{type}/{id}` from the Questions page doesn't: a
  question players have answered can be reworded or have its correct option changed, and their
  results then show the new version. Removing an option an answer points at goes through
  `SyncAnswerOptionsAsync`'s delete. Fix: refuse (or copy-on-write) a played question's content
  edit there too, or version question content the way quiz membership is versioned.
- **P3 — Quiz delete still checks the role, not `quiz:delete:any` (2026-10-21).** Update, status and
  board saves moved to `quiz:update:any`; `DeleteQuizAsync` still takes `_currentUser.IsAdmin`. Same
  people today (Admin and SuperAdmin both hold the permission), so it only matters once someone edits
  Admin's permissions. See docs/auth/user-role-management.md §1.1.
- ~~**P1 — Editing a played quiz threw an FK violation / edits leaked into live games.**~~
  **Fixed (2026-07-02).** `UpdateQuizAsync` used to delete every `QuizQuestion` row and
  re-insert — but `UserAnswer.QuizQuestionId` / `QuizSession.CurrentQuizQuestionId` FK
  those rows with `Restrict`, so any quiz that had ever been played could not be edited
  at all; and sessions re-read the question list live, so an edit changed an in-flight
  player's game. Replaced with copy-on-write version ranges on `QuizQuestion` plus a
  `QuizVersion` pin on `QuizSession`. Full design in `docs/quiz/quiz-editing.md`.
  → `QuizService.UpdateQuizAsync`, `QuizQuestionVersioning`, `QuizSessionService`

- ~~**P2 — Migration not yet generated.**~~ **Fixed (2026-07-02).** Ran
  `dotnet ef migrations add QuizEditingVersioning` and `update-database` against
  the dev database — `QuizSessions.QuizVersion` backfilled from each quiz's
  current `Version`, `QuizQuestions.CreatedInVersion` backfilled from the
  column default (0) to 1. Migration applied cleanly, no errors.
  → `OxygenBackend/QuizAPI/Migrations/20260702170817_QuizEditingVersioning.cs`

- **P3 — Question _content_ is not versioned.** Session pinning freezes a quiz's
  question line-up, order, points and time limits — but `QuestionBase` rows (text,
  answer options, correct answers) are shared across quizzes and unversioned. Editing a
  question's content through the question editor still leaks into in-flight sessions
  and rewrites history's view of what was asked. Fine for typo fixes; wrong if the
  correct answer changes mid-game. Would need content snapshots (or blocking content
  edits for questions in active sessions) — decide before it matters.

- **P3 — Retired join rows keep granting question visibility.** The `QuestionBase`
  discovery filter's "in a quiz you can see" clause doesn't distinguish live from
  retired `QuizQuestion` rows. Deliberate for now: sessions pinned to old versions and
  answer-history reads must still load those questions. Side effect: a private question
  removed from a public quiz remains discoverable through that old membership.

- **P3 — Publish/Unpublish button on the quiz detail page is still disabled**
  ("Feature not implemented") even though `PATCH /api/quiz/{id}/status` exists and the
  edit form can change status. Wire it to the endpoint when in the area.
  → `src/pages/Dashboard/Pages/Quiz/Quiz.tsx`

---

## Responsive / layout shell (2026-08-23 — see docs/RESPONSIVE.md)

Found while measuring why the AI quiz wizard overflows a 730px-tall laptop viewport.
The wizard itself follows `RESPONSIVE.md` closely; **the dashboard shell it renders
inside follows none of it**, because `layouts/dashboard-layout.tsx` predates the July
2026 overhaul and was never audited against it. Two of the four defects were fixed in
the wizard pass (header sizing, `main` padding); these two were deliberately deferred
because they touch every dashboard route and need their own testing.

- **P2 — `scrollAppToTop()` / `getAppScrollContainer()` are dead on every dashboard
  route.** `DashboardLayout` scrolls inside `<main className="flex-1 overflow-y-auto">`
  and never sets `APP_SCROLL_CONTAINER_ID`, so `document.getElementById(...)` returns
  `null` and both helpers silently no-op. This is the same class of bug the July 2026
  overhaul fixed in `HomeLayout` (the header's hide-on-scroll listener was bound to
  `window` and never fired) — reintroduced in the shell that overhaul didn't cover.
  Anything that wants to scroll a dashboard page to the top today does nothing.
  → `src/layouts/dashboard-layout.tsx`, `src/lib/app-scroll.ts`

- **P3 — `DashboardLayout` uses `h-screen` and no `.app-shell-viewport`.** Both
  branches (full-width and with-nav) root on `text-foreground h-screen flex flex-col`.
  `RESPONSIVE.md` checklist item 1 forbids `h-screen` outright: it resolves against the
  *largest* viewport on mobile, so the bottom of a dashboard page can sit behind browser
  chrome. The shell also skips `100dvh`, the safe-area side padding, and the
  `--header-height` padding contract that `HomeLayout` provides.
  → `src/layouts/dashboard-layout.tsx`

**Fix them together, not with a feature.** Moving the dashboard onto
`.app-shell-viewport` changes which element scrolls on every dashboard page, so it wants
its own change and its own pass over the dashboard routes — shipping it inside a form
redesign means a scroll regression could have come from either.

---

## Category colour palettes (2026-08-23)

- **P3 — `Category.gradient` is stored, editable and filterable, but never rendered.**
  The flag round-trips through `create-question-category` / `update-question-category`, and
  `category-filters.tsx` offers a tri-state **Gradient: Yes / No / Any** filter over it. The
  only component that reads it and paints something different is `common/ColouredCard.tsx`
  (`gradient && colors.length > 1` → a `linear-gradient`), and **`ColouredCard` has no call
  sites anywhere in `src/`.**

  So this is worse than an unused column: an admin can filter the category list by a
  distinction that has no visual effect, and can toggle a switch that changes nothing. Either
  the quiz card should honour it, or the flag, its filter and its form control should go
  together.

  Decide before building on it — the AI palette proposer (an **admin, create-category-form**
  feature; nothing to do with AI quiz generation) deliberately leaves `gradient` alone and lets
  the form's default stand, precisely because nobody can currently say what it should mean.
  → `src/common/ColouredCard.tsx`, `src/pages/Dashboard/Pages/Question/Entities/Categories/Components/category-filters.tsx`

---

## Single-quiz analytics page (2026-09-11 — see docs/quiz/quiz-analytics-page.md)

- ~~**P2 — Attempts-over-time is bucketed by the *server's* UTC day.**~~ **Fixed (2026-09-12).**
  The client now sends its IANA zone (with a UTC-offset fallback) on the analytics request and
  `ReportService` shifts each `StartTime` into it before truncating, so an attempt is counted on
  the day its player experienced. The bucket key serializes without a `Z` so the browser reads it
  as a local wall-clock date. Date-range boundaries anchor in the same zone. See
  [`../quiz/quiz-analytics-page.md`](../quiz/quiz-analytics-page.md).

  **One thing to watch in production:** the IANA path needs `tzdata` in the API image. If it is
  missing, the log carries *"Unknown time zone '…' — is tzdata present in the image?"* and the
  offset fallback takes over — correct except across a DST boundary. Worth grepping for once
  after the first deploy. The decision, and the three clocks it chose between, are in
  [`../adr/0017-attempts-are-bucketed-in-the-viewers-timezone.md`](../adr/0017-attempts-are-bucketed-in-the-viewers-timezone.md).
  → `OxygenBackend/QuizAPI/Services/StatisticsExport/StatisticsService.cs`,
    `src/pages/Dashboard/Pages/Quiz/api/get-quiz-analytics.ts`

- **P3 — An answer can sit `Pending` forever, and nothing surfaces it to an operator.**
  On a quiz with `ShowFeedbackImmediately = false`, answers are persisted `Pending` and graded by
  a Hangfire job. **Nothing grades them at quiz end** — `CompleteSessionAsync` and the
  auto-complete in `SubmitAnswerService` only set the flags, and `/results` merely *waits* up to
  30s for the jobs to land before returning whatever state exists. Grading happens in
  `ProcessAnswerGradingAsync` or not at all.

  It normally lands within seconds. Three paths strand it permanently:
  1. ~~`ProcessAnswerGradingAsync` **returned** instead of throwing when the row could not be
     read, under a comment reading "Let Hangfire retry the entire job" — a job that returns
     normally is recorded **Succeeded** and never retried, so it did the exact opposite.~~
     **Fixed (2026-09-12):** it now distinguishes a genuinely deleted row (routine on the guest
     path, where answers are deleted on results view) from one it merely failed to read, and
     throws on the latter so the three `[AutomaticRetry]` attempts actually happen.
  2. `EnqueueAnswerGrading` rethrows and `TryEnqueueBackgroundGrading` catches-and-continues, so
     a failed enqueue leaves a row with no job at all. Deliberate — the answer is already
     committed and failing the submission would be worse — but it leaves no retry.
  3. The three automatic retries are exhausted and the job lands in Hangfire's Failed state.

  Analytics no longer *misreport* any of this: `correctRate` is computed over `gradedCount`, so
  stranded rows can't drag a question toward 0%, and the page shows "Awaiting grading". That is
  a symptom made visible, not the remaining defect closed — there is still no sweep for
  long-`Pending` answers and no alert, so an operator learns about it by opening a quiz page.
  A recurring job re-enqueuing answers `Pending` for more than a few minutes would close it, and
  there is already a `recurringJobs.AddOrUpdate` block in `Program.cs` to hang it off.
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/Services/QuizSessionServices/AnswerGradingService/AnswerGradingService.cs`,
    `.../SubmitAnswerService/SubmitAnswerService.cs`

- **P3 — `GetQuestionAnalyticsAsync` still counts `Pending` answers in its correct-rate
  denominator.** The same bug that was fixed in `GetQuizAnalyticsAsync` above, in the sibling
  report. Left alone on purpose: the statistics-export screen is not shipped
  ([`../quiz/statistics-export.md`](../quiz/statistics-export.md)), `QuestionAnalyticsRow` has no `GradedCount` field
  to expose, and the fix belongs with whatever work makes that screen reachable. Two lines when
  someone is next in that file.
  → `OxygenBackend/QuizAPI/Services/StatisticsExport/StatisticsService.cs`

- ~~**P3 — `AttemptsByDayPoint.Completed` counts abandoned sessions; the headline `Completed`
  does not.**~~ **Fixed (2026-09-12)**, alongside the timezone bucketing in the same method —
  the per-day count is now `IsCompleted && !Abandoned`, matching the headline figure. It had only
  ever been visible on quizzes past the trend threshold, where the chart is drawn.
  → `OxygenBackend/QuizAPI/Services/StatisticsExport/StatisticsService.cs`

- **P3 — `User/Components/stats-cards.tsx` is fake and has no call sites.** Four hard-coded
  literals with invented deltas ("+2.5% from last month") and its data hook commented out. It looks
  like the reusable stat component and isn't — the real one is
  `Quiz/components/quiz-view/stat-tile.tsx`. Delete it before someone extends it.
  → `src/pages/Dashboard/Pages/User/Components/stats-cards.tsx`

---

## Loading states (2026-09-18 — see docs/development/loading-states.md, ADR 0015)

Found while collapsing the double loading screen on quiz completion. The public shell was
fixed; these were left.

- ~~**P2 — Dashboard routes show no loading state at all.**~~ **Fixed 2026-10-21** —
  `DashboardLayout` renders `RouteProgressBar` in both branches, and `PageEnter` fades the new
  page in (loading-states.md §5, motion.md "Page changes"). That the route-level `lazy` never
  fires a Suspense fallback is now the intended shape (loading-states.md §3). Was:
  The dashboard's child routes use
  React Router's own `lazy: async () => ({ Component })` rather than `React.lazy`. That is
  resolved as part of the navigation instead of by a suspending render, so **no Suspense
  fallback ever fires** — the current page simply sits there until the chunk arrives. The two
  Suspense boundaries in `AppRoot.tsx` and `Dashboard.tsx` catch other things, not this.
  `RouteProgressBar` would cover the stall, but it is rendered by `HomeLayout` only;
  `DashboardLayout` does not render it, so the admin side has no navigation feedback of any
  kind. Deferred because it is a change to how ~15 routes are declared, not a fix.
  → `src/routes/Router.tsx`, `src/layouts/dashboard-layout.tsx`
- **P3 — `SplitFlapLoader` has no call sites.** Kept deliberately (ADR 0015 context, and
  `docs/quiz/quiz-playing-architecture.md` § 3b explains why it stopped being the quiz
  loader), storied, and dead. Listed so it is not rediscovered as an oversight.
  → `src/components/ui/split-flap-loader.tsx`
- **P3 — `LoadingWave` has one call site left.** Replaced by `BlobLoader` as the app's loader
  after the landing-page redesign (it no longer fit the look), but still used as a *text* effect:
  the multiplayer game's "Next question coming" line (`MultiplayerGame.tsx`) — a waving sentence,
  not a loader in the sense above. Kept and storied; its `loading-wave` keyframe in `global.css`
  stays with it.
  → `src/components/ui/loading-wave.tsx`

Found 2026-10-30 while fixing the slow quiz catalogue (`/choose-quiz` now follows all of these —
loading-states.md §6, §6.2):

- **P3 — Five list screens swap their results for a loader on every page, filter or search
  change.** No `placeholderData: keepPreviousData`, so each new query key is `isLoading` and the
  results collapse and come back (loading-states.md §6.2). The lobby's quiz picker
  (`quiz-selection-dialog.tsx`), the classroom board picker (`HostSetupPage.tsx`), My Quizzes
  (`UserDashboard/MyQuizzes.tsx`), the admin Quizzes list (`Dashboard/Pages/Quiz/Quizzes.tsx`) and
  the admin Questions tabs (`QuestionsTabContent.tsx`). Each is a one-line query change plus
  dimming the stale results; the admin two also need their skeleton limited to the first load.
- **P3 — `users.loader.tsx` uses `ensureQueryData`.** A failed user-list fetch throws into the
  route's `errorElement` instead of the page's own error state — the thing §6 says a prefetch
  must not do. It also carries two old TODOs (pagination; data visible after sign-out).
  → `src/loaders/users.loader.tsx`
- **P3 — `GET /api/quiz/public` has no client.** The catalogue's loader was its last caller;
  everything now goes through `/quiz/search`. The endpoint and `QuizService.GetPublicQuizzesAsync`
  can go once nothing outside the SPA is found to use it. Its frontend wrapper was deleted.
  → `OxygenBackend/QuizAPI/Controllers/Quizzes/QuizzesController.cs`
- **P3 — Only the catalogue and results routes start their chunk in the loader.** Every other
  public route without a loader still loads `HomeLayout` and its page chunk one after the other
  (route-chunks.ts). Cheap where it matters: a route that gets a loader should get this with it.

## Quiz card (2026-09-18 — see docs/quiz/quiz-card.md)

- **P3 — A creator's name can't be read on touch.** The catalogue card shows the creator as
  `CreatorAvatar`, whose name appears on hover only, so on a phone the card has just the photo or
  initials. The start dialog the card opens writes the name out (since 2026-12-22).
  → `src/pages/Quiz/components/creator-avatar.tsx`
- **P3 — No stories and no tests for the card.** The only visual check is the admin palette
  preview in `color-palette-input.tsx`, which exercises exactly one palette shape. The cases
  that matter are the ones the catalogue will not show on demand — two-colour and five-colour
  palettes, a near-white accent, a one-line title, an unrecognised difficulty. Listed in
  [`../quiz/quiz-card.md`](../quiz/quiz-card.md) § 7.
  → `src/pages/Quiz/components/quiz-card/`

## Landing page & quiz list (2026-09-19 — see docs/home/landing-page.md)

- **P2 — `/choose-quiz` breaks when `GET /questionCategories` fails.** Found while testing
  `?category=`: with the categories endpoint returning 500, the page shows no quizzes at all —
  with or without the param, so it predates it. The quiz grid should not depend on the filter
  panel's lookup data. → `src/pages/Quiz/Quiz-Selection.tsx`

## Associations (2026-09-23 — see docs/quiz/associations.md)

- ~~**P3 — The board builder has no local draft.**~~ **Fixed 2026-10-06.** `AssociationBoardForm`
  autosaves to the `quiz-associations` slot and guards the exit, like the Classic builder
  (docs/quiz/quiz-draft-persistence.md, ADR 0044).
- ~~**P3 — Quizzes (both formats) could only be edited from the admin dashboard.**~~ **Fixed
  2026-09-23.** The player dashboard mounts the editors at `/my-dashboard/quizzes/edit/:id` (and
  `…/board`); the shared table links within its own dashboard (`useQuizEditPath`). Only an owner
  can save — unchanged, that was always the API's rule. See docs/quiz/quiz-editing.md.
- ~~**P3 — Players have no single-quiz page.**~~ **Fixed 2026-10-18** — `/my-dashboard/quiz/:id`
  mounts the same page; View and a row click open it ([`quiz-analytics-page.md`](../quiz/quiz-analytics-page.md),
  "Two dashboards, one page"). Was: `/dashboard/quiz/:id` (stats, board preview) is in the
  admin dashboard only, so "My quizzes" hides the table's View item rather than link to a 404. An
  owner-facing version would need the analytics endpoint's owner scoping (it has it) and a
  player-dashboard route. Until then the row menu carries **Play** and **Copy share link**
  (2026-10-17), the two things an owner of an Unlisted quiz couldn't otherwise reach.
  → `src/pages/Dashboard/Pages/Quiz/components/Data-Table-Columns/columns.tsx`
- **P3 — No cover image on a Board quiz in the builder.** The API accepts `coverAssetId` on create
  and update (an asset from `POST /api/media`); the board builder has no `MediaPicker` yet. The
  Classic builder's cover field is back (2026-10-24, media pipeline phase 1).
- ~~**P3 — The lobby's quiz picker lists Boards to admins**~~ **Fixed 2026-09-25** by making the
  pick valid: a Board in a lobby is played as a Duel (docs/quiz/associations.md §10).
- **P3 — "Play again" and "Start over" drop an Unlisted board's share token** (2026-09-23). Both call
  `POST /associations/sessions/{id}/restart` without the `shareToken` that started the game, so for
  an Unlisted board you don't own the restart is refused (404). Nothing is lost — the server checks
  the right to start before it ends anything (`A_refused_restart_leaves_the_running_game_alone`) —
  and starting again from the share link works. Fix: carry the token in the game page's URL (`?shareToken=`) and pass it on.
  → `src/pages/Quiz/Associations/solo/association-game-page.tsx`, `results/association-results-page.tsx`
- **P3 — Guest play of a Board isn't built** (2026-09-23), deliberately: unreachable while the format
  is admin-only. Built with the release — `associations-plan.md` §8.5; feature doc §9.8.

## Quiz history (2026-09-26 — see docs/quiz/user-stats-history.md)

- ~~**P2 — History pages came back short, and the pager promised pages that were empty.**~~
  **Fixed.** Sessions on a soft-deleted quiz were counted by `TotalItems` but dropped from
  `Items`: the `Quiz` global query filter became an INNER JOIN applied after the paged
  subquery's `LIMIT`. `GetUserSessionsAsync` now filters `s.Quiz.DeletedAt == null` itself, so
  count and page agree. Regression test: `Playing/SessionHistoryPagingTests.cs`.
  → `Controllers/Quizzes/Services/QuizSessionServices/QuizSessionService.cs`
- **P3 — Stats and history disagree for players of deleted quizzes (by design).** Stats still
  count those plays; history hides them because their results page 404s. If that ever reads as
  a bug to users, the fix is a "quiz deleted" history row with no link, not dropping the plays
  from stats.
  → `Controllers/Users/Services/UserStatsService/UserStatsService.cs`
- **P3 — Other paged projections may have the same count/page mismatch.** Any
  `PagedResponse.CreateAsync` over a query whose projection navigates to a soft-deletable
  entity (`Quiz`, `QuestionBase`, `User`) without filtering on it explicitly will count rows it
  then drops. Not audited beyond the history list.
- **P2 — Every other date-range filter drops the whole "to" day and ignores the viewer's
  timezone.** Admin Quizzes, MyQuizzes, Questions, Categories, Users and Audit log all send the
  date input's bare `yyyy-mm-dd` with `between`/`lte`. `FilterEngine` parses that as UTC
  midnight, so "to 31 March" means "before 00:00 UTC on the 31st" — anything created that day is
  excluded — and both bounds are off by the viewer's offset. The history list does it right
  (`localDayStart` in `quiz-history-filters.tsx`: `gte` local midnight, `lt` the next local
  midnight); lifting that helper into `src/lib/filtering` and using it in the six `toFilterQuery`
  spots fixes all of them. See [`filtering.md`](../quiz/filtering.md) § date ranges.
  → `pages/Dashboard/Pages/{Quiz/Quizzes,User/Users,AuditLog/AuditLog}.tsx`, `category-view.tsx`,
  `QuestionsTabContent.tsx`, `search-questions.ts`, `UserDashboard/MyQuizzes.tsx`
- ~~**P3 — Resuming a quiz could miss the active session.**~~ **Fixed (2026-09-26).**
  `findActiveSessionForQuiz` scanned the newest 20 history rows client-side; twenty plays of other
  quizzes pushed the active one off the page. It now asks for `quizId` + `status:InProgress`.
  → `src/pages/Quiz/Sessions/api/resume-quiz-session.ts`

## Question explanations (2026-09-26 — see docs/quiz/question-explanations.md)

- **P3 — Multiplayer rounds show no explanation.** A round's `QuestionResult` doesn't carry the
  correct answer at all yet, so there is nowhere to put the explanation; players see it in the
  results review after the match. Fix with the round reveal, not separately.
  → `OxygenBackend/QuizAPI/Services/QuizSessionServices/MatchModels.cs`, `MatchOrchestrator.cs`
- **P3 — The question-preview tester returns no explanation.** `TestQuestionResponse` is right/wrong
  plus the key. An author previewing a question can't see how the explanation will read.
  → `OxygenBackend/QuizAPI/DTOs/Question/TestQuestionDTOs.cs`
- **P3 — Non-instant quizzes play the "wrong" sound on every answer.** Found while adding
  explanations, not caused by them. `handleAnswerSubmissionSuccess` plays `"correct"` only when
  `status === Correct`, but without instant feedback the submit response is always `Pending`, so
  every answer buzzes — which also sounds like a verdict the quiz is meant to withhold. A neutral
  "answer recorded" sound, or none, when `hasInstantFeedback` is false.
  → `src/hooks/use-quiz-session.ts`

## Account identity (2026-09-27 — see docs/auth/account-identity-changes.md)

Found while building username and email changes. The unchecked self-service email write
(`PUT /Users/{id}`), the missing unique indexes, and multiplayer resolving players by name were all
fixed in that change; these were not.

- **P1 — `GET /api/Users/{id}` and `POST /api/Users/batch` return the full `UserDTO` to any signed-in
  user.** That includes email, last login, roles and permissions. Both are only `[Authorize]`, with no
  self-or-admin check, so any account can read any other account's email address by id — and ids are
  public (profile URLs). Serve `PublicUserProfileDTO` (or a trimmed DTO) to non-admins; check which
  frontend callers need the full shape first. The new `GET /Users/me/identity` deliberately keeps
  `hasPassword` off `UserDTO` for this reason.
  → `OxygenBackend/QuizAPI/Controllers/Users/UsersController.cs` (`GetUser`, `GetUsersByIds`)
- **P3 — The JWT still carries a `username` claim.** Nothing server-side reads it any more (the hub
  now reads the name from the database), but it is stale after a rename until the access token
  refreshes. Drop it, or leave it as display-only and never key anything on it.
  → `Services/AuthenticationService/TokenService.cs`
- **P3 — Display names have no character rules** beyond 3–50 characters — same as signup. Look-alike
  Unicode ("Аlice" with a Cyrillic А) passes the uniqueness check. Consider NFKC normalisation and a
  confusables check if impersonation ever becomes a real problem.
  → `DTOs/User/AccountIdentityDTOs.cs`, `DTOs/Authentication/SignupDTO.cs`

## Paid plans and launch compliance (2026-10-07 — proposals only)

- **P3 — No paid plans and no way to take payment.** Tiers, prices, Paddle as Merchant of Record
  (Stripe does not serve Kosovo-based businesses), and the entitlement design are written up in
  [`proposals/paid-plans-and-payments.md`](../proposals/paid-plans-and-payments.md). Provider
  decided (Paddle, 2026-10-07); tiers and prices open.
- **P2 — No Privacy Policy, refund or contact page, and no site footer; Google Fonts load from
  Google's servers.** (`/terms` v1 and `/copyright` exist since 2026-12-12 — see "Copyright and
  takedowns" below.) Required before a public or paid launch, and before Paddle approves checkout. No
  cookie banner is needed today (all storage is essential or user-chosen). Write-up:
  [`proposals/legal-and-compliance-for-launch.md`](../proposals/legal-and-compliance-for-launch.md).

## Documentation debt (2026-08-23)

- **P3 — Four `*-plan.md` files are load-bearing reference docs and shouldn't be.**
  A plan describes intentions and becomes wrong the moment the work lands, so
  [`../development/documenting-changes.md`](../development/documenting-changes.md) says to fold
  what is still true into the feature doc and delete the plan. These four can't simply be
  deleted: **36 source comments cite them by section number**, so removing them turns three
  dozen live references into dead links.

  | Plan | Citations in `src/` + `OxygenBackend/` | Where its content belongs |
  |---|---|---|
  | `auth/social-login-plan.md` | 18 | `auth/social-login.md` |
  | `quiz/ai-quiz-generation-plan.md` | 8 | `quiz/ai-quiz-generation-flow.md` |
  | `auth/invite-code-system-plan.md` | 6 | `auth/invite-code-system.md` |
  | `quiz/ai-quiz-creation-plan.md` | 4 | `quiz/ai-quiz-architecture.md` |

  Each is its own piece of work, and the order above is worst-first by citation count — but
  `ai-quiz-generation-plan.md` is the easiest place to start, because its companion feature doc
  already exists and covers the same ground.

  **The work per plan:** move each cited section into the feature doc, keep or map its section
  number, update every citation, then retire the plan to `_to_delete/`. Do not delete first and
  fix references after — a comment pointing at a section that no longer exists is worse than one
  pointing at a document that shouldn't.

  **Not harmful today.** The plans are accurate and the links resolve; this is tidiness plus the
  cost of two documents describing one feature and slowly disagreeing. Worth doing when you are
  next in one of these areas anyway.
  → `docs/auth/`, `docs/quiz/`

- **P3 — `Documentation.md` was retired to `_to_delete/`** (2026-08-23). A root-level, tutorial-style
  per-file explainer that had drifted; nothing referenced it. If any of it was worth keeping it
  needs rescuing from there before that folder is emptied.

## Maths is plain text only

Found 2026-10-11. Question and answer text is shown as written — no LaTeX or Markdown
rendering anywhere. The AI prompt asks for Unicode maths (`√`, `x²`, `½`), which covers school
algebra and chemistry, but a formula with no plain-text form (stacked fractions, integrals with
limits, matrices) can't be displayed, and a quiz author typing LaTeX by hand sees it raw.
Deferred: a renderer (KaTeX) has to be added to every surface that shows question text, and
`TypeTheAnswer` needs a rule for comparing a typed answer against a formula. See
`docs/quiz/ai-quiz-creation-plan.md` §5.

## Quiz overview (2026-10-17 — see docs/quiz/quiz-overview.md)

- **P3 — A long multiple-choice option is cut off in the editor.** Option text fields are still
  one-line inputs; the question text became a growing textarea, the options didn't. Rarely
  matters (options are short), but an AI option of a full sentence can't be read whole while
  editing — the overview card itself shows it in full.
  → `new-display-quiz-question-card/multiple-choice-question-form.tsx`
- **P3 — `field-sizing: content` isn't in every browser.** Where it's missing (older Safari) the
  question field is two rows that scroll instead of growing.

## Typography: a readable face for small text (2026-10-17 — proposal, not applied)

- **P3 — Small explanatory text in a display font is hard to read.** The app font is the user's
  choice, and some options are display faces (DynaPuff, Baloo 2, Fredoka, Barriecito) built for
  headings: at 11–13px their heavy, rounded shapes close up. Proposal: keep the chosen font for
  headings, labels, buttons and quiz content (questions, answers), and set *secondary* text —
  hints, field descriptions, helper lines — in a fixed readable face (Inter, say; Noto Sans was the
  default until 2026-11-07 and is no longer loaded), via
  one shared token rather than per screen. Deliberately not applied: test it on one screen first
  (the question editor is the candidate) with a display font selected, and decide then. See
  docs/TYPOGRAPHY.md for the current font rules. **More pressing since 2026-11-07:** DynaPuff is
  now the default ([ADR 0041](../adr/0041-the-app-font-defaults-to-dynapuff.md)), so this is what
  every visitor sees, not only those who picked a display face.

## Friends (2026-12-29)

- **P1 — `MONGO_PASSWORD` must be in `.env.prod` before the next backend deploy.** Without it messages aren't
  available and the `mongo` container restarts forever; the rest works. → [`../data/mongodb.md`](../data/mongodb.md)
- **P2 — Nothing tells existing accounts that the terms changed.** Version 2 (messages) promises, like version 1,
  that a change that matters is announced on the site first; there is no such announcement yet.
  → `src/pages/Legal/TermsPage.tsx`, "Changes"
- **P2 — An upheld message report only warns.** The next step is deleting the account; there is no way to take
  messages away from someone and leave the rest. → [`../auth/messages.md`](../auth/messages.md)
- **P3 — A mistyped birth year can't be corrected in the app.** Only in the database (`Users.BirthYear`).
- **P3 — The lobby-invite E2E test failed once, unexplained (2026-12-29).** With MongoDB stopped, waiting on a
  button for a minute; then 17 passes in the same state and 5 with it running. The API had refused nothing.
  → `e2e/friends.spec.ts`
- **P3 — No bell in the dashboard.** Its header has the friends icon but no bell, so what only the bell holds (someone
  accepted, a report was decided) is seen after leaving. A lobby invite does show, as a toast. → `src/pages/Dashboard`, [`../auth/friends.md`](../auth/friends.md)
- **P3 — A block covers friend requests only.** Someone you blocked can still join your lobby and chat in
  it.
- **P3 — No way to appear offline.** Friends always see that you have the app open.
- **P3 — An invite outlives its lobby in the bell.** Opening it then says the code doesn't exist.

## Quick play (2026-11-12 — set aside 2026-11-23)

- **Set aside:** built on the `quick-play` branch and not merged; the direction and look were
  dropped. The quiz selection page redesign comes first.
  → [`../proposals/quick-play.md`](../proposals/quick-play.md)

## Fact quizzes (2026-11-08)

- **P3 — Two fact packs, 64 facts.** *Capitals of Europe* (49) and *Peaks of Albania* (15) are
  all there is, so a 15-question quiz on a pack draws from the same few dozen facts every time and
  two authors' quizzes are much the same. Limited to Admins, SuperAdmins and Teachers until that
  changes. _Before reopening it to players:_ enough packs, each large enough that two quizzes on it
  differ — and a pack's size shown before building. → `docs/quiz/fact-quizzes.md`,
  `OxygenBackend/QuizAPI/Controllers/Quizzes/FactQuizController.cs`

## Table facts — a topic's Wikipedia list (prototype, 2026-12-10)

- **P2 — Not measured against the real model.** The rows that reach the prompt are unit-tested and page
  finding was smoke-tested on 18 topics; whether DeepSeek keeps a row's values together and doesn't mix
  rows is not. Add list topics to the eval (`eval/`) and compare wrong-answer rates with
  `Ai:Source:TableFacts:Enabled` on and off. → `docs/development/ai-eval.md`
- **P2 — Non-commercial sources must not be added without their licence recorded**, and any that are
  dropped or licensed at launch: [`../data/knowledge-sources.md`](../data/knowledge-sources.md). Nothing in use
  is NC today.
- **P3 — The list chosen can be a near miss.** "Nobel Prize in Literature" picks *List of nominees for
  the Nobel Prize in Literature* (3.9 MB, 9.9 s — past the 8 s budget) over *List of Nobel laureates in
  Literature*, because only the first holds "Prize"; "US presidents" finds nothing ("US" ≠ "United
  States"). Candidates: weigh the article's size, try the article's own tables first, or let the topic
  planner name the list. → `TopicFacts.cs` (`PickList`)
- **P3 — Legend marks are stripped, and their meaning with them**: "2–1†" on the World Cup list means
  after extra time; the row still says who won. Reading a table's key is possible but not built.
- **P3 — Only lists, only English and Albanian.** An ordinary article's own tables (a team's honours) are
  not read; Spanish and French have no list prefix configured ("Anexo:", "Liste des"); topics with no list
  (most "how does X work" topics) get articles only. Wikidata SPARQL per topic and a web-search fallback
  are the next sources — [`../data/knowledge-sources.md`](../data/knowledge-sources.md).
- **P2 — Wikimedia rate limits may answer 429.** From a shared address about 1 in 5 requests got 429
  (`Retry-After` 25–55 s) at under one a second; a dedicated VPS should see far fewer. A 429 is "no
  facts" (no retry inside the request — correct). If it shows in the logs, register an OAuth 2
  client-credentials app (after 2026-10-19 — earlier registrations were treated as anonymous) and send
  its token: 10,000 requests an hour instead of a few hundred. → `docs/data/knowledge-sources.md`
- **P3 — Albanian has few lists.** Only 4 of 9 English lists measured have an Albanian version, and some
  Albanian sets live inside articles (*Presidenti i Kosovës*). Possible fallbacks: also read the chosen
  article's own tables; follow an English list's Albanian language link. Not English facts in an
  Albanian quiz — that is translation (grounding's rule, §2e).
- **P3 — Up to 8 s added** when the list page is slow and the article fast (pages measured 0.7–9.9 s).
  Mostly hidden behind the article lookup; cached per page for a day.
- **P3 — No memory of which rows an author already drew.** A random draw per third makes repeats unlikely
  on long lists, likely on a 22-row one. Same remedy as the broad-topic pool if it matters.

## Screenshot import (built 2026-11-10, on since 2026-12-09)

- **Suggested answers aren't checked against a source yet.** Decided (proposal Q30: grounding via
  ADR 0038/0039) but not built; they're only marked *Answer suggested — check*. Decide from the test
  set in [`../quiz/screenshot-import.md`](../quiz/screenshot-import.md) whether to build it.
- **The test set itself is outstanding** — ~20 real screenshots, thinking `none` vs `low`, accuracy
  and real cost. The feature was switched on without it (2026-12-09), so accuracy and cost are
  unmeasured until it's run.
- **A question needing a second picture after answering isn't supported** ("what is missing from
  this flag?"): a question has one picture. A picture-is-the-question row takes one the reviewer
  adds (2026-11-11); this kind still has to be skipped or removed.
- **Audit is per image, not per import** — the server never sees an "import", only images. The
  questions saved are logged as `QuestionCreated`.

## Video questions (2026-11-29 — built, preview; called What happens next? until 2026-12-15)

How they work: [`../quiz/what-happens-next-questions.md`](../quiz/what-happens-next-questions.md)
and [`../media/video-cuts.md`](../media/video-cuts.md). Deferred on purpose:

- **P3 — Solo only.** A lobby refuses a quiz containing one, because videos buffer differently on
  each device. _To lift it:_ a "wait until every player's video is ready" step before each such
  round in the Classic match loop (`MatchOrchestrator`), and the hub's and orchestrator's refusals
  removed.
- **P3 — Authoring is Admin, SuperAdmin and Teacher only** (`RoleRules.VideoQuestionRoles`).
  _To open it to every user:_ a per-role cap on Video questions, more with a
  subscription — depends on [`../proposals/paid-plans-and-payments.md`](../proposals/paid-plans-and-payments.md).
- **P3 — No AI help.** A later idea: the model suggests the three wrong options from the correct one
  the author typed (ADR 0003 — it proposes, the author decides). It can't watch the video, so it
  would work from the text only.
- **P3 — No reveal behind a moderation cover.** *Show anyway* uncovers the lead-up and the stop
  frame but not the reveal: the endpoint is reachable before the answer. _If it matters:_ a reveal
  read that checks the caller has answered that question in a session.
- **P3 — Not in the data export.** A row can't carry a video, and importing one back would make an
  ordinary multiple-choice question of it, so the export leaves them out.
- **P3 — Playback is untested in a real browser by the E2E suite.** Playwright's Chromium has no
  H.264 decoder, so the E2E journey runs the player's can't-play path; playback itself is covered
  by the unit tests and the stories. The journey does fetch the clip and the stop frame the payload
  names (since 2026-11-30, when relative disk URLs had made both load nothing while it still
  passed). _If it matters:_ run that spec on the `chrome` channel.
- **P3 — A second author's upload of the same video can't be cut for a day** (found 2026-11-30;
  lowered from P2 on 2026-12-15). Sources are content-addressed and one record per file, and only
  its uploader may cut an *uploaded* source — so when another author uploads the identical file
  within the first one's 24 hours, they get the first one's source back and every cut is refused
  (*no longer available*). Free videos, where sharing is most likely, are exempt: a library source
  can be cut by anyone (ADR 0054). _To fix for uploads:_ record who has uploaded a source's bytes (a
  holders table), and let any of them cut it.
- **P2 — The quiz page can stay blank under load** (seen 2026-11-30 in the E2E stack at four
  workers, on this spec and the Classic ones): the first question is in the page, but it and the
  loader are both stuck at opacity 0 between AnimatePresence's exit and enter in
  `quiz-interface.tsx`. It fails about one run in five there; not yet seen by hand. Seen again
  2026-12-01 one step earlier — the page still on *Loading your quiz* after 10 s, the session not
  yet back — while the API was cutting the other workers' videos; at one worker it passes every
  time. _Next:_ time the session start under that load, reproduce with CPU throttling, and check
  the `first-question` presence's exit.

## Copyright and takedowns (2026-12-12 — see docs/media/copyright.md, ADR 0053)

Built: the authors' rights confirmation for video, the Terms (v1), and the notice form with its tab on
the reports page. A free licensed video source followed on 2026-12-15 (next section). Deferred on purpose:

- **P1 — Nobody is alerted to a new notice.** It shows only as a count on the reports page's
  Copyright tab, and the hosting protection depends on acting quickly. _To fix:_ on receipt, an
  in-app notification (and an email) to the holders of `moderation:manage`.
  → `CopyrightNoticeService.SubmitAsync`
- **P2 — No counter-notice.** An author whose upload was removed by a mistaken or false notice has no
  formal route back, and the removal can't be undone (the bytes are deleted). _To fix:_ a reply route
  from the removal notification (their statement, sent to the claimant), and keeping a removed
  file's bytes for a short grace instead of deleting them at once.
- **P2 — The Terms aren't reviewed and acceptance isn't recorded.** The sign-up line links them;
  `User.TermsAcceptedAt` / `TermsVersion`, the minimum age, governing law and paid plans are still
  [`../proposals/legal-and-compliance-for-launch.md`](../proposals/legal-and-compliance-for-launch.md)
  §2.1–2.3. Have a lawyer read `/terms` and `/copyright` before paid plans.
- **P2 — Not registered as a DMCA agent.** For US visitors, the US safe harbour also asks for a
  designated agent registered with the US Copyright Office (online, a small fee, renewed every three
  years), named on the site. An operational step, not code: register, then add the agent's details
  to `/copyright`.
- **P3 — Closing a repeat infringer's account is by hand.** The count shows on each piece of their
  media in later notices; an admin decides and uses the administrative delete. No threshold closes an
  account on its own, on purpose.
- **P3 — Notices aren't verified.** Anyone can claim to own anything; the two statements and the
  typed signature are what a false claim is held to. A moderator rejects one that doesn't hold up.
- **P3 — Videos uploaded before 2026-12-12 have no recorded confirmation**
  (`VideoCut.RightsConfirmedAt` null) or source hash, so a takedown of one can't block its source
  file. Nothing to backfill.

## Free videos (2026-12-15 — see docs/media/free-video-sources.md, ADR 0054)

Built: search and import from Pexels, Pixabay, NASA and Wikimedia Commons in the Video question
editor, always credited. Deferred or unverified:

- **P2 — Only NASA was run against its live API.** Pexels and Pixabay need keys the build machine
  didn't have, and Commons answered 429 from the cloud IP. All four are pinned by tests against
  their documented responses (`StockVideoTests`), but a field renamed upstream would only show in
  use. _Before relying on it:_ with keys set, search and import one video from each in staging.
- **P3 — NASA results show no length.** NASA's search doesn't return it; it is read from the item's
  metadata at import, which refuses anything over 10 minutes before downloading. An author may pick
  a long video and be told only then. _If it matters:_ fetch `metadata.json` for each result page
  (24 extra requests a search), cached.
- **P3 — A takedown of a free video counts against its author** for the repeat-infringer rule, like
  any removal, though the library — not the author — made the mistake. _To fix:_ skip the count in
  `CopyrightNoticeService` when the removed asset's `Source` is a library.
- **P3 — NASA's public-domain status is US law.** Elsewhere a government's works may be treated
  differently; NASA doesn't assert copyright abroad and its media is used worldwide on that basis,
  with credit. Accepted risk; the takedown channel covers a claim.
- **P3 — No DVIDS or National Park Service.** Both are public-domain and good for science and
  nature, but have no search API. An author can download a clip there and upload it with the
  rights box (and should credit it in the question text). _If wanted:_ a scraper is out of the
  question; watch for an API.
- **P2 — Pixabay answers 429 often in development** (reported 2026-12-20). Its limit is 100
  requests a minute per key, which the dialog shouldn't approach: one search per press, cached a
  day. The cause isn't known yet. Since 2026-12-20 each refusal is logged with Pixabay's text and
  its `X-RateLimit-*` headers — read the API log the next time it happens. If `Limit` is far below
  100, the key is on a reduced tier; if `Remaining` is 0 with few searches, something else spends
  the same key.
- **P3 — Picking a free video imports it.** "Find another" leaves the last pick waiting until the
  daily sweep, so an author browsing many clips can reach the 10-import limit (they're told so).
  _Better:_ preview a clip from the library before importing it, or release the replaced source
  when the author picks another (it must stay if another author's question uses it).
- **P3 — Pexels' limit is shared.** 200 requests an hour and 20,000 a month cover image *and* video
  search for the whole site. Cached per query; past it, searches answer "isn't answering right now".
  _If it bites:_ ask Pexels for a higher limit (they grant it on request with a demo).
