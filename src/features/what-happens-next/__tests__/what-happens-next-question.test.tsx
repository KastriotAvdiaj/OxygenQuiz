import "@testing-library/jest-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MotionGlobalConfig } from "framer-motion";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { WhatHappensNextQuestion } from "../components/what-happens-next-question";
import { QuestionType } from "@/types/question-types";
import { AnswerStatus, type CurrentQuestion, type InstantFeedbackAnswerResult } from "@/types/quiz-session-types";
import { POP_STEP_MS, SPLIT_MS } from "../timing";

vi.mock("@/lib/audio", () => ({ audio: { play: vi.fn(), playMusic: vi.fn(), stopMusic: vi.fn() } }));

const LEAD_UP = "https://media.test/videos/lead-up.mp4";
const REVEAL = "https://media.test/videos/reveal.mp4";

const question: CurrentQuestion = {
  quizQuestionId: 7,
  questionId: 70,
  questionText: "He carries the cake up the stairs. What happens next?",
  questionType: QuestionType.WhatHappensNext,
  mediaUrl: LEAD_UP,
  mediaType: "Video",
  stopFrameUrl: "https://media.test/images/frame.webp",
  leadUpDurationMs: 8_000,
  options: [
    { id: 10, text: "He trips" },
    { id: 11, text: "The dog takes the cake" },
    { id: 12, text: "He drops it on purpose" },
    { id: 13, text: "The cake slides off" },
  ],
  timeLimitInSeconds: 10,
  timeRemainingInSeconds: 10,
};

let play: ReturnType<typeof vi.fn>;

// The exits (options leaving, the tap overlay going) are animations; here they finish at once,
// so the test reads the screen as it settles, not mid-fade.
MotionGlobalConfig.skipAnimations = true;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  play = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: play });
  Object.defineProperty(HTMLMediaElement.prototype, "pause", { configurable: true, value: vi.fn() });
});
afterEach(() => vi.useRealTimers());

