# Production topology — what actually runs

**Read this before any other deployment doc.** The repo contains two production designs and only
one of them has ever been deployed. Every contradiction you will find between the deployment
documents comes from that, so this file states which is which and is the authority when they
disagree.

Verified against the live server on 2026-08-29 (`docker ps`, `systemctl status nginx`,
`git status`, and the running container's port map).

**New server since 2026-12-06.** The API moved from the Hetzner VPS (`89.167.23.147`, gone with its
database) to a netcup VPS, `62.83.174.44`, with the same design A and an empty database. How that box
was built, step by step: [`server-setup.md`](server-setup.md). Where a fact below dates from the old
server, it says so.

---

## The live stack (design A)

```
                    Cloudflare
                        │
      ┌─────────────────┴──────────────────┐
      │                                    │
  oxygenquiz.com                    api.oxygenquiz.com
  (www.* → 301 to apex)                     │
      │                                     │
  Cloudflare Workers                   netcup VPS
  (worker name: "oxygenquiz")               │
  Git build on push to main:           nginx (host package, systemd)
  npm run build + wrangler deploy      TLS termination + reverse proxy
                                            │
                                       127.0.0.1:5000
                                            │
                                    ┌───────┴────────┐
                                    │ Docker         │
                                    │  backend  ─────┼──> postgres:15
                                    │  (:8080)       │
                                    └────────────────┘
```

Facts that pin this down, so a future reader can re-verify rather than trust the diagram:

| | |
|---|---|
| Compose file in use | **`~/OxygenQuiz/docker-compose.prod.yml`** — the one at the repo ROOT |
| Containers | `oxygenquiz-backend-1`, `oxygenquiz-postgres-1`. **No Caddy container.** |
| Backend port | `127.0.0.1:5000 -> 8080` — localhost only, never exposed publicly |
| TLS / reverse proxy | **nginx**, installed on the host as a system package (`systemctl status nginx`), *not* in Docker. Caddy is not installed at all. |
| Frontend host | **Cloudflare Workers**, not the VPS. The VPS serves no static files. |
| `www.oxygenquiz.com` | **301 to the apex**, query string kept — a Cloudflare Redirect Rule ("Redirect from WWW to root", `https://www.*` → `https://${1}`), since 2026-10-20. The DNS record is a proxied `CNAME → oxygenquiz.com` and must stay proxied: the rule only sees proxied traffic, and there is no origin behind it (the apex's Worker custom domain covers the apex only — without the rule, `www` answers 522). |
| Frontend → API | `VITE_API_URL=https://api.oxygenquiz.com/api`, baked into the bundle at build time (`.env.production`) |

Because the frontend is on Workers and the API is on the VPS, **every browser call is
cross-origin**. `Cors__AllowedOrigins__*` is load-bearing, not a formality: get it wrong and the
SPA cannot even read `/api/Authentication/auth-config`, so the social-login buttons never render.

### Where configuration lives

The live compose file has **no `env_file:` directive.** Config is set inline in the backend's
`environment:` block, and three secrets are pulled in by `${...}` interpolation:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
```

`--env-file` supplies **interpolation only** — it does not put variables inside the container.
`~/OxygenQuiz/.env.prod` therefore holds just the values referenced as `${...}`
(`POSTGRES_PASSWORD`, `JWT_KEY`, `ADMIN_PASSWORD`, `ADMIN_USERNAME`, `ADMIN_EMAIL`, and any secret you
add the same way). The two `ADMIN_*` names are read only when the SuperAdmin is first seeded.
Everything else the backend reads must be written as an explicit `- Key__Sub=value` line in the
compose file. **Adding a variable to `.env.prod` alone does nothing** unless something in the
compose file references it.

### Forgetting `--env-file` on `up -d` breaks production

Compose interpolates an unset `${...}` to a **blank string**, not an error. So an `up -d` without
the flag recreates the stack with a blank `POSTGRES_PASSWORD`, `JWT_KEY`, `ADMIN_PASSWORD` and
every API key — and the backend's `Jwt:Key` guard then refuses to start at all. The
`WARN … variable is not set` lines are harmless noise on read-only commands like `logs`, `ps` and
`exec`, which is exactly what makes them easy to stop reading; on `up` they are the last warning
before an outage.

Compose reads a file named literally `.env` automatically. Making that the same file removes the
trap rather than relying on remembering:

```bash
ln -s .env.prod ~/OxygenQuiz/.env
```

Every compose command then resolves the secrets with or without the flag, and the warnings stop.
`.env` is in `.gitignore`, so the link is never committed.

**This link is in place** (made when the netcup server was set up, 2026-12-06; the old server had it
from 2026-09-03), so `.env` and `.env.prod` are one file — edit either name. The `--env-file .env.prod`
in the commands here is kept as a belt-and-braces habit, not a requirement. The `.env.development`
and `.env.production` beside them are the **frontend's** Vite files, tracked in git; Compose never
reads them.

### What is tracked, and what is not

As of `64f399e8` (2026-08-31) the live compose file **is in version control**, at the repo root as
`docker-compose.prod.yml`, byte-identical to the server's copy, alongside
`deploy/nginx/api.oxygenquiz.com.conf`. The path on the server did not change, so the deploy
command is unchanged. Earlier revisions of this file said the compose file was untracked and told
you to commit it — that was true when it was written and is the change that has since landed.

`~/OxygenQuiz/.env.prod` remains untracked **on purpose** — it holds the secrets. It is the one file
a rebuild loses: the old server's copy was the only one and went with it (2026-12). **A copy of the
whole file lives in the password manager** — update it whenever the server's copy changes.

The two copies can still drift: nothing enforces that the server's compose file matches the
committed one. Edit the tracked file, commit, `git pull` on the server, and re-run the deploy
command — rather than editing the server's copy in place. To check they agree:

```bash
ssh kaloti@62.83.174.44 'cd ~/OxygenQuiz && git status --short docker-compose.prod.yml && git log --oneline -1'
```

---

## Locking the edge — real client IP, and the origin firewall

Two separate jobs, done in this order. The first is what makes the rate limiter and the audit log see
real visitors ([ADR 0027](../adr/0027-the-client-ip-is-resolved-at-nginx.md)); the second keeps
everything except Cloudflare off the box.

### 1. Real client IP (Nginx) — before the backend that needs it

The backend from 2026-10-17 reads the visitor's address from what Nginx hands it. **Reload Nginx
first, then rebuild the backend.** In the other order the backend reads an old Nginx's appended
`X-Forwarded-For`, takes the last hop — a Cloudflare edge — and puts many visitors in one bucket.

```bash
ssh kaloti@62.83.174.44
cd ~/OxygenQuiz && git pull

# a. The Cloudflare ranges snippet (writes /etc/nginx/snippets/cloudflare-real-ip.conf, tests, reloads)
sudo mkdir -p /etc/nginx/snippets
sudo bash deploy/nginx/update-cloudflare-ips.sh

# b. The site config that includes it and overwrites X-Forwarded-For
sudo cp deploy/nginx/api.oxygenquiz.com.conf /etc/nginx/sites-available/api.oxygenquiz.com
sudo nginx -t && sudo systemctl reload nginx

# c. Only now, the backend
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

**Check:** do something audited (e.g. edit a quiz) and look at the newest audit-log entry. It should
show your own public IP, not a Cloudflare address (`104.16–31.x`, `172.64–71.x`, `162.158–159.x`, …).

Cloudflare's ranges change rarely, with notice. Re-run step **a** after an announcement, or add the
monthly cron line at the top of `update-cloudflare-ips.sh`. It refuses to write a short list.

### 2. Origin firewall — 80/443 from Cloudflare only

**Done on the netcup server 2026-12-07, in `ufw`** (the old Hetzner server used the Hetzner Cloud
Firewall from 2026-10-18). Without it the API answers at its bare IP and skips Cloudflare's
protection — including the rate limiter, which trusts the client IP Nginx hands it.

`ufw` is enough here because what it guards on 80/443 is nginx, a host process: the usual reason to
filter at the provider instead — Docker writing iptables rules that bypass `ufw` — applies only to
ports a container publishes, and the backend publishes on `127.0.0.1` alone. The commands are in
[`server-setup.md`](server-setup.md) step 11. netcup's own firewall (SCP → **Firewall Policies**)
could carry the same rules a layer further out; it isn't used.

The rules:

| Rule | Protocol / port | Source |
|---|---|---|
| SSH | TCP 22 | Any IPv4, Any IPv6 (key-only login; narrow to your IP if it's static) |
| HTTPS | TCP 443 | Cloudflare's ranges — every line of https://www.cloudflare.com/ips-v4 and /ips-v6 |
| HTTP | TCP 80 | The same Cloudflare ranges |

Port 80 stays, Cloudflare-only: in Full (strict) mode Cloudflare reaches the origin with the scheme the
visitor used, so an `http://` request reaches 80 unless **SSL/TLS → Edge Certificates → Always Use
HTTPS** is on.

**Always Use HTTPS is on (2026-10-18).** Before it, `http://oxygenquiz.com` was served over plain
HTTP with a 200 — the Worker has no redirect of its own — while `http://api…` was redirected by
Nginx's port-80 block. Now Cloudflare answers every `http://` request in the zone with a 301 to
`https://` at the edge, and Nginx's redirect is never reached. Its dashboard warning about redirect
loops doesn't apply here: a loop needs SSL mode **Flexible** (Cloudflare → origin over HTTP, origin
redirects to HTTPS, repeat). This zone is **Full (strict)** — keep it that way; switching to Flexible
with this on is what would produce `ERR_TOO_MANY_REDIRECTS`. Check: `curl.exe -I http://oxygenquiz.com`
→ `301`, `Location: https://oxygenquiz.com/`.

**Check** from Windows. In PowerShell `curl` is an alias for `Invoke-WebRequest` and doesn't take
curl's flags, so call the real binary, `curl.exe`:

```powershell
curl.exe -k -i -m 10 https://62.83.174.44/ -H "Host: api.oxygenquiz.com"
```

Any HTTP response (even a 404) means the origin is reachable directly; after the lockdown it should
time out. `https://api.oxygenquiz.com` must still work, the site must log in, and a multiplayer match
must connect (WebSockets). If something is wrong, the SCP's **Screen** console reaches the server
regardless of any firewall.

When Cloudflare announces new ranges, update this rule as well as the Nginx snippet.

### 3. Optional: a rate-limiting rule at Cloudflare

Drops floods on the login endpoints before they reach the VPS. Cloudflare dashboard →
**Security → WAF → Rate limiting rules** → Create:

- **If incoming requests match:** hostname equals `api.oxygenquiz.com` *and* URI path starts with
  `/api/Authentication/` (Cloudflare compares case-sensitively; this is the casing the API routes use)
- **Counting characteristic:** IP
- **Rate:** 30 requests per 10 seconds → **Block** for 10 seconds (the free plan's fixed period)

The app's own `auth` policy (20 a minute per IP) stays — this is the outer layer, sized to catch
floods, not to replace it.

## The unadopted stack (design B) — `deploy/`

`deploy/docker-compose.prod.yml`, `deploy/Caddyfile` and `deploy/.env.example` describe a
*different* deployment: a third container, **Caddy**, terminating TLS **and** serving the SPA from
`deploy/frontend-dist`, replacing both nginx and Cloudflare Workers. It reads config from
`deploy/.env` through `env_file:`.

It was authored two days after design A went live and **has never been deployed.** It is not
wrong, it is unbuilt. Treat everything under `deploy/` as a proposal.

Concretely, if you are looking at design B's files: `deploy/.env` does not exist on the server and
nothing reads it; `cp .env.example .env` configures nothing today.

### Which docs describe which

| Document | Describes |
|---|---|
| **This file** | A — live. The authority when these disagree. |
| `configuration.md` | A — live (`.env.prod`, `--env-file`). Backend config layers only; says nothing about frontend or infra config. |
| `cheatsheet.md` | A — live. The shortest path for a routine deploy. |
| `server-setup.md` | A — live. How the current (netcup) server was built, step by step; the rebuild guide. |
| `infrastructure.md` | A — live. The "why it's built this way" map. |
| `deployment-runbook.md` | A — live. Copy-paste server commands. |
| `deployment.md` | A — pre-launch *reasoning*, not the deployed state. Kept for the choices behind the design. |
| `deployment-progress.md` | A — a **log that stops at 2026-07-04**, on the old Hetzner server. History, not current state. |
| `vps-launch-checklist.md` | A — **historical**. Says Cloudflare *Pages*; the SPA is on *Workers*. Its DNS/TLS/hardening sequence is still sound. |
| `production-runbook.md` | **B — unadopted.** Its "Caddy + backend + Postgres on one VPS, frontend served by Caddy" topology is design B. |
| `deploy/.env.example` | **B — unadopted.** A useful *catalogue* of settings, but the file it tells you to create is not read by the live stack. |

---

## Adding a backend setting in production

1. If it is a secret, add it to `~/OxygenQuiz/.env.prod` as a plain name (`AI_API_KEY=…`).
2. Add an explicit line to the backend's `environment:` block in
   `~/OxygenQuiz/docker-compose.prod.yml`, referencing the secret if there is one:
   `- Ai__ApiKey=${AI_API_KEY}`. Non-secrets are written inline.
3. `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d`
4. **Verify it reached the process**, rather than assuming:
   ```bash
   docker compose -f docker-compose.prod.yml exec backend printenv | grep -E 'Ai__|Authentication__' | sed -E 's/(Key|Secret|Password)=.*/\1=***/'
   curl -s https://api.oxygenquiz.com/api/Authentication/auth-config
   ```
   The second command is the better check: it proves the value reached the app *and* that nginx
   and CORS are passing it through to where the SPA reads it.
5. Commit the compose-file change. The compose file is tracked (see above), so the durable
   sequence is: edit it here → commit → `git pull` on the server → re-run the deploy command.

### Worked example: turning the AI features on

`Ai:Enabled` is a **single switch for both AI features** — AI quiz generation and the
category-palette proposer share one `Ai` section, one vendor, one key and one budget. There is no
second flag for the palette helper.

**The vendor is not something production sets.** It lives in the `Ai:Vendors` catalogue in
`appsettings.json` and is selected by `Ai:Vendor`, so development and production run the same
vendor by construction. Production supplies only what is secret or environment-specific:

1. `~/OxygenQuiz/.env.prod` — add the secrets:

   ```
   AI_API_KEY=<your vendor key>
   GOOGLE_CLIENT_ID=<the OAuth Web application client id>
   ```

2. Root `docker-compose.prod.yml`, backend `environment:` block — add the referencing lines.
   Without these the names in `.env.prod` reach nothing:

   ```yaml
       - Ai__Enabled=true
       - Ai__ApiKey=${AI_API_KEY}
       - Authentication__Google__Enabled=true
       - Authentication__Google__ClientId=${GOOGLE_CLIENT_ID}
   ```

   That is the whole change. To run a **different** vendor in production than in development, add
   `- Ai__Vendor=groq` — one value, naming a catalogue entry. Overriding `Ai__BaseUrl` /
   `Ai__Model` / the cost rates individually still works and is warned about at startup; it is the
   form the catalogue exists to retire, because the five values must move together and setting some
   of them mis-prices the ledger silently.

3. Deploy and verify:

   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
   docker compose -f docker-compose.prod.yml exec backend printenv | grep -E 'Ai__|Authentication__' | sed -E 's/(Key|Secret|Password)=.*/\1=***/'
   curl -s https://api.oxygenquiz.com/api/Authentication/auth-config
   ```

   The `sed` blanks every key, secret and password, so the output is safe to paste into a chat
   or an issue — without it, `printenv` prints them in full (an OpenRouter key was rotated for
   exactly that on 2026-11-07).

   `GET /api/quiz/ai-quota` (authenticated) is the end-to-end check for AI: its `enabled` field
   answers "would a generation actually be attempted" — configuration, kill switch *and* spend caps
   — and it reports the active model id, which is how you confirm which vendor you are really on.

**A broken AI configuration does not stop the API.** Since `0004`, an unusable `Ai` section
switches the AI features off, logs the reason at `Error` on boot, and lets everything else start.
So after a config change, *check the logs* — a working site is no longer proof the AI settings took:

```bash
docker compose -f docker-compose.prod.yml logs backend | grep '\[AI\]'
```

`[AI] Ready — vendor "openrouter-deepseek", model … at …` is what you want. `[AI] The AI features are switched
off because …` names the key to fix. The auth-provider guards still fail startup outright — an
enabled provider with a blank `ClientId` will not boot — so the two behave differently on purpose;
`docs/adr/0004-ai-misconfiguration-disables-the-feature.md` explains which failures earn which.

## Media — R2 and free images

Question and quiz media ([`../media/media-pipeline.md`](../media/media-pipeline.md)). The root
compose file already has every media line, each with a default, so **a deploy with nothing new in
`.env.prod` still starts**: files go to the `uploads` volume and are served from the API's own
origin, Wikimedia Commons runs without a token, Pexels is off. Turning each part on is `.env.prod`
only.

### Moving storage to R2 (once)

**Done on the netcup server, 2026-12-07** (before the first upload, so nothing is on the disk).

1. **Bucket.** Cloudflare dashboard → R2 → create `oxygenquiz-media-prod` (and
   `oxygenquiz-media-dev` for development). Location hint: Europe.
2. **Public domain.** Bucket → Settings → Custom Domains → `media.oxygenquiz.com`. It must not be the
   API's host: a file served from the API's origin could act as the API.
3. **CSAM scanning.** The zone → Caching → Configuration → CSAM Scanning Tool → enable, with an email
   for notifications. Free; it blocks a match with a 451. The legal floor for hosting user images —
   do it before opening uploads to the public.
4. **API token.** R2 → Manage API tokens → *Object Read & Write*, scoped to the bucket. Note the
   Access Key ID, the Secret Access Key and the account id.
5. **`~/OxygenQuiz/.env.prod`:**
   ```
   MEDIA_STORAGE=R2
   R2_ACCOUNT_ID=<account id>
   R2_ACCESS_KEY_ID=<access key id>
   R2_SECRET_ACCESS_KEY=<secret>
   ```
   (`R2_BUCKET` only if the bucket isn't `oxygenquiz-media-prod`.) **With `MEDIA_STORAGE=R2` a blank
   R2 value stops the API at startup** — on purpose; read `docker compose … logs backend`.
6. Deploy and verify:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
   docker compose -f docker-compose.prod.yml exec backend printenv | grep Media__Storage
   ```
   Then add an image to a question in the builder and save: its URL must start with
   `https://media.oxygenquiz.com/images/`.

Files uploaded while storage was Disk stay on the `uploads` volume and keep working; only new
uploads go to R2. (The old server's pre-pipeline image files and their clean-up went with it.)

### Video question videos (once, with R2)

The source video goes from the author's browser straight to the bucket on a signed URL
([`../media/video-cuts.md`](../media/video-cuts.md) §3), so the bucket needs two settings the images
never did. ffmpeg itself is in the API image (`OxygenBackend/QuizAPI/Dockerfile`); nothing to install.

1. **CORS.** Bucket → Settings → CORS policy:
   ```json
   [{ "AllowedOrigins": ["https://oxygenquiz.com"], "AllowedMethods": ["PUT"],
      "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
   ```
   Without it the browser's PUT fails before it starts, and the editor says the video couldn't be
   uploaded.
2. **Lifecycle rule.** Bucket → Settings → Object lifecycle rules → *Delete uploaded objects* after
   **1 day** for the prefix **`incoming/`**. It removes uploads that were started and never
   completed, which have no row for the sweep to find; completed sources are swept at 24 h anyway.
3. Verify: in the builder, add a Video question, upload a short clip and *Use this
   cut*; within seconds the editor says *Video ready*, and its stop frame loads from
   `https://media.oxygenquiz.com/images/`.

### Free images (Wikimedia Commons, Pixabay, Pexels, NASA)

- **Wikimedia token** (optional; set it if the picker says "Wikimedia Commons is busy"): create an
  owner-only OAuth 2.0 consumer for Wikimedia Commons with *Basic rights* only at
  meta.wikimedia.org → `Special:OAuthConsumerRegistration/propose/oauth2`, and put its **access
  token** in `.env.prod` as `WIKIMEDIA_ACCESS_TOKEN=…`. Use a separate consumer for development
  (user-secrets `Media:Stock:WikimediaAccessToken`), so either can be revoked alone.
- **Pexels key:** `PEXELS_API_KEY=…` from pexels.com/api. *As of 2026-10-25 Pexels has paused new
  keys;* without one the picker and AI pictures use the other sources. Once you have a key, Pexels lifts
  its 200-an-hour limit after seeing the credit — send screenshots of an imported image's credit in
  the editor and of the ⓘ open at play time.
- **Pixabay key:** `PIXABAY_API_KEY=…` — free, shown at pixabay.com/api/docs once signed in. Used for
  the image picker, AI pictures and free videos; without it Pixabay is left out of all three. NASA needs
  no key. See [`../media/free-video-sources.md`](../media/free-video-sources.md) §2.2.

Both take effect on the next `up -d` with `--env-file .env.prod`.

---

## Migrating to design B, if you ever do

Not recommended casually — Cloudflare in front of the frontend is a real benefit you would be
giving up, and the two designs differ in who serves the SPA, who terminates TLS, and how config is
supplied. If you do: build the SPA into `deploy/frontend-dist`, create `deploy/.env` from
`.env.example`, move the inline `environment:` values into it, stop nginx, point DNS at the box,
and delete the root compose file in the same change. Half-migrating gives you two things
competing for :443.
