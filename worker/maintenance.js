// @ts-check
/**
 * Maintenance mode: while `MAINTENANCE` is "on" (wrangler.jsonc `vars`), every request to the
 * site gets the "Coming back soon" page below — the SPA, the listings, shared links and the
 * sitemap are all unreachable. Used while the server is down for a reason that isn't a deploy
 * (the hosting bill, 2026-11-30).
 *
 * It only reaches every path when `assets.run_worker_first` is `true`; with the usual per-path
 * list, the static SPA would still be served for everything else. Turning it on is therefore two
 * lines in wrangler.jsonc, and turning it off is reverting them — docs/deployment/frontend-worker.md,
 * "Maintenance mode".
 *
 * The owner can still get in with the preview pass below (`PREVIEW_SECRET`).
 *
 * A 503 with Retry-After tells search engines the outage is temporary, so they keep the pages
 * they have indexed instead of dropping them.
 */

/** Brand files that are not pages; the maintenance page shows them, so they stay reachable. */
export const MAINTENANCE_PASSTHROUGH = new Set(["/favicon.svg", "/apple-touch-icon.png"]);

/** How long crawlers are asked to wait before trying again (seconds). */
const RETRY_AFTER_SECONDS = 3600;

/** @param {{ MAINTENANCE?: string }} env */
export function isMaintenanceOn(env) {
  return (env.MAINTENANCE ?? "").trim().toLowerCase() === "on";
}

// ── Preview pass ────────────────────────────────────────────────────────────────────────────
//
// Lets the owner use the real site while everyone else gets the page below — to test a new server
// end to end before reopening (first used 2026-12-07, after the move to the netcup VPS). Opening
// any URL with `?preview=<PREVIEW_SECRET>` sets a cookie and redirects to the same URL without
// the parameter; from then on that browser is let through. `?preview=off` drops the cookie.
//
// PREVIEW_SECRET is a Worker *secret* (dashboard → Settings → Variables and Secrets, type Secret,
// or `npx wrangler secret put PREVIEW_SECRET`), never a var in wrangler.jsonc: the repo is public,
// and secrets survive deploys where dashboard vars don't. Unset or shorter than
// PREVIEW_MIN_SECRET_LENGTH, the pass is off. A wrong value gets the ordinary closed page — no
// hint that a pass exists.

export const PREVIEW_COOKIE = "oq_preview";
export const PREVIEW_MIN_SECRET_LENGTH = 16;
const PREVIEW_MAX_AGE_SECONDS = 7 * 24 * 3600;

/**
 * What the preview pass makes of this request while maintenance is on: a redirect Response that
 * sets or clears the cookie, "granted" when the cookie holds the secret, or null (closed as usual).
 * @param {Request} request
 * @param {{ PREVIEW_SECRET?: string }} env
 * @returns {Response | "granted" | null}
 */
export function previewPass(request, env) {
  const secret = (env.PREVIEW_SECRET ?? "").trim();
  const enabled = secret.length >= PREVIEW_MIN_SECRET_LENGTH;
  const url = new URL(request.url);
  const asked = url.searchParams.get("preview");

  if (asked !== null) {
    let cookie;
    if (asked === "off") cookie = previewCookie("", 0);
    else if (enabled && sameSecret(asked, secret)) cookie = previewCookie(secret, PREVIEW_MAX_AGE_SECONDS);
    else return null;

    url.searchParams.delete("preview");
    const headers = new Headers({ Location: url.pathname + url.search, "Cache-Control": "no-store" });
    headers.append("Set-Cookie", cookie);
    return new Response(null, { status: 302, headers });
  }

  return enabled && sameSecret(readCookie(request, PREVIEW_COOKIE), secret) ? "granted" : null;
}

