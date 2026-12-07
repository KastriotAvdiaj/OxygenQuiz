import { describe, expect, it } from "vitest";

import { PREVIEW_COOKIE, isMaintenanceOn, maintenanceResponse, previewPass } from "../maintenance.js";

const SECURITY = { "X-Content-Type-Options": "nosniff" };
const get = (path, method = "GET") => new Request(`https://oxygenquiz.com${path}`, { method });

describe("isMaintenanceOn", () => {
  it("is on only for the word on", () => {
    expect(isMaintenanceOn({ MAINTENANCE: "on" })).toBe(true);
    expect(isMaintenanceOn({ MAINTENANCE: " ON " })).toBe(true);
    expect(isMaintenanceOn({ MAINTENANCE: "off" })).toBe(false);
    expect(isMaintenanceOn({})).toBe(false);
  });
});

describe("maintenanceResponse", () => {
  it.each(["/", "/choose-quiz", "/q/12/past-masters", "/play/shared/abc", "/sitemap.xml", "/_app/index-abc.js"])(
    "closes %s with a temporary 503",
    async (path) => {
      const res = maintenanceResponse(get(path), SECURITY);
      expect(res.status).toBe(503);
      expect(res.headers.get("Retry-After")).toBeTruthy();
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(await res.text()).toContain("Coming back soon");
    },
  );

  it("lets the favicon through, which the page itself shows", () => {
    expect(maintenanceResponse(get("/favicon.svg"), SECURITY)).toBeNull();
  });

  it("answers HEAD without a body", async () => {
    const res = maintenanceResponse(get("/", "HEAD"), SECURITY);
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("");
  });
});

describe("previewPass", () => {
  const SECRET = "a-long-preview-secret-123";
  const env = { PREVIEW_SECRET: SECRET };
  const withCookie = (path, value) =>
    new Request(`https://oxygenquiz.com${path}`, { headers: { Cookie: `theme=dark; ${PREVIEW_COOKIE}=${value}` } });

  it("sets the cookie for the right secret and redirects to the same URL without it", () => {
    const res = previewPass(get(`/choose-quiz?preview=${SECRET}&tab=new`), env);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/choose-quiz?tab=new");
    const cookie = res.headers.get("Set-Cookie");
    expect(cookie).toContain(`${PREVIEW_COOKIE}=${SECRET}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
  });

  it("lets a browser holding the cookie through", () => {
    expect(previewPass(withCookie("/_app/index-abc.js", SECRET), env)).toBe("granted");
  });

  it("keeps everyone else on the closed page, with no hint for a wrong secret", () => {
    expect(previewPass(get("/"), env)).toBeNull();
    expect(previewPass(get("/?preview=guess"), env)).toBeNull();
    expect(previewPass(withCookie("/", "guess"), env)).toBeNull();
    expect(previewPass(withCookie("/", SECRET.slice(0, -1)), env)).toBeNull();
  });

  it("is off when the secret is unset or too short", () => {
    expect(previewPass(get("/?preview="), {})).toBeNull();
    expect(previewPass(withCookie("/", ""), {})).toBeNull();
    expect(previewPass(get("/?preview=short"), { PREVIEW_SECRET: "short" })).toBeNull();
    expect(previewPass(withCookie("/", "short"), { PREVIEW_SECRET: "short" })).toBeNull();
  });

  it("drops the cookie on ?preview=off", () => {
    const res = previewPass(get("/?preview=off"), env);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
    expect(res.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });
});
