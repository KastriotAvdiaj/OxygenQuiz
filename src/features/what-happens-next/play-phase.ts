/**
 * Where a what-happens-next question is in its life on the player's screen
 * (docs/quiz/what-happens-next-questions.md, "Playing"). A pure transition function, so every
 * path — a blocked autoplay, a timeout, a hidden video, no reveal — is tested without a browser.
 *
 *   tapToStart ─tap─▶ leadUp ─ended─▶ split ─done─▶ answering ─answer/timeout─▶ rewind
 *        ▲ blocked ──┘                                                            │ ended
 *                                    result ◀─ended─ reveal ◀── (answer back) ────┤
 *                                       ▲                                         │ (not back yet)
 *                                       └──── (no reveal) ◀── awaitingResult ◀────┘
 *
 * **rewind**: after the answer the clip goes back `REWIND_MS` before the stop point and plays up
 * to it again, so the reveal lands in context — and the answer is shown the moment the reveal
 * starts, with the video still playing. A lead-up that can't play (or isn't shown) skips it.
 */
export type PlayPhase =
  | "tapToStart"
  | "leadUp"
  | "split"
  | "answering"
  | "rewind"
  | "awaitingResult"
  | "reveal"
  | "result";

/** How far before the stop point the clip goes back after the answer. */
export const REWIND_MS = 3000;

export type PlayEvent =
  /** The browser refused to start the video with sound until the player taps. */
  | { type: "autoplayBlocked" }
  | { type: "tapped" }
  | { type: "leadUpEnded" }
  | { type: "splitDone" }
  /** Answered or timed out. `rewind`: the lead-up can play its last seconds again. */
  | { type: "answered"; rewind: boolean }
  /** The answer came back; `revealUrl` is null when the media is under a moderation cover. */
  | { type: "result"; revealUrl: string | null | undefined }
  /** The replayed seconds reached the stop point. Has the answer come back, and with a reveal? */
  | { type: "rewindEnded"; result: { revealUrl: string | null | undefined } | null }
  | { type: "revealEnded" };

/** The first phase: straight to the split when there is no lead-up to play (a hidden video). */
export const initialPhase = (hasLeadUp: boolean): PlayPhase => (hasLeadUp ? "leadUp" : "split");

const afterResult = (revealUrl: string | null | undefined): PlayPhase => (revealUrl ? "reveal" : "result");

export function nextPhase(phase: PlayPhase, event: PlayEvent): PlayPhase {
  switch (event.type) {
    case "autoplayBlocked":
      return phase === "leadUp" ? "tapToStart" : phase;
    case "tapped":
      return phase === "tapToStart" ? "leadUp" : phase;
    case "leadUpEnded":
      // From tapToStart too: a video the browser can't play at all can report that after it has
      // already refused to autoplay it, and then there is nothing to tap for.
      return phase === "leadUp" || phase === "tapToStart" ? "split" : phase;
    case "splitDone":
      return phase === "split" ? "answering" : phase;
    case "answered":
      if (phase !== "answering") return phase;
      return event.rewind ? "rewind" : "awaitingResult";
    case "result":
      // During the rewind the answer waits for the stop point (rewindEnded reads it then). Before
      // that — a resumed session, a timeout fired as the split finished — it lands at once.
      // Never after it.
      if (phase === "rewind" || phase === "reveal" || phase === "result") return phase;
      return afterResult(event.revealUrl);
    case "rewindEnded":
      if (phase !== "rewind") return phase;
      return event.result ? afterResult(event.result.revealUrl) : "awaitingResult";
    case "revealEnded":
      return phase === "reveal" ? "result" : phase;
  }
}

/** Whether the options can be picked. */
export const canAnswer = (phase: PlayPhase) => phase === "answering";

/**
 * Whether the options are on screen: from the split until the answer. They fade out the moment
 * it is given; what comes back is the answer alone (`answerShown`).
 */
export const optionsVisible = (phase: PlayPhase) => phase === "split" || phase === "answering";

/** Whether the answer card is up: from the first frame of the reveal, over it as it plays, and on. */
export const answerShown = (phase: PlayPhase) => phase === "reveal" || phase === "result";

/** Whether the video is moving (not frozen on the stop frame). */
export const videoPlaying = (phase: PlayPhase) =>
  phase === "leadUp" || phase === "tapToStart" || phase === "rewind" || phase === "reveal";

/** Whether the screen has finished with this question — the reveal has played, or there was none. */
export const isPresentationDone = (phase: PlayPhase) => phase === "result";
