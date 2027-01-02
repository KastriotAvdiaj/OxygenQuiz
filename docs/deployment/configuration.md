# Configuration & Settings — how OxygenQuiz reads its config

> A study-oriented deep dive into **how the .NET backend decides what its settings are** — where
> `appsettings.json`, environment-specific files, environment variables, and secrets fit together, and
> which one wins when they disagree. If you've ever looked at a value in `appsettings.json` and thought
> "but that's not what production actually uses," this is the doc that explains why.
>
> Related: [`infrastructure.md`](infrastructure.md) §11 (the short version + where secrets live),
> [`deployment-runbook.md`](deployment-runbook.md) (operational commands, admin login).

---

## 1. The one-sentence mental model

.NET loads configuration from several **sources in order**, and **later sources override earlier
ones**. Reading a setting (`_config["Seed:AdminEmail"]`) returns the value from the *last* source that
provided it. So config is a stack of layers, each able to overwrite keys from the layers beneath it.

```
   ┌─────────────────────────────────────────────┐  ← wins (highest priority)
   │ 4. Environment variables (+ .env.prod)       │
   ├─────────────────────────────────────────────┤
   │ 3. User-secrets           (Development only) │
   ├─────────────────────────────────────────────┤
   │ 2. appsettings.{Environment}.json            │
   ├─────────────────────────────────────────────┤
   │ 1. appsettings.json         (base, always)   │
   └─────────────────────────────────────────────┘  ← loses (lowest priority)
```

> The exact source order is set up by `WebApplication.CreateBuilder(args)`, which is the first line of
> `Program.cs`. It wires these providers in this order by convention; you rarely need to change it.

---

## 2. The layers, one at a time

### 1. `appsettings.json` — the base
Loaded in **every** environment, always. Think of it as the defaults. In this repo it holds things like
`Logging`, `AllowedHosts`, and (dev-flavored) `Jwt:Issuer`/`Audience` pointing at `localhost`. Those
"wrong for production" values are fine **because higher layers overwrite them** in prod.

### 2. `appsettings.{Environment}.json` — the per-environment overlay
Loaded **only** when the file's name matches the current `ASPNETCORE_ENVIRONMENT`:

- `ASPNETCORE_ENVIRONMENT=Development` → loads `appsettings.Development.json`
- `ASPNETCORE_ENVIRONMENT=Production`  → loads `appsettings.Production.json`

**This is the single most important thing to internalize:** in production, `appsettings.Development.json`
is **never read**. All the convenient dev values in that file — the `localhost` CORS origins, the sample
seed data, and `Seed:AdminEmail = "kaloti.avdiaj@gmail.com"` — simply do not exist as far as the live
server is concerned. (Our compose sets `ASPNETCORE_ENVIRONMENT=Production`, so only
`appsettings.Production.json` overlays the base.)

### 3. User-secrets — development only
`dotnet user-secrets` stores secrets *outside* the repo on your dev machine (so `Jwt:Key` and
`Seed:AdminPassword` never get committed). This provider is only added when running in Development, so it
**does nothing in production** — prod uses env vars instead (layer 4).

### 4. Environment variables — the top layer (this is what production actually uses)
Environment variables override everything above them. In production, this is where the *real* values
come from: the compose file passes them in, and secrets are loaded from `~/OxygenQuiz/.env.prod` via
`--env-file`. Note precisely what that flag does — it supplies `${...}` **interpolation inside the
compose file only**, it does not inject variables into the container. A name that appears in
`.env.prod` but is never referenced by a `- Key__Sub=${NAME}` line in the compose file never
reaches the app. See [`production-topology.md`](production-topology.md). So the effective production config is:

```
appsettings.json  +  appsettings.Production.json  +  environment variables (incl. .env.prod)
```

---

## 3. The `__` (double-underscore) nesting convention

JSON config is hierarchical, but environment variables are flat `KEY=value` pairs. .NET bridges the two
by treating **`__` (two underscores) as the nesting separator**. So this JSON:

