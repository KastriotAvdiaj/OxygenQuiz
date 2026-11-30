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
 * Self-contained: no script, no webfont, nothing from /_app/ (which isn't served either). Colours
 * are the app's light and dark `--background`, `--foreground`, `--muted-foreground` and `--primary`
 * (src/global.css), written out because the stylesheet that defines them isn't loaded here.
 */
export const MAINTENANCE_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Coming back soon · Oxygen Quiz</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>
  :root { color-scheme: light dark; --bg: #ffffff; --fg: #020817; --muted: #64748b; --primary: #2563eb; }
  @media (prefers-color-scheme: dark) { :root { --bg: #121214; --fg: #f4f4f6; --muted: #a1a1aa; --primary: #3b82f6; } }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    display: grid; place-items: center; padding: 24px;
    background: var(--bg); color: var(--fg);
    font-family: ui-rounded, "SF Pro Rounded", "Nunito", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  main { max-width: 28rem; text-align: center; animation: arrive 400ms ease-out both; }
  img { width: 64px; height: 64px; border-radius: 14px; }
  h1 { margin: 24px 0 8px; font-size: 2rem; line-height: 1.2; }
  p { margin: 0; color: var(--muted); font-size: 1.05rem; line-height: 1.6; }
  .bar { width: 48px; height: 4px; margin: 24px auto 0; border-radius: 999px; background: var(--primary); }
  @keyframes arrive { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { main { animation: fade 400ms ease-out both; } }
  @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
</style>
</head>
<body>
<main>
  <img src="/favicon.svg" alt="Oxygen Quiz" />
  <h1>Coming back soon</h1>
  <p>Oxygen Quiz is taking a short break. Your quizzes and scores are safe, and we'll be back shortly.</p>
  <div class="bar" aria-hidden="true"></div>
</main>
</body>
</html>
`;
