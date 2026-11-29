import { describe, expect, it } from "vitest";
import { defaultCut, formatMs, MAX_CUT_MS, moveHandle, validateCut, type CutTimes } from "../cut-rules";

/**
 * The editor's handles obey the API's cut rules (VideoCutRules.Validate) — the same table as
 * VideoCutPipelineTests.A_cut_obeys_the_rules, so a bad cut is caught before it is sent.
 */
describe("cut rules", () => {
  it.each([
    [{ startMs: 0, stopMs: 8_000, endMs: 12_000 }, null],
    [{ startMs: 5_000, stopMs: 4_000, endMs: 12_000 }, "in that order"],
    [{ startMs: 0, stopMs: 500, endMs: 12_000 }, "at least 1 s before it stops"],
    [{ startMs: 0, stopMs: 8_000, endMs: 8_500 }, "reveal must be at least 1 s"],
    [{ startMs: 0, stopMs: 10_000, endMs: 26_000 }, "at most 25 seconds"],
    [{ startMs: 30_000, stopMs: 38_000, endMs: 41_000 }, "past the end"],
  ] as [CutTimes, string | null][])("%o → %s", (cut, refusal) => {
    const result = validateCut(cut, 40_000);
    if (refusal === null) expect(result).toBeNull();
    else expect(result).toContain(refusal);
  });

  it("a fresh long video starts on its first 25 seconds, stopping three quarters in", () => {
    expect(defaultCut(90_000)).toEqual({ startMs: 0, stopMs: 18_750, endMs: MAX_CUT_MS });
    expect(validateCut(defaultCut(90_000), 90_000)).toBeNull();
    expect(validateCut(defaultCut(2_500), 2_500)).toBeNull();
  });

  it("dragging any handle anywhere always leaves a cut the API accepts", () => {
    const duration = 60_000;
    let cut = defaultCut(duration);
    const handles = ["startMs", "stopMs", "endMs"] as const;
    for (let i = 0; i < 2_000; i++) {
      const handle = handles[i % 3];
      const to = ((i * 7_919) % (duration + 20_000)) - 10_000; // past both ends too
      cut = moveHandle(cut, handle, to, duration);
      expect(validateCut(cut, duration)).toBeNull();
    }
  });

  it("the handle being dragged wins: the stop pushes the reveal end ahead of it", () => {
    const moved = moveHandle({ startMs: 0, stopMs: 5_000, endMs: 7_000 }, "stopMs", 9_000, 20_000);
    expect(moved.stopMs).toBe(9_000);
    expect(moved.endMs).toBe(10_000);
  });

  it("reads times the way the handles label them", () => {
    expect(formatMs(7_400)).toBe("0:07.4");
    expect(formatMs(83_060)).toBe("1:23.1");
  });
});
