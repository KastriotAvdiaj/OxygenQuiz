import { describe, expect, it } from "vitest";
import type { HostedGameView, HostedTeam } from "../api/hosted-games";
import { clockMs, lastGuess, rankTeams, shuffleIntoTeams, turnLines, winnerLine } from "../host/hosted-model";

const team = (seat: number, name: string, score: number): HostedTeam => ({
  seat, name, colour: "red", students: [], score, endgameTurnsLeft: null,
});

describe("rankTeams / winnerLine", () => {
  it("ranks by score and calls a tie a tie", () => {
    const ranked = rankTeams([team(0, "Red", 10), team(1, "Blue", 20), team(2, "Green", 10)]);
    expect(ranked.map((t) => [t.name, t.rank, t.tied])).toEqual([
      ["Blue", 1, false],
      ["Red", 2, true],
      ["Green", 2, true],
    ]);
    expect(winnerLine([team(0, "Red", 10), team(1, "Blue", 20)])).toBe("Blue wins");
    expect(winnerLine([team(0, "Red", 5), team(1, "Blue", 5), team(2, "Green", 5)])).toBe(
      "Red, Blue and Green share first place",
    );
  });
});

describe("shuffleIntoTeams", () => {
  it("spreads everyone as evenly as possible and loses nobody", () => {
    const students = ["a", "b", "c", "d", "e", "f", "g"];
    const teams = shuffleIntoTeams(students, 3, () => 0.42);
    expect(teams.map((t) => t.length)).toEqual([3, 2, 2]);
    expect(teams.flat().sort()).toEqual(students);
  });
});

describe("turnLines", () => {
  const view = (patch: Partial<HostedGameView>) =>
    ({ isOver: false, isPaused: false, canOpen: false, inEndgame: false, currentSeat: 1,
       teams: [team(0, "Red", 0), team(1, "Blue", 0)], ...patch }) as HostedGameView;

  it("names the team and what it may do", () => {
    expect(turnLines(view({ canOpen: true }))).toEqual({ title: "Blue's turn", action: "Open a tile" });
    expect(turnLines(view({})).action).toBe("Guess a column or the final, or pass");
    expect(turnLines(view({ isPaused: true })).action).toBe("Paused");
    expect(turnLines(view({ isPaused: true, waitingToStart: true })).title).toBe("Blue goes first");
  });
});

describe("lastGuess", () => {
  const teams = [team(0, "Red", 0), team(1, "Blue", 0)];
  const move = (patch: object) => ({ seat: 0, kind: "Guess", target: "A", cancelsSeq: null, points: 0, ...patch });

  it("is the latest guess that wasn't undone, with its outcome", () => {
    const moves = [
      move({ seq: 1, guessText: "Rome", isCorrect: true, points: 8 }),
      move({ seq: 2, guessText: "Okay", isCorrect: false }),
    ];
    const of = (list: object[]) => lastGuess({ teams, moves: list } as unknown as HostedGameView);
    expect(of(moves)).toMatchObject({ text: "Red guessed “Okay” for column A", isCorrect: false });
    expect(of([...moves, move({ seq: 3, kind: "Undo", cancelsSeq: 2 })])).toMatchObject({ seq: 1, isCorrect: true, points: 8 });
    expect(of([])).toBeNull();
  });
});

describe("clockMs", () => {
  it("counts to the server's deadline, corrected for clock offset", () => {
    // The server is 2 s ahead of this browser; the deadline is 10 s after the server's now.
    expect(clockMs("2026-10-02T10:00:10Z", null, "2026-10-02T10:00:00Z", 1_000, 1_000 + 3_000)).toBe(7_000);
  });
  it("is frozen while paused", () => {
    expect(clockMs(null, 20, "2026-10-02T10:00:00Z", 0, 999_999)).toBe(20_000);
  });
});
