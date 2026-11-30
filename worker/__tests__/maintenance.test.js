import { describe, expect, it } from "vitest";

import { isMaintenanceOn, maintenanceResponse } from "../maintenance.js";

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
