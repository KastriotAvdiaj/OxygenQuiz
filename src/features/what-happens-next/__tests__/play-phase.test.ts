import { describe, expect, it } from "vitest";
import { canAnswer, initialPhase, isPresentationDone, nextPhase, optionsVisible, type PlayEvent, type PlayPhase } from "../play-phase";

const run = (start: PlayPhase, ...events: PlayEvent[]) => events.reduce(nextPhase, start);

/**
 * The life of a what-happens-next question on the player's screen
 * (docs/quiz/what-happens-next-questions.md, "Playing") — every path through it, without a browser.
 */
describe("play phases", () => {
  it("plays the lead-up, splits, answers, plays the reveal, then shows the result", () => {
    const phases: PlayPhase[] = [];
    let p = initialPhase(true);
    for (const e of [
      { type: "leadUpEnded" },
      { type: "splitDone" },
      { type: "answered" },
      { type: "result", revealUrl: "https://media.test/reveal.mp4" },
      { type: "revealEnded" },
    ] as PlayEvent[]) {
      phases.push(p);
      p = nextPhase(p, e);
    }
    phases.push(p);
    expect(phases).toEqual(["leadUp", "split", "answering", "awaitingResult", "reveal", "result"]);
  });

  it("the options can only be picked once the split is done, and only until the answer", () => {
    expect(["leadUp", "split", "awaitingResult", "reveal", "result"].some((p) => canAnswer(p as PlayPhase))).toBe(false);
    expect(canAnswer("answering")).toBe(true);
  });

  it("the options leave while the reveal plays and come back for the result", () => {
    expect(optionsVisible("answering")).toBe(true);
    expect(optionsVisible("awaitingResult")).toBe(false); // gone as soon as the answer is given
    expect(optionsVisible("reveal")).toBe(false);
    expect(optionsVisible("result")).toBe(true);
  });

  it("a browser that won't play with sound waits for one tap, then plays the lead-up", () => {
    expect(run("leadUp", { type: "autoplayBlocked" })).toBe("tapToStart");
    expect(run("leadUp", { type: "autoplayBlocked" }, { type: "tapped" })).toBe("leadUp");
  });

  it("a video found unplayable after the browser asked for a tap goes on without one", () => {
    expect(run("leadUp", { type: "autoplayBlocked" }, { type: "leadUpEnded" })).toBe("split");
  });

  it("a hidden video starts at the split, and a result without a reveal goes straight to the result", () => {
    expect(initialPhase(false)).toBe("split");
    expect(run("awaitingResult", { type: "result", revealUrl: null })).toBe("result");
    expect(isPresentationDone(run("awaitingResult", { type: "result", revealUrl: null }))).toBe(true);
  });

  it("events out of order change nothing", () => {
    expect(run("leadUp", { type: "answered" })).toBe("leadUp");
    expect(run("answering", { type: "revealEnded" })).toBe("answering");
    // A late result can't restart a reveal that has played.
    expect(run("result", { type: "result", revealUrl: "x" })).toBe("result");
  });
});
