# What OxygenQuiz does

Every feature in one place, with its status and where the detail lives. This is the source of
truth for describing the app — a CV line, a cover letter, an interview answer or the README should
be taken from here, and if one of them says something this file doesn't, this file is right or this
file is stale. **A change that adds, removes or changes what a user can do updates its row here in
the same change** ([`development/documenting-changes.md`](development/documenting-changes.md)).

Numbers carry the date they were counted, and the command that counts them, because they go stale.

## In one paragraph

OxygenQuiz is a quiz platform built around the TV show *Oxygen*. People build quizzes by hand or
with AI, play them solo against the clock or live against friends in a lobby, and share them by
link; teachers host the show's final round, Associations, for a class on one screen. It is a
React 18 + TypeScript SPA on Cloudflare Workers and an ASP.NET Core 8 API with PostgreSQL and
SignalR, in Docker on a VPS behind Cloudflare. Live at [oxygenquiz.com](https://oxygenquiz.com).

**Status:** **Live** = anyone with an account (or a guest, where noted). **Preview** = admins and
Teachers only, while it is tested. **Not shipped** = built in part, not reachable by users.

## Playing

| Feature | Status | What it is | Detail |
|---|---|---|---|
| Solo Classic quiz | Live | An ordered list of questions, each answered once against its own timer, after a 3-2-1; the server serves one question at a time and grades it. | [quiz-grading.md](quiz/quiz-grading.md), [quiz-playing-architecture.md](quiz/quiz-playing-architecture.md) |
| Question types | Live | Multiple choice (one or several correct), true/false, and type-the-answer. | [glossary.md](quiz/glossary.md) |
| Video questions | Preview | After a 3-2-1, a short video plays and freezes (a flash, a ⏸ and a snap); the author's question about it — anything, not only *what happens next?* — pops up in the middle and floats to the top, then four see-through options pop up over the last frame, one by one, with the clock where they meet; after the answer they fade out, the clip goes back three seconds and plays on, and as the reveal starts the correct option's panel slides to the middle over it. A free library clip carries its credit behind an ⓘ. The review replays it as one clip with the stop point marked; the player controls the sound. A quiz of clips alone plays full-screen; mixing clips with other questions is allowed, and the builder says once what it costs. Solo only for now; quizzes with one carry a *Video* badge. | [what-happens-next-questions.md](quiz/what-happens-next-questions.md) |
| Typed-answer matching | Live | Accepted alternative spellings per question; one typo in a longer answer is forgiven, spacing is normalised, and case ignored unless the question is case-sensitive. | [typed-answer-matching.md](quiz/typed-answer-matching.md) |
| Fair timing | Live | Scored on latency-compensated think time; the server decides how much of the client's clock to trust. | [quiz-grading.md](quiz/quiz-grading.md) |
| Instant feedback and explanations | Live | Optional right/wrong after each answer, and an optional short "why" shown after answering. | [question-explanations.md](quiz/question-explanations.md) |
| Answer order shuffled | Live | Options are reordered every time a question is served, so positions can't be memorised. | [ADR 0006](adr/0006-answer-order-is-shuffled-at-serve-time.md) |
| Resume an unfinished quiz | Live | Reopening a quiz with a session in progress offers Resume or Start fresh; abandoned sessions are swept in the background. | [session-resume-screen.md](quiz/session-resume-screen.md), [session-lifecycle.md](quiz/session-lifecycle.md) |
| Results and review | Live | Score breakdown — counted up as the page arrives, with correct, incorrect and timed-out answers — then a question-by-question review of what you answered. | [quiz-grading.md](quiz/quiz-grading.md) |
| Guest play | Live (guests) | One free solo quiz per browser without an account; the result is shown once and nothing is stored. | [guest-play.md](auth/guest-play.md) |
| Stats and history | Live | Aggregate play stats and a filterable history of past sessions by day, in the viewer's timezone; multiplayer by lobby, with who you played and each match won, lost or tied. Any play opens beside the list with its answers. | [user-stats-history.md](quiz/user-stats-history.md) |

## Multiplayer

| Feature | Status | What it is | Detail |
|---|---|---|---|
| Live lobbies | Live | A host opens a lobby, players join by 6-character room code or invite link, and the match runs in lockstep for everyone over SignalR. The server owns timing, correctness and scoring. | [multiplayer.md](quiz/multiplayer.md), [multiplayer-join.md](quiz/multiplayer-join.md) |
| Resilient lobbies | Live | A lobby outlives a match (rematch), survives a host refresh, and re-joins players after a dropped connection. | [multiplayer.md](quiz/multiplayer.md) §3 |
| Lobby chat | Live | In-memory chat for the life of the lobby, with avatars, emoji and who is typing; a Messenger-style window on small screens; never stored. | [multiplayer.md](quiz/multiplayer.md) |
| Quiz suggestions | Live | Any player in a lobby can suggest a quiz, their own private ones included; it appears as a card in the chat and the host picks it with one press. | [multiplayer.md](quiz/multiplayer.md) §4.6 |
| Host any of your own quizzes | Live | The picker switches between public quizzes and your own, so an Unlisted or Draft quiz can be played with friends. | [quiz-visibility.md](quiz/quiz-visibility.md) |
| Friends | Live | Add someone from the lobby, a match's results or by username, with the closest names suggested after a typo; accept, decline, remove or block. The friends icon in every header shows requests, who is online and chats in a panel, without leaving the page. A friend's profile shows how many quizzes and matches they played and how they did. | [friends.md](auth/friends.md), [ADR 0056](adr/0056-friendships-live-in-postgres-one-row-per-pair.md) |
| Play with friends | Live | See which friends are online and press *Play*: after saying so, it invites them to your lobby, or opens one first; they get a *Join* toast wherever they are in the app, and the bell keeps the invite, asking before it joins. | [friends.md](auth/friends.md) |
| Messages with friends | Live | Private one-to-one text with a friend from any page with a header, lobbies included, arriving live with who is typing and the sender's picture in the corner of the page, deleted after 90 days. 16 and over. Any message can be reported to the moderators. | [messages.md](auth/messages.md), [ADR 0058](adr/0058-private-messages-live-in-mongodb-and-expire.md) |
| Notifications | Live | A bell in the site's header for what happened meanwhile (an AI quiz is ready, a report was answered, a friend accepted, an invite), arriving live; what can't wait also shows as a toast. Not in the dashboard's header yet. | [notifications.md](development/notifications.md) |

## Associations — the show's final

| Feature | Status | What it is | Detail |
|---|---|---|---|
| Associations format | Preview | A Board of four Columns of four hidden Tiles; open Tiles, guess each Column's solution, then the Final solution. A whole second quiz format, not a question type. | [associations.md](quiz/associations.md), [ADR 0018](adr/0018-quiz-formats-are-separate-verticals.md) |
| Board builder | Preview | Build and edit a Board, with drafts restored after a refresh. A short animated *How a board works* opens on a first board, and from a help icon by the title any time. | [associations.md](quiz/associations.md) |
| Solo | Preview | One player against a board timer. | [associations.md](quiz/associations.md) |
| Duel | Preview | Two players taking turns on one Board, as in the show, ending in a guess-only endgame; a player who drops is forfeited. | [associations.md](quiz/associations.md) §10, [ADR 0021](adr/0021-a-duel-is-forfeited-when-the-lobby-drops-the-player.md) |
| A game is its move log | Preview | Board state is never stored; it is replayed from the moves, which is what makes undo and review exact. | [ADR 0020](adr/0020-an-associations-game-is-its-move-log.md) |

## Classroom

| Feature | Status | What it is | Detail |
|---|---|---|---|
| Teacher role | Live (by request) | Users request it from their account panel; an admin approves. Teachers can host Associations for a class. | [teacher-role.md](auth/teacher-role.md) |
| Classes | Live (Teachers) | Saved lists of students' first names (not accounts) to form Teams from. | [classroom.md](quiz/classroom.md) §1 |
| Host mode | Live (Teachers) | A Teacher runs a Board for 2–4 Teams from a Controller (laptop or phone) while a Display shows it on the classroom screen; custom or unlimited time, and a timed game starts when the Teacher says so; undo; an answer key for the Teacher; revealing a column nobody can get, for no points. | [classroom.md](quiz/classroom.md), [ADR 0023](adr/0023-a-hosted-team-is-a-seat.md), [ADR 0025](adr/0025-undo-is-a-move.md) |
| Display needs no login | Live | The classroom screen connects with a short Screen code from the Controller, so the projector's browser never signs in. | [ADR 0024](adr/0024-a-display-needs-no-login.md) |
| Hosted games | Live (Teachers) | A history of hosted games and their results. | [classroom.md](quiz/classroom.md) |

## Creating

| Feature | Status | What it is | Detail |
|---|---|---|---|
| Quiz builder | Live | Three columns on a desktop (quiz fields, the question being edited, the question list); a list-and-dialog overview on phones and tablets. | [quiz-overview.md](quiz/quiz-overview.md), [ADR 0026](adr/0026-the-quiz-overview.md) |
| Screenshot import | Live (admins) | On the admin Questions page, up to ten screenshots become questions to review: a model copies what's on each image, fills in missing answers and options (marked *check*), flags possible duplicates and skips questions that need their picture. Images are never stored. | [screenshot-import.md](quiz/screenshot-import.md) |
| Paste questions | Live (every author) | In the builder, *Paste questions* gives you a format to hand your own AI, then turns its reply into draft questions — private, marked *Pasted — check*, edited like any other. Bad questions are dropped with a reason. | [pasted-questions.md](quiz/pasted-questions.md) |
| AI generation | Live (staff and Teachers) | Describe a topic, question types and how hard to make it (a difficulty slider; the quiz is written for that level and rated with it) and get a draft quiz to review — generated in the app, or pasted from your own AI. The model only proposes: a strict parser drops bad questions with a reason and never lets it choose grading rules. Optionally writes picture questions (*Which planet is shown here?*): the model names the subject, our code finds a free, credited image, and a picture that would only decorate a question is dropped. Quota, daily and spend caps, a cost ledger and a kill switch. For Admins, SuperAdmins and Teachers only since 2026-11-07 (2 a day; SuperAdmins uncapped) — players build by hand. | [ai-quiz-generation-flow.md](quiz/ai-quiz-generation-flow.md), [ai-quiz-two-paths.md](quiz/ai-quiz-two-paths.md), [ADR 0003](adr/0003-the-model-proposes-the-code-decides.md) |
| AI from your own material | Not shipped | Paste text or upload a PDF, Word or text file, and the questions are written from it — in its own language, English or Albanian, with every answer quoted from the material and checked. Closed until a model strong enough is configured; the free model in use isn't (ADR 0037). | [ai-quiz-generation-flow.md §2d](quiz/ai-quiz-generation-flow.md), [ADR 0037](adr/0037-source-mode-writes-in-the-materials-language-and-opens-per-model.md) |
| AI written from Wikipedia and Microsoft Learn | Live | A topic quiz written from a matching article instead of the model's memory — Wikipedia in English or Albanian, and Microsoft Learn's documentation for English technical topics, asked only when Wikipedia has no clear match; a Wikipedia article also carries the facts Wikidata holds about its subject (capital, population, dates), the names and numbers the AI gets wrong most. The generation runs on the server as a background job: the author sees the real steps (finding sources, writing), can press *Keep browsing* and leave, and gets a notification — with a link back — when the quiz is ready; reopening the wizard picks a running or finished generation back up (2026-11-14, not yet tried in a browser), and under its form *Recent generations* lists the last week's, so one whose notification was deleted or whose draft was discarded can still be opened (2026-12-10). A broad topic — "General knowledge", "History's most significant events" — is not one article: the AI names the subjects, each is looked up, and the quiz is written from several articles at once with no page to pick (2026-11-12, not yet measured). An unfinished topic ("The causes of the") is asked about first, with finished ones to pick from (2026-12-21, not yet measured). The author picks when a single subject's language or article is unclear, is asked before a quiz is written from memory because nothing was found, is told which source is down before anything is spent, and sees the article — or every article — linked above the questions. Measured 2026-10-29: wrong answers 15.2% → 3.6% on the topics it grounded; with DeepSeek V4.1 Flash, 1.7% on the whole run. On since 2026-11-07 with that model (`Ai:Source:Enabled`, `openrouter-deepseek`). | [ai-quiz-generation-flow.md §2e](quiz/ai-quiz-generation-flow.md), [ADR 0038](adr/0038-every-source-is-searched-and-the-titles-decide.md), [ADR 0045](adr/0045-a-broad-topic-is-planned-by-the-model-and-read-from-several-articles.md), [ADR 0046](adr/0046-a-generation-is-a-job-the-author-may-walk-away-from.md), [ai-question-accuracy-plan.md](quiz/ai-question-accuracy-plan.md) |
| AI written from a topic's Wikipedia list | Live 2026-12-10, not yet measured | A quiz about a set of things — "Roman emperors", "Pixar films", "World Cup finals", "mbretërit e Shqipërisë" — is written from the rows of the topic's Wikipedia list article, found and read while the quiz is made, for any topic that has one (English and Albanian). A different sample each time, spanning the list from start to end; the AI must keep names, numbers and dates as the row states them. Beside an article the rows are added after it; with no fitting article they are the whole material. The review names and links the list. Not yet measured against the real model. | [table-facts.md](quiz/table-facts.md), [knowledge-sources.md](data/knowledge-sources.md), [ADR 0051](adr/0051-a-topics-facts-are-read-from-its-wikipedia-list-at-generation-time.md) |
| Quizzes from facts | Live (staff and Teachers) | Pick a set of facts — Capitals of Europe, Peaks of Albania — a language and how many questions, and the quiz is built from Wikidata with no AI: every answer a fact, every wrong option from the same set, difficulty from how well-known each fact is, and several wordings per question — some with a blank to fill. Free (no daily generation), English and Albanian, reviewed and saved like an AI quiz. Admins, SuperAdmins and Teachers only since 2026-11-08: two packs, 64 facts, so the quizzes repeat. | [fact-quizzes.md](quiz/fact-quizzes.md), [ADR 0040](adr/0040-fact-packs-are-built-offline-and-committed.md) |
| Drafts survive a crash | Live | Everything typed into the builder, the board builder or the AI wizard is restored after a refresh or closed tab. | [quiz-draft-persistence.md](quiz/quiz-draft-persistence.md) |
| Safe editing | Live | Copy-on-write versioning of a quiz's questions: editing never corrupts a game in progress or loses answer history. Removing a question asks first (or not, after "Don't ask again") and can be undone, several steps back. Your own unplayed question used by no other quiz is edited directly; any other saved question is edited as a copy for that quiz only, with the reason shown. | [quiz-editing.md](quiz/quiz-editing.md) |
| Question bank | Live | Questions are reusable across quizzes, filed by category, language and difficulty. Only admins add *public* questions, which every author can see — theirs start public, with a visibility choice; everyone else's, and every question from the builder or the AI, are private. Building a quiz, you choose from your own questions or the public ones — never someone else's private question. Questions are added in a row: the create drawer stays open after each save, says *Question created* on the button, and keeps the category, difficulty and language for the next one. *Add Question* pages through the four question types (Video Question in a large drawer from the bottom, for the roles that make video questions) and *From a screenshot*; each type, Video Question included, has its own tab to browse and edit. Each question shows which quizzes it's used in; one only in deleted quizzes can be deleted (kept for old results), and the delete dialog names the quizzes that still use it. | [question-bank.md](quiz/question-bank.md), [quiz-question-classification.md](quiz/quiz-question-classification.md) |
| Videos for Video questions | Preview (staff and Teachers) | Find a free video — pick from suggestions that change on every visit, or search Pexels, Pixabay, NASA and Wikimedia Commons from the editor (≤ 10 min); a library that's down says so, with Try again and the others; the server imports it, and its credit goes on the question, whether the licence asks or not — or upload your own (≤ 3 min, 200 MB). Either way, set its start, stop point and reveal end with three handles and preview both parts, with sound control; the server cuts it to ≤ 25 s at 720p in the background — the question can be saved while it is still being prepared, and its author is told when it's ready. An upload first needs the author to confirm they filmed the video or may use it, recorded with the cut; a free video needs no confirmation, its licence is on record. | [video-cuts.md](media/video-cuts.md), [copyright.md](media/copyright.md), [free-video-sources.md](media/free-video-sources.md) |
| Images and audio on questions | Live | An image or a short audio clip (≤ 60 s) on any question, and a cover image on a quiz. Every image is re-encoded (location data stripped), stored once on Cloudflare R2, served from its own domain; unused files are swept. A daily allowance counts what you save, not what you try. | [media-pipeline.md](media/media-pipeline.md), [ADR 0032](adr/0032-media-is-attached-by-id-and-the-server-writes-the-url.md), [ADR 0033](adr/0033-stored-media-is-swept-not-reference-counted.md) |
| Free images from Wikimedia Commons, Pixabay, Pexels and NASA | Live (Pixabay and Pexels need a key) | One search over all of them from the image picker instead of uploading; a source that doesn't answer is named, the others still show; only images free to reuse with credit are offered. The chosen one is copied into our storage like an upload, and its credit follows it — under the image in the editor, behind an ⓘ during play. | [media-pipeline.md](media/media-pipeline.md) §7, [ADR 0035](adr/0035-outside-images-are-imported-by-id-never-hotlinked.md) |
| Import / export | Live (dashboards) | Questions, quizzes, users and the lookup lists from CSV, Excel or JSON; bad rows are skipped and reported. | [import-templates](data/import-templates/README.md) |
| Leave warning | Live | Leaving a quiz or board with unsaved work asks first, for a new one and when editing a saved one. | [quiz-draft-persistence.md](quiz/quiz-draft-persistence.md) |
| Publishing rules | Live | Draft / Unlisted / Public; a quiz is Public only once its category, language and difficulty are real. | [quiz-visibility.md](quiz/quiz-visibility.md) |

## Discovery and sharing

| Feature | Status | What it is | Detail |
|---|---|---|---|
| Catalogue | Live | One search for quizzes and categories, category chips, difficulty and language behind a Filters button, every active filter shown as a removable chip, and a default "Featured" order that shows the newest quiz of every category before the second of any. A "New picks" row sits above the grid when there is more than a page. Cards are neutral, with a cover image or the category's icon. Opens on English quizzes until you choose languages yourself, which is remembered in your browser. | [quiz-discovery.md](quiz/quiz-discovery.md), [filtering.md](quiz/filtering.md) |
| Picked and community quizzes | Live | The catalogue opens on picked quizzes — the house's own and community quizzes the team chose, badged "Oxygen Pick". Admins pick from the quiz table's row menu; a role given `quiz:autopick` has its members' quizzes picked automatically. Editing a picked quiz takes it out until it's picked again, and the editor says so first. Everyone else's are one switch away, behind a one-time notice that they aren't checked. Only picked quizzes are indexed by search engines. | [moderation.md](media/moderation.md) §5 |
| Quiz cards | Live | Each card with its image or its category's drawing, icon, difficulty and time, marked *Played* once you have finished it and *New* for its first two weeks; it opens a start dialog with the same picture. Admins pick an icon per category (or leave it to follow the name) and a colour, optionally AI-proposed, which marks it in lists. | [quiz-card.md](quiz/quiz-card.md), [category-palettes.md](entities/category-palettes.md) |
| Share links | Live | An Unlisted quiz is reached only by an unguessable link (sign-in required to play). | [quiz-visibility.md](quiz/quiz-visibility.md) |
| Link previews | Live | A shared link previews in WhatsApp, Discord, Slack and X with the quiz's own title and description, filled in by a Cloudflare Worker; never indexed by search engines. | [frontend-worker.md](deployment/frontend-worker.md) |
| Quiz page per quiz for search | Live | A public page per Public quiz at `/q/:id/:slug` (indexable when the quiz is picked) — rendered by the Cloudflare Worker for crawlers, taken over by the app in the browser — plus `/sitemap.xml`. Copy link gives a Public quiz this URL. | [quiz-listing.md](quiz/quiz-listing.md), [ADR 0028](adr/0028-the-worker-renders-the-quiz-listing-for-crawlers.md), [known-issues.md](deployment/known-issues.md) |

## Accounts

| Feature | Status | What it is | Detail |
|---|---|---|---|
| Sign-in | Live | Short-lived JWT in memory, refresh token rotated on every use in an HttpOnly cookie. | [authentication.md](auth/authentication.md) |
| Google and Microsoft sign-in | Live | Either provider replaces only the password check; the app's own session takes over. | [social-login.md](auth/social-login.md) |
| Email verification, password reset, password policy | Live | Mail through Brevo. | [email-verification.md](auth/email-verification.md), [password-reset.md](auth/password-reset.md), [password-policy.md](auth/password-policy.md) |
| Invite-gated signup | Live (config flag, off) | Signup can be restricted to single-use invite codes, managed by admins. Open to everyone since 2026-11-07; one line in the server's `.env.prod` turns the gate back on. | [invite-code-system.md](auth/invite-code-system.md) |
| Change email or username | Live | Email changes are confirmed from the new address. | [account-identity-changes.md](auth/account-identity-changes.md) |
| Close your account | Live | Recoverable for 30 days, then personal data is scrubbed while history stays intact. | [account-closure.md](auth/account-closure.md), [ADR 0012](adr/0012-account-deletion-is-anonymisation-after-a-grace-period.md) |
| Account overlay | Live | Profile, stats and settings in a panel over the current page; light and dark themes. | [account-overlay.md](development/account-overlay.md) |
| Your quizzes dashboard | Live | Your quizzes and questions, with a per-quiz page of attempts and per-question numbers. | [quiz-analytics-page.md](quiz/quiz-analytics-page.md) |

## Administration

| Feature | Status | What it is | Detail |
|---|---|---|---|
| Admin dashboard | Live (admins) | Every quiz, question, user and lookup list, with search and filters. Admins can edit, publish and unpublish any quiz. | [filtering.md](quiz/filtering.md) |
| Roles and permissions | Live | Role-based access with `resource:action` permissions, cached per user; only a SuperAdmin can grant SuperAdmin. | [user-role-management.md](auth/user-role-management.md) |
| System checks: email | Live (admins) 2026-12-12 | Preview any email the app sends at desktop or phone width, send it for real and follow it to the recipient's mail server through Brevo's events — delivered, deferred, bounced or blocked — or be told no provider is configured. | [email-verification.md](auth/email-verification.md) |
| Audit log | Live (admins) | Append-only record of who did what, to which record, from where. | [audit-logging.md](development/audit-logging.md) |
| Teacher requests and invite codes | Live (admins) | Approve Teachers; issue invite codes. | [teacher-role.md](auth/teacher-role.md), [invite-code-system.md](auth/invite-code-system.md) |
| Reports and moderation | Live | Signed-in players report a question or quiz (wrong answer, inappropriate image, offensive, spam, copyright). Wrong answers go to the author first; harmful reports go to moderators at once and hide the media — or hold the quiz — after 10 reporters. Moderators work from one queue in four lanes; reporters hear the outcome. An upheld report marks its question or quiz *Needs fixing* — on the quiz page's question list and in the question bank, with a filter — until the author edits it and marks it fixed (asked first, undoable from the toast); a quiz held for it then comes back by itself. | [moderation.md](media/moderation.md), [ADR 0034](adr/0034-moderation-hides-media-or-holds-a-quiz-never-one-question.md) |
| Copyright notices and takedowns | Live | A rights holder sends a notice from `/copyright` without an account (rate-limited, with a reference back). Moderators see it in its own tab with the linked quiz's media and the author's earlier removals, and either remove the media — everywhere it's used, a video with all three parts, blocked from coming back — or reject it with a reason. The claimant is emailed either way, and the author is told why. Terms of use (v1) put uploads on their author; sign-up links both. | [copyright.md](media/copyright.md), [ADR 0053](adr/0053-uploaders-answer-for-their-media-and-notices-are-acted-on.md) |
| Statistics export | Not shipped | Quiz performance and question analytics as CSV, Excel or JSON; built, no route yet. | [statistics-export.md](quiz/statistics-export.md) |

## Platform and engineering

| Area | What's there | Detail |
|---|---|---|
| Architecture | Layered API: controllers → services → repositories; nothing outside a repository touches the database. Typed domain exceptions mapped to status codes in one place. | [CLAUDE.md](../CLAUDE.md) |
| Production | Frontend on Cloudflare Workers (static assets plus a small Worker); API and PostgreSQL in Docker on a netcup VPS behind host nginx, media in Cloudflare R2; the VPS accepts traffic from Cloudflare only. | [production-topology.md](deployment/production-topology.md) |
| Security | Visibility checked at every entry point, answer keys readable only by owners, rate limiting, security headers, client IP resolved at nginx. | [ADR 0019](adr/0019-quiz-visibility-is-enforced-at-each-entry-point.md), [rate-limiting.md](development/rate-limiting.md), [ADR 0027](adr/0027-the-client-ip-is-resolved-at-nginx.md) |
| Performance | Content-hashed build cached for a year; fast first paint for visitors (no server round trip before the page shows). | [frontend-worker.md](deployment/frontend-worker.md), [session-hint.md](auth/session-hint.md) |
| Background jobs | Hangfire: the abandoned-session sweep, account scrubbing after the grace period and its reminder emails, expired AI-quota reservations, unattached-image cleanup. | [session-lifecycle.md](quiz/session-lifecycle.md) |
| Tests and CI | Backend xUnit, frontend Vitest, Playwright end-to-end against the real API and its own PostgreSQL — all three gate `main` in GitHub Actions. Storybook + Chromatic for hard-to-reach UI states, every story opened in CI too. | [testing.md](development/testing.md), [e2e-testing.md](development/e2e-testing.md), [ADR 0022](adr/0022-e2e-tests-run-against-the-real-api-and-their-own-database.md) |
| Decisions on record | Architecture decision records for every hard-to-reverse choice. | [adr/](adr) |

### Numbers (counted 2026-10-20)

| | Count | How to recount |
|---|---|---|
| Backend test cases | ~640 `[Fact]`/`[Theory]` | `grep -rE '^\s*\[(Fact\|Theory)' OxygenBackend/QuizAPI.Tests --include=*.cs \| wc -l` |
| Frontend unit tests | 323 in 47 files | `npx vitest run --project unit` |
| End-to-end tests | 11 in 5 specs | `grep -rhoE '^\s*test\(' e2e --include=*.spec.ts \| wc -l` |
| EF Core migrations | 35 | `ls OxygenBackend/QuizAPI/Migrations/*.cs \| grep -v -e Designer -e Snapshot \| wc -l` |
| ADRs | 31 | `ls docs/adr/*.md \| wc -l` |
| Public quizzes live | 12 | `totalItems` from `https://api.oxygenquiz.com/api/quiz/search?pageSize=1` |

## Not built yet

Decided or proposed, not in the app — say "planned", never "has".

- **Paid plans** — provider chosen (Paddle); tiers and prices open. [proposals/paid-plans-and-payments.md](proposals/paid-plans-and-payments.md)
- **Top 100** — a survey-based format like *Pointless*; no data source yet.
- **Privacy policy, refunds and contact pages, and a site footer** — the Terms (v1) and the copyright policy are live; the rest waits on the launch work. [proposals/legal-and-compliance-for-launch.md](proposals/legal-and-compliance-for-launch.md)
- **Guest play of an Associations board** — comes with the format's release. [associations.md](quiz/associations.md)
