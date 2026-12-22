import { describe, expect, it } from "vitest";
import type { MatchPlayer } from "../../../api/get-quiz-session";
import { matchOutcome, placeOf } from "../match-outcome";

const player = (username: string, totalScore: number, isWinner = false): MatchPlayer => ({
  sessionId: username,
  userId: username,
  username,
  profileImageUrl: null,
  totalScore,
  correctAnswers: 0,
  leftEarly: false,
  isWinner,
});

describe("matchOutcome", () => {
  const match = [player("ana", 300, true), player("ben", 200), player("cleo", 100)];

  it("says you won, and against whom", () => {
    expect(matchOutcome(match, "ana")).toEqual({ headline: "You won", detail: "against ben, cleo" });
  });

  it("says your place and who won when it wasn't you", () => {
    expect(matchOutcome(match, "ben")).toEqual({ headline: "2nd of 3", detail: "ana won" });
    expect(matchOutcome(match, "cleo")?.headline).toBe("3rd of 3");
  });

  it("calls a shared first place a tie, for those who share it", () => {
    const tied = [player("ana", 200), player("ben", 200), player("cleo", 100)];
    expect(matchOutcome(tied, "ben")?.headline).toBe("It's a tie");
    expect(matchOutcome(tied, "cleo")).toEqual({ headline: "3rd of 3", detail: "Tied at the top" });
    expect(placeOf(tied[1], tied)).toBe(1);
  });

  it("is nothing for single player", () => {
    expect(matchOutcome([], "ana")).toBeNull();
  });
});
