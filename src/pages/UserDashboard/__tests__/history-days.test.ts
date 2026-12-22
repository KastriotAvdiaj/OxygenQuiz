import { describe, expect, it } from "vitest";
import { dayLabel, groupByDay } from "../history-days";

// Local-time constructor on purpose: days are the viewer's, not UTC's.
const now = new Date(2026, 11, 21, 21, 0);

describe("dayLabel", () => {
  it("counts calendar days, not 24-hour spans", () => {
    expect(dayLabel(new Date(2026, 11, 21, 0, 5), now)).toBe("Today");
    // 21 hours and 10 minutes ago, but yesterday.
    expect(dayLabel(new Date(2026, 11, 20, 23, 50), now)).toBe("Yesterday");
  });

  it("names the weekday this year, and the year otherwise", () => {
    expect(dayLabel(new Date(2026, 11, 8), now)).toBe("Tuesday, December 8");
    expect(dayLabel(new Date(2025, 11, 8), now)).toBe("December 8, 2025");
  });
});

describe("groupByDay", () => {
  it("groups neighbours of one day and keeps the list's order", () => {
    const plays = [
      new Date(2026, 11, 21, 20).toISOString(),
      new Date(2026, 11, 21, 9).toISOString(),
      new Date(2026, 11, 20, 23).toISOString(),
    ];
    const days = groupByDay(plays, (p) => p, now);
    expect(days.map((d) => [d.label, d.items])).toEqual([
      ["Today", [plays[0], plays[1]]],
      ["Yesterday", [plays[2]]],
    ]);
  });
});
