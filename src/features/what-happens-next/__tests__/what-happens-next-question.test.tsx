import "@testing-library/jest-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "framer-motion";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { WhatHappensNextQuestion } from "../components/what-happens-next-question";
import { QuestionType } from "@/types/question-types";
import { AnswerStatus, type CurrentQuestion, type InstantFeedbackAnswerResult } from "@/types/quiz-session-types";
import { ANSWER_FADE_MS, COUNTDOWN_MS, OPTIONS_AT_MS, POP_STEP_MS, QUESTION_AT_MS, QUESTION_FLOATS_AT_MS, REWIND_HOLD_MS, SPLIT_MS } from "../timing";
import { audio } from "@/lib/audio";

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

/** The video on screen — the lead-up, or once it starts, the reveal (mounted unseen before that). */
const video = (container: HTMLElement) =>
  container.querySelector<HTMLVideoElement>('video[data-active="true"]') ?? container.querySelector("video")!;

/** 3, 2, 1 — then the clip starts. */
const countDown = async () => {
  await act(async () => { vi.advanceTimersByTime(COUNTDOWN_MS + 50); });
};

/** The countdown, the lead-up to its end, and the four options up. */
const watchToTheStop = async (container: HTMLElement) => {
  await countDown();
  fireEvent.ended(video(container));
  await act(async () => { vi.advanceTimersByTime(SPLIT_MS + 50); });
};

/**
 * A what-happens-next question as a player meets it: the video, the four options over its frozen
 * frame, the answer, and the video playing on. Asserted on what the player sees and on the one
 * call the server gets.
 */
