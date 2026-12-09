import { describe, expect, it } from "vitest";
import { defaultCut, formatMs, frameAt, limitFrom, MAX_CUT_MS, moveHandle, NUDGE_MS, nudgeTo, skipBackTo, skipForwardTo, validateCut, type CutTimes } from "../cut-rules";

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

describe("previewing a cut", () => {
  const cut = { startMs: 2_000, stopMs: 10_000, endMs: 14_000 };

  it("a play from anywhere before the stop point stops at the stop point", () => {
    expect(limitFrom(0, cut)).toBe("stopMs");
    expect(limitFrom(2_000, cut)).toBe("stopMs");
    expect(limitFrom(9_900, cut)).toBe("stopMs");
  });

  it("from the stop point (or just short of it, where a stop parks) it plays the reveal to its end", () => {
    expect(limitFrom(frameAt("stopMs", cut), cut)).toBe("endMs");
    expect(limitFrom(10_000, cut)).toBe("endMs");
    expect(limitFrom(12_000, cut)).toBe("endMs");
  });

  it("past the reveal it plays on", () => {
    expect(limitFrom(14_000, cut)).toBeNull();
  });

  it("shows the stop point's frame as the lead-up's last — just before it, not at it", () => {
    expect(frameAt("stopMs", cut)).toBe(9_999);
    expect(frameAt("startMs", cut)).toBe(2_000);
  });
});

describe("⏮ and ⏭", () => {
  const cut = { startMs: 2_000, stopMs: 10_000, endMs: 14_000 };

  it("⏭ goes to the stop point first, then to the reveal end", () => {
    expect(skipForwardTo(4_000, cut)).toBe("stopMs");
    expect(skipForwardTo(frameAt("stopMs", cut), cut)).toBe("endMs"); // parked on the stop point
    expect(skipForwardTo(12_000, cut)).toBe("endMs");
    expect(skipForwardTo(0, cut)).toBe("startMs"); // before the cut: to where it starts
  });

  it("⏮ from the reveal goes back to the stop point; from before it, to the start", () => {
    expect(skipBackTo(12_000, cut)).toBe("stopMs");
    expect(skipBackTo(14_000, cut)).toBe("stopMs");
    expect(skipBackTo(6_000, cut)).toBe("startMs");
    expect(skipBackTo(frameAt("stopMs", cut), cut)).toBe("startMs"); // parked on the stop point
  });
});

describe("−5 and +5", () => {
  // The case it was asked for: at 15 s, the reveal starting at 16 s.
  const cut = { startMs: 0, stopMs: 16_000, endMs: 21_000 };
  const duration = 30_000;

  it("+5 from before the stop point lands on it, not past it; the next +5 goes on", () => {
    expect(nudgeTo(15_000, NUDGE_MS, cut, duration)).toBe("stopMs");
    expect(nudgeTo(frameAt("stopMs", cut), NUDGE_MS, cut, duration)).toBe(20_999); // parked: past it
    expect(nudgeTo(16_000, NUDGE_MS, cut, duration)).toBe(21_000); // on the line: past it
  });

  it("−5 from inside the reveal lands on the stop point; the next −5 goes on back", () => {
    expect(nudgeTo(18_000, -NUDGE_MS, cut, duration)).toBe("stopMs");
    expect(nudgeTo(frameAt("stopMs", cut), -NUDGE_MS, cut, duration)).toBe(10_999);
  });

  it("is five seconds wherever it doesn't cross the stop point, inside the video", () => {
    expect(nudgeTo(4_000, NUDGE_MS, cut, duration)).toBe(9_000);
    expect(nudgeTo(10_000, NUDGE_MS, cut, duration)).toBe(15_000); // short of it
    expect(nudgeTo(11_000, NUDGE_MS, cut, duration)).toBe("stopMs"); // exactly onto it
    expect(nudgeTo(26_000, -NUDGE_MS, cut, duration)).toBe(21_000); // both sides past the stop point
    expect(nudgeTo(2_000, -NUDGE_MS, cut, duration)).toBe(0);
    expect(nudgeTo(28_000, NUDGE_MS, cut, duration)).toBe(30_000);
  });
});