const renderPlayer = (props: Partial<React.ComponentProps<typeof WhatHappensNextQuestion>> = {}) => {
  const onSubmit = vi.fn();
  const onRevealEnded = vi.fn();
  const ui = (extra: Partial<React.ComponentProps<typeof WhatHappensNextQuestion>>) => (
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <WhatHappensNextQuestion question={question} onSubmit={onSubmit} onRevealEnded={onRevealEnded} isSubmitting={false} {...props} {...extra} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(ui({}));
  return { onSubmit, onRevealEnded, rerender: (extra: Partial<React.ComponentProps<typeof WhatHappensNextQuestion>>) => view.rerender(ui(extra)), container: view.container };
};

const video = (container: HTMLElement) => container.querySelector("video")!;

/** The lead-up plays to its end, and the screen splits into its four panels. */
const watchToTheStop = async (container: HTMLElement) => {
  fireEvent.ended(video(container));
  await act(async () => { vi.advanceTimersByTime(SPLIT_MS + 50); });
};

/**
 * A what-happens-next question as a player meets it: the video, the four options over its frozen
 * frame, the answer, and the video playing on. Asserted on what the player sees and on the one
 * call the server gets.
 */
describe("What happens next? — playing", () => {
  it("plays the lead-up first, with no options and no clock", () => {
    const { container } = renderPlayer();

    expect(video(container)).toHaveAttribute("src", LEAD_UP);
    expect(play).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /He trips/ })).toBeNull();
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("never has the reveal on the page before the answer", async () => {
    const { container } = renderPlayer();
    await watchToTheStop(container);

    expect(container.innerHTML).not.toContain("reveal");
  });

  it("splits into the four options when the video stops, and a pick is locked in by tapping it again", async () => {
    const { container, onSubmit } = renderPlayer();
    await watchToTheStop(container);

    const pick = screen.getByRole("button", { name: /The dog takes the cake/ });
    expect(screen.getAllByRole("button", { pressed: false }).length).toBeGreaterThanOrEqual(4);
    fireEvent.click(pick);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(pick);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(11);
  });

  it("the options pop up one at a time, A to D, then the clock shows where they meet", async () => {
    const { container } = renderPlayer();
    const shown = () => ["He trips", "The dog takes", "He drops", "The cake slides"].filter((t) => screen.queryByRole("button", { name: new RegExp(t) }));

    fireEvent.ended(video(container));
    await act(async () => { vi.advanceTimersByTime(10); });
    expect(shown()).toEqual(["He trips"]);
    await act(async () => { vi.advanceTimersByTime(POP_STEP_MS); });
    expect(shown()).toEqual(["He trips", "The dog takes"]);
    await act(async () => { vi.advanceTimersByTime(2 * POP_STEP_MS + 50); }); // the split runs on frames
    expect(shown()).toHaveLength(4);
    expect(screen.queryByRole("timer")).toBeNull(); // not before the clock starts

    await act(async () => { vi.advanceTimersByTime(SPLIT_MS); });
    expect(screen.getByRole("timer")).toHaveTextContent("10"); // just the number
  });

  it("the options fade out the moment the answer is given", async () => {
    const { container } = renderPlayer();
    await watchToTheStop(container);
    fireEvent.click(screen.getByRole("button", { name: /He trips/ }));
    expect(screen.getByRole("button", { name: /He trips/ })).toHaveTextContent("Tap again to lock in");
    fireEvent.click(screen.getByRole("button", { name: /He trips/ }));
    await act(async () => { vi.advanceTimersByTime(300); }); // the fade

    // No answer back from the server yet, and already gone: the frame has the screen, then the reveal.
    expect(screen.queryByRole("button", { name: /He trips/ })).toBeNull();
  });

  it("full-screen: the question is a title over the video, no Submit button, the answer in the middle", async () => {
    const { container, rerender } = renderPlayer({ instantFeedback: true, fullScreen: true });
    expect(screen.getByRole("heading", { level: 2, name: question.questionText })).toBeInTheDocument();
    await watchToTheStop(container);
    expect(screen.queryByRole("button", { name: /Submit/ })).toBeNull(); // tap the pick again instead

    fireEvent.click(screen.getByRole("button", { name: /The dog takes/ }));
    fireEvent.click(screen.getByRole("button", { name: /The dog takes/ }));
    rerender({
      instantFeedback: true, fullScreen: true,
      answerResult: { status: AnswerStatus.Correct, scoreAwarded: 120, isQuizComplete: false, timeSpentInSeconds: 2, correctOptionId: 11, revealUrl: REVEAL },
    });
    fireEvent.ended(video(container)); // the replayed seconds reach the stop point

    expect(screen.getByRole("status")).toHaveTextContent("You got it!");
    expect(screen.getByRole("status")).toHaveTextContent("The dog takes the cake");
    expect(screen.getByText("+120 points")).toBeInTheDocument();
  });

  it("can't be answered while the video is still playing", () => {
    const { onSubmit } = renderPlayer();
    // The panels aren't there to press; nothing reaches the server.
    expect(screen.queryAllByRole("button", { name: /He trips/ })).toHaveLength(0);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("after the answer, goes back 3 s and plays on; the answer shows the moment the reveal starts", async () => {
    const { container, onSubmit, onRevealEnded, rerender } = renderPlayer({ instantFeedback: true });
    await watchToTheStop(container);
    fireEvent.click(screen.getByRole("button", { name: /He trips/ }));
    fireEvent.click(screen.getByRole("button", { name: /He trips/ }));
    expect(onSubmit).toHaveBeenCalledWith(10);

    // The options leave; the lead-up plays its last three seconds again (8 s long here).
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(screen.queryByRole("button", { name: /He trips/ })).toBeNull();
    expect(video(container)).toHaveAttribute("src", LEAD_UP);
    expect(video(container).currentTime).toBe(5);
    expect(play).toHaveBeenCalled();

    // The answer comes back meanwhile — and waits for the stop point.
    const result: InstantFeedbackAnswerResult = {
      status: AnswerStatus.Incorrect, scoreAwarded: 0, isQuizComplete: false, timeSpentInSeconds: 2,
      correctOptionId: 11, revealUrl: REVEAL,
    };
    rerender({ instantFeedback: true, answerResult: result });
    expect(screen.queryByRole("status")).toBeNull();

    // The stop point: on into the reveal, and the right answer up over it as it plays.
    fireEvent.ended(video(container));
    expect(video(container)).toHaveAttribute("src", REVEAL);
    const answer = screen.getByRole("status");
    expect(answer).toHaveTextContent("You got it wrong — the correct answer was:");
    expect(answer).toHaveTextContent("The dog takes the cake");
    expect(answer).not.toHaveTextContent("He trips"); // the answer, not the pick
    expect(onRevealEnded).not.toHaveBeenCalled();

    fireEvent.ended(video(container));
    expect(onRevealEnded).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("The dog takes the cake"); // and it stays
  });

  it("an answer slower than the replay: the frame holds, then the reveal and the answer", async () => {
    const { container, rerender } = renderPlayer({ instantFeedback: true });
    await watchToTheStop(container);
    fireEvent.click(screen.getByRole("button", { name: /He trips/ }));
    fireEvent.click(screen.getByRole("button", { name: /He trips/ }));
    fireEvent.ended(video(container)); // replayed to the stop point, nothing back yet
    expect(screen.queryByRole("status")).toBeNull();

    rerender({
      instantFeedback: true,
      answerResult: { status: AnswerStatus.Correct, scoreAwarded: 90, isQuizComplete: false, timeSpentInSeconds: 2, correctOptionId: 10, revealUrl: REVEAL },
    });
    expect(video(container)).toHaveAttribute("src", REVEAL);
    expect(screen.getByRole("status")).toHaveTextContent("You got it!");
  });

  it("has its own sound control, remembered for the next clip", async () => {
    const { container } = renderPlayer();
    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    expect(video(container).muted).toBe(true);
    expect(localStorage.getItem("oxygenquiz:clip-volume")).toContain('"muted":true');
    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
    expect(video(container).muted).toBe(false);
  });

  it("a video this browser can't play doesn't leave the player stuck — and says so", async () => {
    const { container } = renderPlayer();
    expect(screen.queryByText(/couldn't be played/)).not.toBeInTheDocument();

    fireEvent.error(video(container));
    await act(async () => { vi.advanceTimersByTime(SPLIT_MS + 50); });

    expect(screen.getByRole("button", { name: /He trips/ })).toBeEnabled();
    // Not silently: options with no video before them read as a broken question.
    expect(screen.getByText("This video couldn't be played here — answer from the options.")).toBeInTheDocument();
  });

  it("a video refused autoplay and then found unplayable doesn't leave the player at Tap to start", async () => {
    // The order the E2E run met: no gesture, then no decoder.
    play.mockRejectedValueOnce(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
    const { container } = renderPlayer();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("button", { name: /Tap to start/ })).toBeInTheDocument();

    fireEvent.error(video(container));
    await act(async () => { vi.advanceTimersByTime(SPLIT_MS + 50); });

    expect(screen.queryByRole("button", { name: /Tap to start/ })).toBeNull();
    expect(screen.getByRole("button", { name: /He trips/ })).toBeEnabled();
  });

  it("a play() that fails for any reason but a missing gesture moves on too", async () => {
    play.mockRejectedValueOnce(Object.assign(new Error("no decoder"), { name: "NotSupportedError" }));
    renderPlayer();
    await act(async () => { await Promise.resolve(); });
    await act(async () => { vi.advanceTimersByTime(SPLIT_MS + 50); });

    expect(screen.getByRole("button", { name: /He trips/ })).toBeEnabled();
  });

  it("a browser that refuses sound without a gesture asks for one tap", async () => {
    play.mockRejectedValueOnce(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
    renderPlayer();

    // Let the refused play() settle.
    await act(async () => { await Promise.resolve(); });
    const tap = screen.getByRole("button", { name: /Tap to start/ });
    fireEvent.click(tap);
    await act(async () => { vi.advanceTimersByTime(500); });

    expect(screen.queryByRole("button", { name: /Tap to start/ })).toBeNull();
    expect(play).toHaveBeenCalledTimes(2);
  });
});