describe("What happens next? — playing", () => {
  it("counts down 3, 2, 1 — a tick each — before the clip starts", async () => {
    renderPlayer();
    expect(screen.getByRole("timer", { name: "Starting in 3" })).toHaveTextContent("3");
    expect(play).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1050); });
    expect(screen.getByRole("timer", { name: "Starting in 2" })).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("timer", { name: "Starting in 1" })).toBeInTheDocument();
    expect(vi.mocked(audio.play).mock.calls.filter(([s]) => s === "tick")).toHaveLength(3);

    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(play).toHaveBeenCalled();
    expect(screen.queryByRole("timer", { name: /Starting in/ })).toBeNull();
  });

  it("plays the lead-up first, with no options and no clock", async () => {
    const { container } = renderPlayer();
    await countDown();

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

  it("at the stop: a snap and a ⏸, the question in the middle under it, then up to the top", async () => {
    const { container } = renderPlayer({ fullScreen: true });
    await countDown();
    vi.mocked(audio.play).mockClear();

    fireEvent.ended(video(container));
    await act(async () => { vi.advanceTimersByTime(20); });
    expect(audio.play).toHaveBeenCalledWith("freeze");
    expect(screen.getByLabelText("Paused")).toBeInTheDocument();
    expect(screen.queryByText(question.questionText, { selector: "p" })).toBeNull(); // the ⏸ alone first

    await act(async () => { vi.advanceTimersByTime(QUESTION_AT_MS + 50); });
    expect(screen.getByLabelText("Paused")).toBeInTheDocument(); // still there, moved up for it
    const inTheMiddle = screen.getByText(question.questionText, { selector: "p" });
    expect(screen.queryByRole("button", { name: /He trips/ })).toBeNull(); // the options wait for it

    await act(async () => { vi.advanceTimersByTime(QUESTION_FLOATS_AT_MS - QUESTION_AT_MS); });
    await act(async () => { vi.advanceTimersByTime(50); }); // the ⏸'s exit, a frame on
    expect(screen.queryByLabelText("Paused")).toBeNull();
    // The same element, floated up — never swapped for another (that swap drew it oversized).
    expect(screen.getByText(question.questionText, { selector: "p" })).toBe(inTheMiddle);
    expect(screen.getByRole("heading", { level: 2, name: question.questionText })).toBeInTheDocument();
  });

  it("says which question is starting over the countdown", () => {
    renderPlayer({ questionNumber: 1, totalQuestions: 5 });
    expect(screen.getByRole("timer", { name: "Question 1 starts in 3" })).toHaveTextContent("First question");
    expect(screen.getByRole("timer")).toHaveTextContent("1 of 5");
  });

  it("the options pop up one at a time, A to D, then the clock shows where they meet", async () => {
    const { container } = renderPlayer();
    const shown = () => ["He trips", "The dog takes", "He drops", "The cake slides"].filter((t) => screen.queryByRole("button", { name: new RegExp(t) }));

    await countDown();
    fireEvent.ended(video(container));
    await act(async () => { vi.advanceTimersByTime(OPTIONS_AT_MS - 50); });
    expect(shown()).toEqual([]); // the question's entrance comes first
    await act(async () => { vi.advanceTimersByTime(70); });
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
    await act(async () => { vi.advanceTimersByTime(ANSWER_FADE_MS + 50); }); // the fade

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

    // The options leave, and a beat on the stop frame — the clip waits for it.
    play.mockClear();
    await act(async () => { vi.advanceTimersByTime(REWIND_HOLD_MS - 100); });
    expect(screen.queryByRole("button", { name: /He trips/ })).toBeNull();
    expect(play).not.toHaveBeenCalled();

    // Then the lead-up plays its last three seconds again (8 s long here).
    await act(async () => { vi.advanceTimersByTime(150); });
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
    // …and the reveal starts loading, unseen, so the cut to it at the stop point is instant.
    const waiting = container.querySelector(`video[src="${REVEAL}"]`)!;
    expect(waiting).toHaveAttribute("preload", "auto");
    expect(waiting).toHaveClass("invisible");
    expect(video(container)).toHaveAttribute("src", LEAD_UP);

    // The stop point: on into the reveal, and the right answer up over it as it plays.
    fireEvent.ended(video(container));
    expect(video(container)).toHaveAttribute("src", REVEAL);
    const answer = screen.getByRole("status");
    expect(answer).toHaveTextContent("You got it wrong, the correct answer was:");
    expect(answer).toHaveTextContent("The dog takes the cake");
    // The correct option's own panel — B's green, see-through as it was — now in the middle.
    const panel = within(answer).getByText("The dog takes the cake").parentElement!;
    expect(panel).toHaveClass("bg-green-500/55", "left-1/4", "top-1/4", "w-1/2", "h-1/2");
    expect(answer).not.toHaveTextContent("He trips"); // the answer, not the pick
    expect(onRevealEnded).not.toHaveBeenCalled();

    fireEvent.ended(video(container));
    expect(onRevealEnded).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("The dog takes the cake"); // and it stays
  });

  it("a right answer shows its panel in the middle too, though it comes back without the key", async () => {
    const { container, rerender } = renderPlayer({ instantFeedback: true });
    await watchToTheStop(container);
    fireEvent.click(screen.getByRole("button", { name: /The dog takes the cake/ }));
    fireEvent.click(screen.getByRole("button", { name: /The dog takes the cake/ }));
    await act(async () => { vi.advanceTimersByTime(300); });

    // As the API sends it: no correctOptionId on a right answer.
    rerender({ instantFeedback: true, answerResult: {
      status: AnswerStatus.Correct, scoreAwarded: 900, isQuizComplete: false, timeSpentInSeconds: 2, revealUrl: REVEAL,
    } });
    fireEvent.ended(video(container));

    const answer = screen.getByRole("status");
    expect(answer).toHaveTextContent("You got it!");
    const panel = within(answer).getByText("The dog takes the cake").parentElement!;
    expect(panel).toHaveClass("bg-green-500/55", "left-1/4", "top-1/4");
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
    await countDown();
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
    await countDown();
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
    await countDown();
    await act(async () => { await Promise.resolve(); });
    await act(async () => { vi.advanceTimersByTime(SPLIT_MS + 50); });

    expect(screen.getByRole("button", { name: /He trips/ })).toBeEnabled();
  });

  it("a browser that refuses sound without a gesture asks for one tap", async () => {
    play.mockRejectedValueOnce(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
    renderPlayer();
    await countDown();

    // Let the refused play() settle.
    await act(async () => { await Promise.resolve(); });
    const tap = screen.getByRole("button", { name: /Tap to start/ });
    fireEvent.click(tap);
    await act(async () => { vi.advanceTimersByTime(500); });

    expect(screen.queryByRole("button", { name: /Tap to start/ })).toBeNull();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("credits a free library clip behind an ⓘ, and shows no ⓘ for the author's own", () => {
    const { rerender } = renderPlayer();
    expect(screen.queryByRole("button", { name: "Video credit" })).not.toBeInTheDocument();

    rerender({
      question: { ...question, mediaCredit: "Video: NASA", mediaCreditUrl: "https://images.nasa.gov/details/KSC-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Video credit" }));
    expect(screen.getByRole("link", { name: "Video: NASA" })).toHaveAttribute("href", "https://images.nasa.gov/details/KSC-1");
  });
});
