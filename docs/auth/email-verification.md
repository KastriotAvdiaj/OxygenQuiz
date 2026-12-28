# Email verification — design

> **Status: implemented (2026-06-21) — soft gate, with a dev email sender.**
> Wired end-to-end: `EmailConfirmed` flag + `EmailVerificationTokens` table (migration
> `AddEmailVerification`, which backfills existing users to confirmed), `IEmailSender`
> (`LoggingEmailSender` in development; `BrevoEmailSender` takes over automatically once
> `Email:Brevo:ApiKey` is set — see [`password-reset.md`](password-reset.md) §7 for the DNS and
> key steps that remain),
> `verify-email` / `resend-verification` endpoints, the `/confirm-email` page, and the
> app-wide "confirm your email" banner with resend.
>
> **Not yet done (optional follow-up):** action-gating — blocking hosting a lobby / publishing
> a public quiz / exporting reports until confirmed. Today the gate is purely the banner nudge.

## The problem

Today an email address is **never verified**. Someone can sign up with
`anyone@gmail.com` — or an address they don't own — and get a fully working account
immediately. The only two checks are:

| Check | Where | What it actually proves |
|-------|-------|-------------------------|
| **Format** (syntax) | `[EmailAddress]` on `DTOs/Authentication/SignupDTO.cs`; `EMAIL_REGEX` in `src/pages/UserRelated/Signup/api/check-availability.ts` | It *looks* like an email. Rejects `notanemail`. |
| **Uniqueness** | `EmailExistsAsync` in `Services/AuthenticationService/AuthenticationService.cs` (`SignupAsync`); `useEmailAvailability` (field `emailAvailable`) | It isn't already registered. **This is a duplicate check, not proof the inbox is real.** |

`SignupAsync` creates the user and immediately mints tokens. The "welcome" message it
sends is an **in-app notification** (the bell), not an email. The backend has **no email
sender at all**, and we use a custom BCrypt scheme — **not ASP.NET Identity** — so there's
no built-in `EmailConfirmed` / `RequireConfirmedEmail` to lean on.

## Goal & non-goals

**Goal:** prove the person signing up can receive mail at the address they gave, and
record that fact (`EmailConfirmed`).

**Non-goals:** password reset — now built, see [`password-reset.md`](password-reset.md), and it reuses this feature's email sender and token pattern,
changing the auth/token scheme, magic-link login.

## The approach: double opt-in confirmation link

The only reliable proof of ownership is a **round-trip**: email a one-time link to the
address, and only mark it confirmed when the user clicks it. Everything else (MX lookups,
SMTP probes) is a guess and is treated as an *optional pre-filter*, never as verification.

```
signup ──> create user (EmailConfirmed = false)
       ──> generate one-time token, store hash, send email
                                   │
   user clicks link in inbox ──> POST /verify-email { token }
                                   │
                       valid + unexpired + unused
                                   │
                          EmailConfirmed = true, token consumed
```

## Data model

Mirror the existing **`RefreshTokens`** design (hashed at rest, single-purpose, lookup by
hash) rather than inventing a new pattern. Add a dedicated table:

**`EmailVerificationTokens`**

| Column | Notes |
|--------|-------|
| `Id` | PK |
| `UserId` | FK → `Users` |
| `TokenHash` | **SHA-256 of a 256-bit random token.** Raw token only ever leaves in the email. |
| `ExpiresAt` | `CreatedAt + 24h` (open decision) |
| `ConsumedAt` | null until used; single-use |
| `CreatedAt` | — |

And one flag on the user:

- **`User.EmailConfirmed`** (`bool`, default `false`) — the entity has no such field today;
  add it + EF migration (the project auto-applies migrations on startup, so no manual step).

> Reuse the hashing helper already in `Services/AuthenticationService/TokenService.cs` so the
> verification token is hashed exactly like refresh tokens. On "resend," supersede any
> outstanding token for that user (consume/delete) before issuing a new one.

## Email sending

Mail goes out through `IEmailSender` (`Services/Email/`), which has two implementations:

