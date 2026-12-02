import { describe, expect, it } from "vitest";
import {
  answerShown,
  canAnswer,
  initialPhase,
  isPresentationDone,
  nextPhase,
  optionsVisible,
  type PlayEvent,
  type PlayPhase,
} from "../play-phase";
import { COUNTDOWN_MS, OPTIONS_AT_MS, panelsAt, POP_MS, POP_STEP_MS, SPLIT_MS } from "../timing";

const run = (start: PlayPhase, ...events: PlayEvent[]) => events.reduce(nextPhase, start);
const REVEAL = "https://media.test/reveal.mp4";

/**
 * The life of a what-happens-next question on the player's screen
 * (docs/quiz/what-happens-next-questions.md, "Playing") — every path through it, without a browser.
 */
describe("play phases", () => {
  it("counts down, plays the lead-up, the options, the answer; goes back 3 s, plays into the reveal; then the result", () => {
    const phases: PlayPhase[] = [];
    let p = initialPhase(true);
    for (const e of [
      { type: "countdownDone" },
      { type: "leadUpEnded" },
      { type: "splitDone" },
      { type: "answered", rewind: true },
      { type: "result", revealUrl: REVEAL }, // back while the last seconds replay: they play on
      { type: "rewindEnded", result: { revealUrl: REVEAL } },
      { type: "revealEnded" },
    ] as PlayEvent[]) {
      phases.push(p);
      p = nextPhase(p, e);
    }
    phases.push(p);
    expect(phases).toEqual(["countdown", "leadUp", "split", "answering", "rewind", "rewind", "reveal", "result"]);
  });

  it("an answer slower than the replay waits on the stop frame, then the reveal plays", () => {
    expect(run("rewind", { type: "rewindEnded", result: null })).toBe("awaitingResult");
    expect(run("rewind", { type: "rewindEnded", result: null }, { type: "result", revealUrl: REVEAL })).toBe("reveal");
  });

  it("a lead-up that can't play skips the replay", () => {
    expect(run("answering", { type: "answered", rewind: false })).toBe("awaitingResult");
  });

  it("the options can only be picked once they are up, and only until the answer", () => {
    expect(["leadUp", "split", "rewind", "awaitingResult", "reveal", "result"].some((p) => canAnswer(p as PlayPhase))).toBe(false);
    expect(canAnswer("answering")).toBe(true);
  });

  it("the options leave at the answer; the answer itself shows from the first frame of the reveal", () => {
    expect(optionsVisible("answering")).toBe(true);
    expect(["rewind", "awaitingResult", "reveal", "result"].some((p) => optionsVisible(p as PlayPhase))).toBe(false);
    expect(answerShown("rewind")).toBe(false); // not before the stop point
    expect(answerShown("reveal")).toBe(true); // over the reveal as it plays
    expect(answerShown("result")).toBe(true);
  });

  it("a browser that won't play with sound waits for one tap, then plays the lead-up", () => {
    expect(run("leadUp", { type: "autoplayBlocked" })).toBe("tapToStart");
    expect(run("leadUp", { type: "autoplayBlocked" }, { type: "tapped" })).toBe("leadUp");
  });

  it("a video found unplayable after the browser asked for a tap goes on without one", () => {
    expect(run("leadUp", { type: "autoplayBlocked" }, { type: "leadUpEnded" })).toBe("split");
  });

  it("a hidden video starts at the options, and a result without a reveal goes straight to the result", () => {
    expect(initialPhase(false)).toBe("split");
    expect(run("awaitingResult", { type: "result", revealUrl: null })).toBe("result");
    expect(run("rewind", { type: "rewindEnded", result: { revealUrl: null } })).toBe("result");
    expect(isPresentationDone(run("awaitingResult", { type: "result", revealUrl: null }))).toBe(true);
  });

  it("the clip doesn't start before its countdown is done", () => {
    expect(run("countdown", { type: "leadUpEnded" })).toBe("countdown");
    expect(run("countdown", { type: "autoplayBlocked" })).toBe("countdown");
    expect(run("countdown", { type: "countdownDone" })).toBe("leadUp");
  });

  it("events out of order change nothing", () => {
    expect(run("leadUp", { type: "answered", rewind: true })).toBe("leadUp");
    expect(run("answering", { type: "revealEnded" })).toBe("answering");
    expect(run("answering", { type: "rewindEnded", result: null })).toBe("answering");
    // A late result can't restart a reveal that has played.
    expect(run("result", { type: "result", revealUrl: "x" })).toBe("result");
  });
});

describe("the timeline the server waits out", () => {
  it("mirrors WhatHappensNextRules — CountdownMs 3000, SplitAnimationMs 2600", () => {
    // If these move, move the API's with them: the server starts the clock after both.
    expect(COUNTDOWN_MS).toBe(3000);
    expect(SPLIT_MS).toBe(2600);
  });

  it("fits every step of the stop inside SPLIT_MS: the last option lands as the clock starts", () => {
    expect(OPTIONS_AT_MS + 3 * POP_STEP_MS + POP_MS).toBe(SPLIT_MS);
    expect(panelsAt(-1)).toBe(0);
    expect(panelsAt(SPLIT_MS - OPTIONS_AT_MS)).toBe(4);
  });
});
