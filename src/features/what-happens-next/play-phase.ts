/**
 * Where a what-happens-next question is in its life on the player's screen
 * (docs/quiz/what-happens-next-questions.md, "Playing"). A pure transition function, so every
 * path — a blocked autoplay, a timeout, a hidden video, no reveal — is tested without a browser.
 *
 *   tapToStart ─tap─▶ leadUp ─ended─▶ split ─done─▶ answering ─answer/timeout─▶ awaitingResult
 *        ▲ blocked ──┘                                                              │ result
 *                                                       result ◀─ended─ reveal ◀────┘ (or result,
 *                                                                                    if no reveal)
 */
export type PlayPhase =
  | "tapToStart"
  | "leadUp"
  | "split"
  | "answering"
  | "awaitingResult"
  | "reveal"
  | "result";

export type PlayEvent =
  /** The browser refused to start the video with sound until the player taps. */
  | { type: "autoplayBlocked" }
  | { type: "tapped" }
  | { type: "leadUpEnded" }
  | { type: "splitDone" }
  | { type: "answered" }
  /** The answer came back; `revealUrl` is null when the media is under a moderation cover. */
  | { type: "result"; revealUrl: string | null | undefined }
  | { type: "revealEnded" };

/** The first phase: straight to the split when there is no lead-up to play (a hidden video). */
export const initialPhase = (hasLeadUp: boolean): PlayPhase => (hasLeadUp ? "leadUp" : "split");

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
      return phase === "answering" ? "awaitingResult" : phase;
    case "result":
      // A result can land on any phase before it: a resumed session, or a timeout fired by the
      // clock as the split finished. Never after it.
      if (phase === "reveal" || phase === "result") return phase;
      return event.revealUrl ? "reveal" : "result";
    case "revealEnded":
      return phase === "reveal" ? "result" : phase;
  }
}

/** Whether the options can be picked. */
export const canAnswer = (phase: PlayPhase) => phase === "answering";

/**
 * Whether the options are on screen: from the split until the answer — they fade out the moment
 * it is given, so the frame (and then the reveal) has the screen — and back for the result.
 */
export const optionsVisible = (phase: PlayPhase) => phase === "split" || phase === "answering" || phase === "result";

/** Whether the screen has finished with this question — the reveal has played, or there was none. */
export const isPresentationDone = (phase: PlayPhase) => phase === "result";