- **`BrevoEmailSender`** — Brevo's transactional API (`POST /v3/smtp/email`), when
  `Email__Brevo__ApiKey` is set. API rather than SMTP; its doc comment gives the three reasons.
- **`LoggingEmailSender`** — when the key is blank: writes the message, link included, to the API
  log. Development and the end-to-end suite run this way.

**Real email never throws, on purpose.** Signup sends after the account is committed, and password
reset must answer the same for a known and an unknown address — a throw would break both (the
doc comment on `BrevoEmailSender.SendAsync`). So a failure is logged and swallowed, and from
inside the app a wrong key, an unverified sender domain and a blank key all look like silence.
The check below is how to tell them apart.

The From address must be on a domain verified in Brevo (SPF/DKIM — a DNS step), or Brevo refuses
every message. The key comes from user-secrets in development and the environment in production.

## Checking that email arrives

> **Status: implemented (2026-12-12); every email, with a preview, since 2026-12-28.**

**System checks → Email** in the admin dashboard sends a real message to an address (the
admin's own by default) and follows it, so "do our emails arrive?" is answered in a minute rather
than by a user who never got their verification link.

**Any email the app sends can be picked**, seen at a desktop or phone width, and sent
(`GET /api/admin/email-check/samples`, `EmailSamples`). The preview is the very HTML that goes out,
and its words come from `Emails`, the same methods the real sends call, so the two can't drift apart.
Sample links carry a token that was never issued, so they open the right page but can't change an account. The
subject starts with `[Test]`, because the check can write to any address and "your account is about
to be deleted" must not frighten whoever opens it. A new method in `Emails` needs a sample — a test
counts them.

1. **The send reports what happened** (`IEmailDiagnostics.SendTestAsync` →
   `POST /api/admin/email-check`). Brevo accepted it, with its `messageId`; or refused it, in its
   own words — `Brevo refused it (401): Key not found`; or couldn't be reached; or **no provider is
   configured**, which is the finding on a server whose every email so far was only logged. It is
   the same sender instance real mail uses — key, client, From address — and the same frame
   ([`email-design.md`](email-design.md)), so it meets the same spam filters.
2. **Delivery is followed through Brevo's events** (`GET /api/admin/email-check/delivery` →
   Brevo's `GET /v3/smtp/statistics/events?messageId=`), every five seconds for up to three
   minutes. The status is the furthest the message got: *Delivered* (the recipient's mail server
   took it), *Deferred* (it said "later" — greylisting — and Brevo retries), *Bounced*, *Blocked*,
   *Invalid*, *Spam* or *Error*. Arrival wins: a message deferred and then delivered is delivered.
3. **Delivered is as far as anyone can see.** Brevo knows the recipient's server took it, not
   whether it went to the inbox or the spam folder — so the result says to check both.

Ten test emails per admin per ten minutes (`email-check` rate limit), each one written to the
audit log (`TestEmailSent`). Admin and SuperAdmin only.

**Why not an automated test that opens an inbox.** It would need a mailbox the suite can read
(IMAP credentials, or a paid service such as Mailosaur), and it would fail whenever Brevo or the
mailbox did — a test of someone else's service, in every CI run. The end-to-end suite instead
checks the page and the API with no provider (`e2e/email-check.spec.ts`), and the backend tests
check the Brevo half against a stub (`EmailCheckTests`). The real check is a button, pressed
after a deploy or a DNS change. A scheduled run of it (a GitHub Action calling the endpoint daily)
is the next step if one is wanted.

## Endpoints (extend `Controllers/Authentication/Authentication.cs`)

| Endpoint | Auth | Purpose |
|----------|------|---------|
| `POST /api/Authentication/verify-email` | anonymous | Body `{ token }`. Validate (exists, unexpired, unused), set `EmailConfirmed = true`, consume token. |
| `POST /api/Authentication/resend-verification` | **authenticated** | Supersede prior token, send a fresh email. Rate-limited. |

Signup itself (`SignupAsync`) gains: create with `EmailConfirmed = false` → generate token →
`IEmailSender.SendAsync` with a link to `…/confirm-email?token=<raw>`.

## The gate: hard vs soft

**Decided: soft gate.** (Comparison kept below for context.)

| | **Hard gate** | **Soft gate (recommended)** |
|---|---|---|
| Behaviour | Can't log in / use the app until confirmed | Can log in and browse; *specific* actions are blocked until confirmed |
| Pros | Strongest guarantee | Far less signup friction; user sees value immediately |
| Cons | Friction; lost signups if email is slow/spam | Unconfirmed users exist in the system |
| Fit for a quiz app | Heavy | **Good** |

**Recommended soft gate:** let them in, show a persistent "Confirm your email" banner with a
**Resend** button, and block a small set of higher-trust actions until confirmed — candidates:
**hosting a multiplayer lobby**, **publishing a public quiz**, **exporting reports**. The
multiplayer-host gate connects directly to [`play-auth-and-identity.md`](play-auth-and-identity.md)
(we can require `EmailConfirmed` to host).

## Frontend changes

- **Confirm page + route** `/confirm-email`: reads `?token=…`, POSTs it, shows
  success / expired / invalid, with a resend affordance.
- **Unconfirmed banner**: shown app-wide when `user.emailConfirmed === false` (new field on
  the user DTO / `useUser`), with a **Resend** action.
- **Signup success copy**: "Check your inbox to confirm your email."
- **Resend API** hook (mirrors `check-availability.ts` style).

## Optional pre-filters (reduce junk, do **not** replace the link)

- **Disposable-domain blocklist** at signup (reject `@mailinator.com`, temp-mail, …).
- **MX/DNS lookup** — does the domain accept mail at all? Rejects `@asdfasdf.qwer`.

These cut obvious garbage but never prove ownership. Always pair with the confirmation link.

## Security checklist

- Tokens **hashed at rest**, **single-use**, **time-limited**; constant-time compare on lookup.
- **No account enumeration**: `resend-verification` is authenticated (we already know who they
  are), so it never reveals whether an arbitrary address exists.
- **Rate-limit** sends (per user / per IP).
- HTTPS-only links. The link confirms the email; it does **not** auto-authenticate a session.
- Audit the confirmation (`AuditService` already exists); consider moving the "welcome"
  notification to *after* confirmation.

## Files to touch

**Backend**
- `Models/ApplicationUser/User.cs` — add `EmailConfirmed` (+ EF migration).
- New `EmailVerificationTokens` entity + repository (mirror `RefreshTokenRepository.cs`).
- New `IEmailSender` + provider implementation; DI + config in `Program.cs`.
- `Services/AuthenticationService/AuthenticationService.cs` — `SignupAsync` issues token+email;
  new `VerifyEmailAsync` / `ResendVerificationAsync`.
- `Controllers/Authentication/Authentication.cs` — `verify-email`, `resend-verification`.
- User DTOs — expose `emailConfirmed`.

**Frontend**
- New `/confirm-email` route + page.
- Unconfirmed-email banner + resend hook.
- Signup success copy.

## Open decisions

1. **Gate: hard or soft?** — ✅ **decided: soft.**
2. **Provider?** (recommend Resend or Postmark)
3. **Token storage:** dedicated table (recommended) vs columns on `Users`.
4. **Expiry window?** (default 24h)
5. **Require confirmed email to host multiplayer / publish quizzes?** (ties to play-auth doc)

## Testing plan

- Unit: token issue → verify happy path; expired token → rejected; reused token → rejected;
  resend supersedes prior token.
- Integration (`WebApplicationFactory` + real Postgres): signup creates `EmailConfirmed=false`
  + a token row; `verify-email` flips the flag and consumes the token.
- Manual (dev console sender): sign up, copy the logged link, hit `/confirm-email`, confirm the
  banner disappears.

## Related

- [`authentication.md`](authentication.md) — token scheme this builds on.
- [`play-auth-and-identity.md`](play-auth-and-identity.md) — the multiplayer-host gate.