/** @param {string} value @param {number} maxAge */
function previewCookie(value, maxAge) {
  return `${PREVIEW_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
}

/** @param {Request} request @param {string} name */
function readCookie(request, name) {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) {
      try {
        return decodeURIComponent(part.slice(at + 1).trim());
      } catch {
        return "";
      }
    }
  }
  return "";
}

/** Compares without stopping at the first difference, so timing doesn't reveal the secret. */
function sameSecret(/** @type {string} */ given, /** @type {string} */ secret) {
  let diff = given.length ^ secret.length;
  for (let i = 0; i < secret.length; i++) diff |= (given.charCodeAt(i) || 0) ^ secret.charCodeAt(i);
  return diff === 0;
}

/**
 * The response for any request while maintenance is on — or null for the few brand files the
 * page itself loads, which the caller serves from assets as usual.
 * @param {Request} request
 * @param {Record<string, string>} securityHeaders
 */
export function maintenanceResponse(request, securityHeaders) {
  const { pathname } = new URL(request.url);
  if (MAINTENANCE_PASSTHROUGH.has(pathname)) return null;

  const headers = new Headers(securityHeaders);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("Retry-After", String(RETRY_AFTER_SECONDS));
  headers.set("X-Robots-Tag", "noindex");
  return new Response(request.method === "HEAD" ? null : MAINTENANCE_PAGE, { status: 503, headers });
}

/**
 * Self-contained: no script, nothing from /_app/ (which isn't served either). The one outside
 * request is DynaPuff from Google Fonts — the same stylesheet index.html loads, so the page speaks
 * in the app's voice (ADR 0041); if it doesn't arrive, the rounded system stack below stands in.
 * The maintenance illustration is inline SVG. Colours are the app's light and dark `--background`,
 * `--foreground`, `--muted-foreground` and `--primary` (src/global.css), written out because the
 * stylesheet that defines them isn't loaded here.
 */
export const MAINTENANCE_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Coming back soon · Oxygen Quiz</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=DynaPuff:wght@400..700&display=swap" rel="stylesheet" />
<style>
  :root { color-scheme: light dark; --bg: #ffffff; --fg: #020817; --muted: #64748b; --primary: #2563eb; }
  @media (prefers-color-scheme: dark) { :root { --bg: #121214; --fg: #f4f4f6; --muted: #a1a1aa; --primary: #3b82f6; } }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    display: grid; place-items: center; padding: 24px;
    background: var(--bg); color: var(--fg);
    font-family: "DynaPuff", ui-rounded, "SF Pro Rounded", "Nunito", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  main { max-width: 28rem; text-align: center; animation: arrive 400ms ease-out both; }
  .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 600; font-size: 1.1rem; }
  .brand img { width: 32px; height: 32px; border-radius: 8px; }
  .art { display: block; width: 160px; height: 160px; margin: 28px auto 0; color: var(--primary); }
  .gear { transform-origin: 80px 80px; animation: spin 12s linear infinite; }
  .gear-small { transform-origin: 124px 40px; animation: spin 8s linear infinite reverse; }
  h1 { margin: 20px 0 8px; font-size: 2.1rem; font-weight: 700; line-height: 1.2; }
  @keyframes spin { to { transform: rotate(360deg); } }
  p { margin: 0; color: var(--muted); font-size: 1.05rem; line-height: 1.6; }
  .bar { width: 48px; height: 4px; margin: 24px auto 0; border-radius: 999px; background: var(--primary); }
  @keyframes arrive { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) {
    main { animation: fade 400ms ease-out both; }
    .gear, .gear-small { animation: none; }
  }
  @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
</style>
</head>
<body>
<main>
  <div class="brand"><img src="/favicon.svg" alt="" />Oxygen Quiz</div>
  <svg class="art" viewBox="0 0 160 160" role="img" aria-label="Maintenance in progress" xmlns="http://www.w3.org/2000/svg">
    <circle cx="80" cy="80" r="74" fill="currentColor" opacity="0.08" />
    <g class="gear" fill="currentColor">
      <path d="M73 30h14l3 12a40 40 0 0 1 9 4l11-6 10 10-6 11a40 40 0 0 1 4 9l12 3v14l-12 3a40 40 0 0 1-4 9l6 11-10 10-11-6a40 40 0 0 1-9 4l-3 12H73l-3-12a40 40 0 0 1-9-4l-11 6-10-10 6-11a40 40 0 0 1-4-9l-12-3V73l12-3a40 40 0 0 1 4-9l-6-11 10-10 11 6a40 40 0 0 1 9-4z" opacity="0.9" />
      <circle cx="80" cy="80" r="16" fill="var(--bg)" />
    </g>
    <g class="gear-small" fill="currentColor" opacity="0.55">
      <path d="M120 22h8l1.5 6a18 18 0 0 1 4.5 2l5.5-3 5.5 5.5-3 5.5a18 18 0 0 1 2 4.5l6 1.5v8l-6 1.5a18 18 0 0 1-2 4.5l3 5.5-5.5 5.5-5.5-3a18 18 0 0 1-4.5 2l-1.5 6h-8l-1.5-6a18 18 0 0 1-4.5-2l-5.5 3-5.5-5.5 3-5.5a18 18 0 0 1-2-4.5l-6-1.5v-8l6-1.5a18 18 0 0 1 2-4.5l-3-5.5 5.5-5.5 5.5 3a18 18 0 0 1 4.5-2z" />
      <circle cx="124" cy="40" r="7" fill="var(--bg)" />
    </g>
    <g transform="rotate(-45 80 80)">
      <rect x="74" y="78" width="12" height="62" rx="6" fill="var(--fg)" />
      <path d="M80 44a20 20 0 0 0-20 20 20 20 0 0 0 14 19h12a20 20 0 0 0 14-19 20 20 0 0 0-20-20zm-6 4h12v18H74z" fill="var(--fg)" />
    </g>
  </svg>
  <h1>Coming back soon</h1>
  <p>Oxygen Quiz is taking a short break. Your quizzes and scores are safe, and we'll be back shortly.</p>
  <div class="bar" aria-hidden="true"></div>
</main>
</body>
</html>
`;