```json
{
  "Seed": { "AdminPassword": "..." },
  "Jwt":  { "Issuer": "https://api.oxygenquiz.com" },
  "Cors": { "AllowedOrigins": [ "https://oxygenquiz.com" ] }
}
```

is expressed as these environment variables:

| JSON path | Environment variable |
|---|---|
| `Seed:AdminPassword` | `Seed__AdminPassword` |
| `Jwt:Issuer` | `Jwt__Issuer` |
| `Cors:AllowedOrigins[0]` | `Cors__AllowedOrigins__0` |
| `Cors:AllowedOrigins[1]` | `Cors__AllowedOrigins__1` |

Two things to note:

- In **code** you read these with a **colon**: `_config["Seed:AdminPassword"]`,
  `_config.GetSection("Cors:AllowedOrigins")`. The colon is the in-code separator; `__` is only for the
  environment-variable *name* (because `:` isn't allowed in env var names on some shells).
- **Arrays use a numeric index**: `Cors__AllowedOrigins__0`, `__1`, and so on. Each index is its own env
  variable.

---

## 4. Where each production value actually comes from

A quick map of the settings that matter, and which layer supplies them in prod:

| Setting | Source in production | Notes |
|---|---|---|
| `MONGO_PASSWORD` | env var from `.env.prod` | Messages between friends; optional ([`mongodb.md`](../data/mongodb.md)). |
| `POSTGRES_PASSWORD`, `JWT_KEY`, `ADMIN_PASSWORD` | env vars from `.env.prod` | The three real secrets. Never in Git. `ADMIN_USERNAME` and `ADMIN_EMAIL` sit beside them — not secret, but the email is personal and the repo is public. |
| `Jwt:Issuer` / `Jwt:Audience` | env vars (`Jwt__Issuer`, …) | Base file's `localhost` values are overridden. |
| `Cors:AllowedOrigins` | env vars (`Cors__AllowedOrigins__0`, …) | Overrides both `appsettings.json` and the `appsettings.Production.json` list (which now matches — see §6 B). |
| `AllowedHosts` | env var | Base file says `"*"`; prod pins the real host. |
| `Seed:AdminUsername` | `ADMIN_USERNAME` in `.env.prod` → `Seed__AdminUsername` (compose falls back to `"admin"`) | Used once, when the SuperAdmin is first seeded. Rename it in the app afterwards. |
| `Seed:AdminEmail` | `ADMIN_EMAIL` in `.env.prod` → `Seed__AdminEmail` (compose falls back to `"admin@example.com"`) | ⚠️ Login is by email, and password reset mails go here — set a real inbox before the first boot. The trap it closes: §6 A. |
| `Authentication:Google:Enabled` / `:ClientId` | env vars (`Authentication__Google__Enabled`, `…__ClientId`) | Required for Google sign-in. **No client secret exists** — the app runs the GIS ID-token flow. `Enabled=true` with a blank `ClientId` fails startup; `Enabled=false` is silent, so omitting these ships social login switched off with no error. |
| `Auth:SessionHintCookieDomain` | `appsettings.Production.json` (`oxygenquiz.com`) | Domain of the readable `has_session` cookie. Must cover both `api.` and the SPA's host, or every reload signs everyone out. Empty (host-only) in dev and Docker. See [`../auth/session-hint.md`](../auth/session-hint.md) §5. |
| `Ai:ApiKey` | env var (`Ai__ApiKey`) | The fourth real secret, once AI generation is switched on. Blank with `Ai__Enabled=true` **switches the AI features off** — it does not fail startup; see the note below the table. |
| `Ai:Enabled` | env var (`Ai__Enabled`), else `appsettings.json` | Off by default. One switch for **both** AI features — quiz generation and the category-palette proposer. |
| `Ai:Vendor` | `appsettings.json`, or `Ai__Vendor` to differ per environment | Names an entry in `Ai:Vendors`. **The only value you change to swap vendor.** `openrouter-deepseek` everywhere since 2026-11-07 (was `groq`). An unknown name switches AI off rather than guessing. |
| `Ai:MonthlyBudgetUsd`, `Ai:DailyBudgetUsd` | `appsettings.json` ($25 / $2), overridden in the prod compose file ($4 / $0.50 since 2026-11-07) | Spend caps, checked against our own estimate at the vendor's list price. Keep the monthly cap **below the vendor key's own limit** (OpenRouter: $5), so ours trips first with a clean "unavailable" rather than the vendor's 402 reaching users as an outage. Raise both together with the key's limit. |
| `Ai:Vendors:<name>:*` | `appsettings.json` | The catalogue: `BaseUrl`, `Model`, `ReasoningEffort`, `ThinkingTokens` (a reasoning model's allowance, added to every call's output ceiling unless the call's effort is `none`), and both cost-per-million rates, as one unit. They are one decision, and grouping them is what stops half a vendor swap being possible. Entries not selected by `Ai:Vendor` are inert. |
| `Ai:ScreenshotImport:*` | `appsettings.json` | Screenshot import, **on** (`Enabled: true`, since 2026-12-09); per-image allowance, edge, read reasoning. Also needs a vendor entry with `AllowsImages: true`. See [`../quiz/screenshot-import.md`](../quiz/screenshot-import.md). |
| `Ai:BaseUrl`, `Ai:Model`, `Ai:ReasoningEffort`, the two cost rates | **resolved** from the selected `Ai:Vendors` entry | Outputs, not inputs. Setting them directly still works and warns at startup — it is the deprecated form. Costs stay ours to keep current: nothing checks them against the vendor, and both budget caps are enforced against them, which is why a rate of zero is now refused. |
| `Ai:Vendors:<name>:AllowsSourceMode` | `appsettings.json` | Whether that model may write from an author's own material (Source mode). False on both entries; the dialog shows the card disabled until a vendor with `true` is selected ([ADR 0037](../adr/0037-source-mode-writes-in-the-materials-language-and-opens-per-model.md)). |
| `Ai:Source:Enabled` | env var (`Ai__Source__Enabled`), else `appsettings.json` | On in `appsettings.json` since 2026-11-07. Grounding: Topic mode written from a Wikipedia article (English, Albanian), or a Microsoft Learn page for English technical topics, with Wikidata's facts under a Wikipedia article ([`../quiz/ai-quiz-generation-flow.md`](../quiz/ai-quiz-generation-flow.md) §2e). Keep it off on the free Groq entry — a grounded prompt is most of its per-minute tokens. Fact quizzes don't depend on it: they use no model. |
| `Ai:Source:MaxSourceChars`, `:MinSourceWords`, `:MaxCandidatesToOffer`, `:TimeoutSeconds`, `:CacheMinutes`, `:UserAgent` | `SourceOptions` code defaults | The article budget (6,000 characters), the stub floor, how many articles the author is offered, and the lookups' timeout and cache. |
| `Ai:Source:MicrosoftLearn:Enabled`, `:Endpoint` | `SourceOptions` code defaults | Learn on with grounding, asked only when Wikipedia isn't sure (ADR 0039); off on its own if Learn misbehaves. |
| `Ai:MaxConcurrentJobs`, `Ai:JobRetentionDays` | `AiOptions` code defaults (3, 7) | Background generation ([`../quiz/ai-quiz-generation-flow.md`](../quiz/ai-quiz-generation-flow.md) §3c): how many jobs run at once — the rest wait as *Queued* — and how long a finished job's row (questions and source text) is kept before the sweep deletes it — also how far back the wizard's *Recent generations* list reaches. |
| `Ai:Source:Broad:Enabled` | `appsettings.json`, else `SourceOptions` code default (on) | Broad topics ("General knowledge"): one small planning call, then several Wikipedia articles read as one source ([`../quiz/ai-quiz-generation-flow.md`](../quiz/ai-quiz-generation-flow.md) §2f, ADR 0045). **Off on a vendor with a small per-minute token allowance** — eight article openings are about 20,000 characters of prompt. Off, every topic is one subject again. |
| `Ai:Source:Broad:SubtopicsToAsk`, `:SubtopicsPerQuiz`, `:UsedMemoryDays`, `:MaxSources`, `:MinSources`, `:MaxCharsPerSource`, `:LookupConcurrency`, `:LookupBudgetSeconds`, `:PlanMaxOutputTokens`, `:PlanReasoningEffort`, `:PlanCacheMinutes` | `SourceOptions` code defaults | A pool of sixty subtopics asked for, fourteen drawn at random for each quiz, an author's earlier draws skipped for 14 days; at most twelve read, at least three or the quiz is written from memory; 1,800 characters an article; four lookups at a time inside 15 seconds; the plan's own ceiling (1,800 tokens), reasoning effort (`none`) and cache (12 hours). |
| `Ai:Source:WikidataFacts:Enabled`, `:MaxChars`, `:TimeoutSeconds` | `SourceOptions` code defaults | The facts under a Wikipedia article: on, at most 800 characters, 3-second timeout — past it the article goes alone. |
| `Ai:Source:TableFacts:Enabled`, `:ListPrefixes`, `:MaxFacts`, `:MaxTables`, `:MaxChars`, `:MaxRowChars`, `:MinRows`, `:MinFactsAlone`, `:TimeoutSeconds`, `:MaxPageBytes`, `:CacheHours` | `SourceOptions` code defaults | Rows from the topic's Wikipedia list article, read at generation time ([`../quiz/table-facts.md`](../quiz/table-facts.md), ADR 0051): on; English "List of" and Albanian "Lista e" (a language without a prefix gets none); 30 rows from at most 3 tables, at most 5,000 characters, 260 per row; tables of 4+ rows; 8+ rows to ground a topic alone; 8 s for search and page, pages up to 4 MB, parsed tables cached 24 h. **Off on a vendor with a small per-minute token allowance**, as `Broad` is. Two more Wikipedia requests per generation, inside Wikimedia's 200/min limit for an identified agent. |
| `Media:Storage` | env var (`Media__Storage=R2`) | `Disk` (default) or `R2`. Disk writes to `wwwroot/uploads/media` and is what tests and the E2E stack use (pinned in `e2e/support/stack.ts`). See [`../media/media-pipeline.md`](../media/media-pipeline.md) §6. |
| `Media:Disk:PublicBaseUrl` | `appsettings.Development.json`; env var elsewhere (`Media__Disk__PublicBaseUrl`) | Where disk storage's files are served from, e.g. `https://api.oxygenquiz.com/uploads/media`. **Required with `Storage=Disk`** for files stored outside a request — video cuts: without it a cut fails rather than get a relative URL that loads nothing. Set in development, the E2E stack and both compose files. See [`../media/video-cuts.md`](../media/video-cuts.md) §4, "Where the files are served from". |
| `Media:R2:AccountId`, `:AccessKeyId`, `:SecretAccessKey`, `:Bucket`, `:PublicBaseUrl` | env vars (`Media__R2__…`) | The R2 bucket and its public domain (`https://media.oxygenquiz.com`). **With `Storage=R2`, any blank one fails startup** — unlike AI, media has no "switched off" state a site could run in, so a broken bucket should stop the deploy, not the first upload. Setup: [`production-topology.md`](production-topology.md), "Media — R2 and free images". |
| `Media:UserQuota`, `Media:StaffQuota` (`DailyNew`, `StorageBytes`), `Media:MaxUnsavedPerUser`, size/length limits, grace periods | `MediaOptions` code defaults; override in `appsettings.json` or env | 15/day + 100 MB for Users, 200/day + 2.5 GB for Teachers and Admins, SuperAdmin unlimited; 50 unsaved uploads; 24 h / 7 d sweep graces. All in [`MediaOptions.cs`](../../OxygenBackend/QuizAPI/Services/Media/MediaOptions.cs). |
| `Media:Video:*` (`MaxSourceBytes`, `MaxSourceSeconds`, `MaxCutMs`, `MinPartMs`, `MaxShortEdge`, `MaxWaitingSources`, `MaxWaitingImports`, `DirectUploadMinutes`, `MaxConcurrentCuts`, `CutTimeoutSeconds`, `FfmpegPath`, `FfprobePath`) | `VideoOptions` code defaults; override in `appsettings.json` or env (`Media__Video__…`) | Video question videos: 200 MB / 3 min sources, ≤ 25 s cuts at 720p, 3 waiting uploads and 10 waiting free-video imports an account, one cut at a time, ffmpeg on PATH. See [`../media/video-cuts.md`](../media/video-cuts.md) §2; the R2 bucket's CORS rule and `incoming/` lifecycle rule are in [`production-topology.md`](production-topology.md). |
| `Media:Stock:PexelsApiKey` | dev: user-secrets; prod: `PEXELS_API_KEY` in `.env.prod` → `Media__Stock__PexelsApiKey` | Blank (default) switches Pexels off — image and free-video search leave Pexels out, and nothing fails. One key serves both. Key from pexels.com/api — new key issuance is paused there (checked 2026-11-09); a key issued before keeps working. See [`../media/media-pipeline.md`](../media/media-pipeline.md) §7. |
| `Media:Stock:PixabayApiKey` | dev: user-secrets; prod: `PIXABAY_API_KEY` in `.env.prod` → `Media__Stock__PixabayApiKey` | Blank (default) leaves Pixabay out of image and free-video search. Free key from pixabay.com/api/docs after signing in. See [`../media/free-video-sources.md`](../media/free-video-sources.md) §2.2. |
| `Media:Stock:MaxImportedVideoSeconds`, `:VideoDownloadTimeoutSeconds` | code defaults (`StockImageOptions`) | 600 and 180: the longest free video an author can import, and how long one import's download may take. NASA and Commons need no key. [`../media/free-video-sources.md`](../media/free-video-sources.md) §6. |
| `Media:Stock:WikimediaContact`, `:WikimediaAccessToken` | env vars (`Media__Stock__…`) | The contact (a URL or address) Wikimedia's API policy asks for in the User-Agent — default `https://oxygenquiz.com`; and an optional API token for when anonymous requests from the server's IP are rate-limited (429). |
| `Moderation:AutoHideThreshold`, `:AuthorEscalationCount`, `:AuthorWindowDays` | `ModerationOptions` code defaults; override in `appsettings.json` or env | 10 distinct reporters hide reported media or hold the quiz; a wrong-answer report leaves the author's hands after 5 reports or 7 days. In [`ContentReportService.cs`](../../OxygenBackend/QuizAPI/Services/Moderation/ContentReportService.cs); see [`../media/moderation.md`](../media/moderation.md). |
| `Associations:Rules:*` | `appsettings.json` (all optional — each missing key takes its code default) | Every tunable number of the Associations format: `ColumnBase`, `PerClosedTile`, `FinalBase`, `FinalPerCollectedColumn`, `DuelTurnSeconds`, `EndgameTurnsPerSeat`, `SoloDefaultBoardSeconds`, `SoloMinBoardSeconds`, `SoloMaxBoardSeconds`. **An invalid value fails startup** (`ValidateOnStart`) — unlike the AI settings above, because these have safe defaults, so a bad one can only be a deliberate edit gone wrong, and a game that runs on nonsense scoring is worse than a deploy that refuses. Changing them never alters a game already played: each game keeps the values it started with. See [`../quiz/associations.md`](../quiz/associations.md) §5. |

> **The AI settings do not fail startup, and the auth settings do.** That difference is deliberate.
> An unusable `Ai` section switches the AI features off, logs the reason at `Error`, and lets the
> rest of the API start — AI is one optional feature and nothing else depends on it, so refusing to
> boot would trade a small outage for a total one. `Authentication:Google:Enabled=true` with a blank
> `ClientId` still refuses to start. Reasoning in
> [`../adr/0004-ai-misconfiguration-disables-the-feature.md`](../adr/0004-ai-misconfiguration-disables-the-feature.md).
>
> The practical consequence: **after an AI config change, a working site is not proof it took.**
> Check the boot log — `docker compose -f docker-compose.prod.yml logs backend | grep '\[AI\]'`.
> `[AI] Ready — vendor "openrouter-deepseek", model … at …` is the line you want; the switched-off line names the
> key to fix.

---

## 5. How to inspect what's actually loaded

When in doubt, don't guess — look:

```bash
# The raw secrets file the compose feeds in:
cat ~/OxygenQuiz/.env.prod
grep -iE "ADMIN|SEED|JWT|POSTGRES" ~/OxygenQuiz/.env.prod   # NOTE: use | not / to OR terms

# Everything the running backend container actually has in its environment:
docker compose -f docker-compose.prod.yml exec backend printenv | grep -iE "SEED|JWT|CORS|POSTGRES|ASPNETCORE" | sed -E 's/(KEY|PASSWORD|Key|Password)=.*/\1=***/'

# What environment the app thinks it's in (also printed in the boot logs):
docker compose -f docker-compose.prod.yml exec backend printenv ASPNETCORE_ENVIRONMENT
```

> The `WARN "X variable is not set. Defaulting to a blank string"` messages you see on `logs`/`ps` are
> **cosmetic** — they only mean *your current shell* doesn't have the variable, not that the running
> container lacks it. They disappear when you include `--env-file .env.prod`. See runbook §3.

---

## 6. Real-world traps (both of which we hit)

**A. The admin email defaulted to `admin@example.com`.** Login is by **email**. The friendly
`kaloti…` admin email lives only in `appsettings.Development.json`, which prod doesn't load, and no
`Seed__AdminEmail` env var was set — so the seeder used its code default `admin@example.com`. Logging in
with the dev email returned 401. (And the admin is seeded **once**: changing `ADMIN_PASSWORD` later
doesn't touch an existing account — you'd have to reset the `PasswordHash` or delete-and-reseed.)
Fixed 2026-12-06: the prod compose file now passes `ADMIN_USERNAME` and `ADMIN_EMAIL` from
`.env.prod` through to the seeder, so a fresh database gets a real address.

**B. Stale values in `appsettings.Production.json` look scary but are inert.** (Historical: it
used to list old AWS CORS origins; it now lists the correct `oxygenquiz.com` /
`www.oxygenquiz.com` pair, so the trap described here no longer exists. The reasoning is kept
because the override mechanism is still worth understanding.) Because the compose injects `Cors__AllowedOrigins__*` env vars, those override the file at
runtime — so prod CORS is actually correct despite the misleading file. (Still worth fixing the file so
it doesn't mislead; tracked in [`known-issues.md`](known-issues.md).)

**The general lesson:** a "wrong-looking" value in a JSON file is only a real problem if **no higher
layer overrides it**. The dangerous settings are the ones with *no* env var and *no* entry in
`appsettings.Production.json`, because those silently fall through to the base file or a hard-coded
default.

---

## 7. Quick reference

- **Precedence (low → high):** `appsettings.json` → `appsettings.{Environment}.json` → user-secrets
  (dev) → environment variables (incl. `.env.prod`). Last one wins.
- **In production only these apply:** `appsettings.json` + `appsettings.Production.json` + env vars.
  `appsettings.Development.json` and user-secrets are **not** loaded.
- **Env var naming:** `Section__Key` for nesting, `Section__Key__0` for array items. In code, read with
  `Section:Key`.
- **Secrets in prod** come from `~/OxygenQuiz/.env.prod` (chmod 600), fed in via
  `docker compose --env-file .env.prod`.
- **To debug config:** `docker compose … exec backend printenv`.
