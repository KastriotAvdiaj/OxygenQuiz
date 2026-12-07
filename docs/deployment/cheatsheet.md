# Deploy Cheat Sheet

> One-page copy-paste reference for the **live** stack (design A: nginx on the host, backend +
> Postgres in Docker, frontend on Cloudflare Workers). What runs and why:
> [`production-topology.md`](production-topology.md). Note `production-runbook.md` documents a
> different, unadopted stack — don't mix the two.
>
> **Server since 2026-12-06: the netcup VPS** (`62.83.174.44`, user `kaloti`). The old Hetzner box
> (`deploy@89.167.23.147`) is gone. How the new one was built: [`server-setup.md`](server-setup.md).

## Backend (VPS, Docker)

```powershell
# 1. Desktop — push the change
dotnet build OxygenBackend\QuizAPI
git add -A && git commit -m "message" && git push
```

```bash
# 2. Connect (key-only; root and passwords can't log in)
ssh kaloti@62.83.174.44

# 3. Pull + rebuild + restart
cd ~/OxygenQuiz
git pull
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build

# 4. Verify
docker compose -f docker-compose.prod.yml logs --tail 20 backend   # expect "Now listening on: http://[::]:8080"
docker compose -f docker-compose.prod.yml ps
```

> **There is no manual database step — and that's deliberate, not an omission.** `Program.cs`
> runs `await context.Database.MigrateAsync()` at startup, before the app serves traffic, so
> step 3 applies every pending migration when the container boots. Never run `Update-Database`
> against production.
>
> What *isn't* automatic: **creating** the migration. `Add-Migration <Name>` on your desktop,
> then commit and push it — the server builds from the repo, so a migration that only exists on
> your machine never reaches production. `Update-Database` locally only touches your dev DB.
>
> If a migration fails, startup throws and the API refuses to serve (fail-fast, by design) —
> you'll see it in the step 4 logs as `Database migration/seeding failed`. Nothing backs the DB
> up first, so take a dump before deploying anything destructive (drops, renames, narrowing
> column types) — and copy it **off the server** (below). There is no automatic backup yet; the
> old server's database was lost with it.

### Backend extras

```bash
# Restart backend only (no rebuild)
docker compose -f docker-compose.prod.yml --env-file .env.prod restart backend

# Live logs (Ctrl+C to stop)
docker compose -f docker-compose.prod.yml logs -f backend

# Stop / start everything (down keeps volumes; NEVER use -v casually)
docker compose -f docker-compose.prod.yml down
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d

# Is the app answering locally?
curl -i -H "Host: api.oxygenquiz.com" http://localhost:5000/

# Nginx (after config changes)
sudo nginx -t && sudo systemctl reload nginx

# Database dump, then pull it to the desktop (run the scp in PowerShell)
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U postgres OxygenQuiz | gzip > ~/db-$(date +%F).sql.gz
#   scp kaloti@62.83.174.44:~/db-YYYY-MM-DD.sql.gz .
```

### Server upkeep

```bash
# Reboot waiting? (security updates install themselves daily, but never reboot)
ls /var/run/reboot-required 2>/dev/null && echo "reboot needed" || echo "no reboot needed"
sudo reboot                                   # at a quiet hour — containers come back on their own

# Disk, memory, swap
df -h / && free -h

# Who is knocking: SSH bans, firewall
sudo fail2ban-client status sshd
sudo ufw status verbose
```

Locked out of SSH? netcup Server Control Panel → the server → **Screen**: a console that works
without SSH. Log in as `kaloti` (or root, password in the password manager).

## Frontend (Cloudflare Workers — no VPS)

**The normal path is a push to `main`.** Cloudflare Workers Builds is connected to the GitHub repo:
a push to `main` builds (`npm run build`) and deploys (`npx wrangler deploy`) on Cloudflare's side,
live on oxygenquiz.com in a couple of minutes. A push to **any other branch** only uploads a preview
version (`npx wrangler versions upload`) — it never changes the live site.

```powershell
git push origin main   # builds + deploys live
```

Manual deploy from the desktop (only when you need to skip the Git build — it replaces whatever
`main` put live, until the next push to `main` replaces it again):

```powershell
npm run build          # tsc + bundle into dist/
npx wrangler deploy    # ships dist/ live to oxygenquiz.com
```

Then hard-refresh `oxygenquiz.com` (Ctrl+Shift+R) — stale look = browser cache, not a failed deploy.

The deploy also ships a small Worker script (`worker/index.js`) that runs **only** on
`/play/shared/*` (link previews), `/q/*` (quiz listings) and `/sitemap.xml`; everything else is plain
static files. What it does, the `_headers`/`robots.txt` files and how to test it locally:
[`frontend-worker.md`](frontend-worker.md).

**Closing the site** ("Coming back soon" on every page, e.g. while the server is down for billing):
`MAINTENANCE: "on"` plus `run_worker_first: true` in `wrangler.jsonc`, pushed to `main`; reopen by
reverting that commit — [`frontend-worker.md`, "Maintenance mode"](frontend-worker.md#maintenance-mode).
**Getting in while it's closed:** open `https://oxygenquiz.com/?preview=<PREVIEW_SECRET>` once; that
browser sees the real site for 7 days (`?preview=off` ends it). The secret is a Worker secret, in the
password manager — [`frontend-worker.md`, "Preview pass"](frontend-worker.md#preview-pass).

⚠️ Backend rebuild does NOT deploy frontend changes, and vice-versa — a push to `main` deploys only the frontend; the API still needs the VPS `git pull` + rebuild. A manual `wrangler deploy` ships whatever is already in `dist/` — always `npm run build` first. Every deploy replaces the whole site with one build, so deploy from `main` (with everything merged), never from a feature branch. A failed Cloudflare build shows only in the Cloudflare dashboard — the site just keeps the last good build — so CI runs the same `npm run build` (`tests.yml`, *Production build*); a red check there means the push won't go live.

## Quick reference

| What | Where |
|---|---|
| Server | netcup VPS Lite 1 G12s, Nuremberg, Debian 13 — `kaloti@62.83.174.44` (key-only, root/password login disabled) |
| Panel | netcup Server Control Panel — **Screen** tab is the emergency console |
| Repo on server | `~/OxygenQuiz` |
| Secrets | `~/OxygenQuiz/.env.prod` (chmod 600; `.env` links to it) — **copy in the password manager** |
| API | `https://api.oxygenquiz.com` (Cloudflare → Nginx :443 → backend :5000) |
| Frontend | Cloudflare Workers, `oxygenquiz.com` |
| Media | Cloudflare R2, bucket `oxygenquiz-media-prod`, served at `https://media.oxygenquiz.com` |
| Firewall | `ufw` + fail2ban on the box; netcup Firewall Policies in front (80/443 from Cloudflare only) |
