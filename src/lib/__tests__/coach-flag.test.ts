import { afterEach, describe, expect, it, vi } from "vitest";
import { coachFlag } from "../coach-flag";

describe("coachFlag", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it("is remembered per browser once seen", () => {
    vi.stubEnv("DEV", false);
    const flag = coachFlag("test:guide");
    expect(flag.seen()).toBe(false);
    flag.markSeen();
    expect(flag.seen()).toBe(true);
    expect(coachFlag("test:other").seen()).toBe(false);
  });

  it("always shows in development", () => {
    vi.stubEnv("DEV", true);
    const flag = coachFlag("test:guide");
    flag.markSeen();
    expect(flag.seen()).toBe(false);
  });

  it("a dismissable notice stays dismissed in development too", () => {
    vi.stubEnv("DEV", true);
    const flag = coachFlag("test:notice", { showInDevelopment: false });
    flag.markSeen();
    expect(flag.seen()).toBe(true);
  });

  it("reads storage that throws as not seen", () => {
    vi.stubEnv("DEV", false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(coachFlag("test:guide").seen()).toBe(false);
    vi.restoreAllMocks();
  });
});
