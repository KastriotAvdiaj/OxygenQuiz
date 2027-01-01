# Getting Started — Required Software & Setup

This guide lists everything you need to install to run **OxygenQuiz** after cloning it
from Git, and walks through both the quick (Docker) and manual setup paths.

The project has three parts:

- **Frontend** — React 18 + Vite 5 (TypeScript) at the repo root (`src/`).
- **Backend API** — ASP.NET Core (.NET 8) in `OxygenBackend/QuizAPI`.
- **Database** — PostgreSQL, and MongoDB for messages between friends only
  ([`mongodb.md`](data/mongodb.md)).

> **Looking for how a feature works?** [`FEATURES.md`](FEATURES.md) lists every feature with the doc that
> explains it. Why something is the way it is: [`adr/`](adr/).

> **Looking for production, not local setup?** This file covers running OxygenQuiz on your own
> machine. For how it is deployed, start at
> [`deployment/production-topology.md`](deployment/production-topology.md) — it describes the stack
> that actually runs and is the authority whenever the deployment docs disagree (several do).
> Then: [`deployment/cheatsheet.md`](deployment/cheatsheet.md) for day-to-day commands,
> [`deployment/configuration.md`](deployment/configuration.md) for how config is layered, and
> [`deployment/known-issues.md`](deployment/known-issues.md) for the deferred-fix backlog, and
> [`deployment/search-visibility.md`](deployment/search-visibility.md) for how the site shows up in
> Google and what is still to do.

---

## Required software

| Software | Version | Needed for | Notes |
|---|---|---|---|
| **Git** | any recent | Cloning the repo | — |
| **.NET SDK** | **8.0** | Building/running the API | `dotnet --version` should report 8.x |
| **Node.js** | **20 LTS** (18+ works) | Building/running the frontend | Vite 5 requires Node 18+; the Docker image uses Node 20 |
| **npm** | bundled with Node | Frontend dependencies | `package-lock.json` is committed — use `npm ci` for a clean install |
| **PostgreSQL** | **15** | Primary database | Schema **migrates and seeds automatically** on first API start |
| **MongoDB** | 8 | Messages between friends | Optional: without it everything else works. In `docker-compose.dev.yml` ([`mongodb.md`](data/mongodb.md)) |
| **ffmpeg** (with ffprobe) | recent | Video questions: uploading, importing and cutting videos | `winget install Gyan.FFmpeg` / `brew install ffmpeg` / `apt install ffmpeg`, then **restart the terminal or IDE** so the API sees it on PATH. Without it the rest of the app runs; a video import says *ffmpeg isn't installed*. Or point `Media:Video:FfmpegPath` / `FfprobePath` at the files. The Docker image includes it |
| **Docker + Docker Compose** | recent | *Optional* | One-command setup of databases + both apps |
| **An IDE** | — | Development | Visual Studio 2022 recommended for the backend; VS Code / Rider also fine |

You do **not** need to install EF Core tools or run migrations by hand — the API applies
pending migrations and seeds reference data (roles, permissions, a default admin, the starter
categories, difficulties and languages — ADR 0052 — and, in Development, sample questions) on startup.

> The data export/import feature adds two NuGet packages, **ClosedXML** and **CsvHelper**.
> These restore automatically on `dotnet restore` / first build — no manual step.

---

## Option A — Docker Compose (quickest)

Spins up PostgreSQL, the API, and the frontend together.

```bash
docker compose up --build
```

- Frontend → http://localhost:5173
- API → http://localhost:5000
- PostgreSQL → localhost:5432

The Postgres connection string, dev-only secrets and CORS origin are injected by
`docker-compose.yml`, so no extra config is needed for a first run. The frontend image is built
against the local API (the `VITE_API_URL` build arg) and served by nginx with a single-page-app
fallback (`docker/nginx-spa.conf`), so deep links and refreshes work. Sign in with
`Seed:AdminEmail` from `appsettings.Development.json` and the password `admin`.

---

## Option B — Run locally (without Docker)

### 1. Database

Have a PostgreSQL 15 server running. Connection strings and other secrets are **not** committed
to `appsettings.json` — supply them via .NET **user-secrets** for local dev (the project already
has a `UserSecretsId`). The app fails fast at startup if a required value is missing. At minimum:

```bash
cd OxygenBackend/QuizAPI
dotnet user-secrets set "ConnectionStrings:PostgresConnection" "Host=localhost;Port=5433;Database=OxygenQuiz;Username=postgres;Password=<your-pw>"
dotnet user-secrets set "Jwt:Key" "$(openssl rand -base64 48)"
dotnet user-secrets set "Seed:AdminPassword" "<admin-pw>"
```

> `MongoDBConnection` is already set for development. Without MongoDB running, only messages between friends
> are unavailable ([`mongodb.md`](data/mongodb.md)).

Note the default Postgres port here is **5433**, not the standard 5432. The full list of required
keys is in `OxygenBackend/QuizAPI/appsettings.example.json`; how the config files, user-secrets
and environment variables layer is in [`deployment/configuration.md`](deployment/configuration.md). The `OxygenQuiz` database is created/migrated automatically the first time the API runs.

**Run the databases in Docker (recommended):** a `docker-compose.dev.yml` at the repo root brings
up PostgreSQL (port 5433) and MongoDB (27017, for messages between friends) on the ports the
development settings expect — no app images, just the databases:

```bash
docker compose -f docker-compose.dev.yml up -d     # start both
docker compose -f docker-compose.dev.yml down      # stop
docker compose -f docker-compose.dev.yml down -v   # stop + delete data
```

### 2. Backend API

```bash
cd OxygenBackend/QuizAPI
dotnet restore
dotnet run
```

The API starts on **https://localhost:7153** (with `/api` as the route prefix) and applies
migrations + seeding on boot. Or open `OxygenBackend/QuizAPI/QuizAPI.sln` in Visual Studio
2022 and press F5.

### 3. Frontend

From the repo root:

```bash
npm ci          # or: npm install
npm run dev
```

The dev server runs at **https://localhost:5173**. The API base URL comes from
`.env.development` (`VITE_API_URL=https://localhost:7153/api`).

> **HTTPS dev certificate:** the `dev` script runs Vite with HTTPS and expects
> `./certs/cert.crt` and `./certs/cert.key`. `certs/` is gitignored, so generate them with
> mkcert (`mkcert -cert-file certs/cert.crt -key-file certs/cert.key localhost`), point the `SSL_CERT_FILE` /
> `SSL_KEY_FILE` values in the `dev` script at the existing files, or remove the
> `HTTPS=true ...` flags to run over plain HTTP during local development.

---

## First login

The seeder creates a default administrator account on first run, from `Seed:AdminUsername`
(in `appsettings.Development.json`) and `Seed:AdminPassword` (the user-secret you set above).
Change the password after your first sign-in.

## AI features

AI quiz generation and the category-palette proposer run inside the API — there is no separate
AI service. Without an `Ai:ApiKey` they fall back to a built-in fake provider, so both work
offline. See [`quiz/ai-quiz-architecture.md`](quiz/ai-quiz-architecture.md).

---

## Quick checklist

1. Install **.NET 8 SDK**, **Node 20**, and **PostgreSQL 15** (plus Docker if you prefer Option A).
2. Clone the repo.
3. Start PostgreSQL and set the connection string, JWT key and admin password with `dotnet user-secrets` (Option B, step 1).
4. `dotnet run` in `OxygenBackend/QuizAPI` → API on https://localhost:7153.
5. `npm ci && npm run dev` at the repo root → app on https://localhost:5173.
6. Sign in with the seeded admin account.
