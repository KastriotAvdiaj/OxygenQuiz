import "@testing-library/jest-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MotionGlobalConfig } from "framer-motion";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { QuizInterface } from "../quiz-interface";
import { QuestionType } from "@/types/question-types";
import { AnswerStatus, type CurrentQuestion, type InstantFeedbackAnswerResult } from "@/types/quiz-session-types";

vi.mock("@/lib/audio", () => ({ audio: { play: vi.fn(), playMusic: vi.fn(), stopMusic: vi.fn() } }));
MotionGlobalConfig.skipAnimations = true;

const question: CurrentQuestion = {
  quizQuestionId: 3,
  questionText: "What happens next?",
  questionType: QuestionType.WhatHappensNext,
  mediaUrl: "https://media.test/videos/lead-up.mp4",
  mediaType: "Video",
  stopFrameUrl: "https://media.test/images/frame.webp",
  leadUpDurationMs: 5_000,
  options: [1, 2, 3, 4].map((id) => ({ id, text: `Option ${id}` })),
  timeLimitInSeconds: 10,
  timeRemainingInSeconds: 10,
};

const answered: InstantFeedbackAnswerResult = {
  status: AnswerStatus.Pending as AnswerStatus, scoreAwarded: 0, isQuizComplete: false, timeSpentInSeconds: 3,
  revealUrl: "https://media.test/videos/reveal.mp4",
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: vi.fn().mockResolvedValue(undefined) });
});
afterEach(() => vi.useRealTimers());

const renderQuiz = (showInstantFeedback: boolean) => {
  const onNextQuestion = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <QuizInterface
          sessionId="s" quizTitle="Fails" category="Funny"
          currentQuestion={question} lastAnswerResult={answered} isSubmitting={false}
          onNextQuestion={onNextQuestion} onSubmitAnswer={vi.fn()} showInstantFeedback={showInstantFeedback}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onNextQuestion;
};

// Two video elements since the reveal preloads beside the lead-up: take the reveal by its name.
const reveal = () => document.querySelector<HTMLVideoElement>('video[aria-label="What really happened"]')!;

/**
 * The quiz waits for a what-happens-next reveal: it is the punchline, and moving on mid-video
 * would cut it off (docs/quiz/what-happens-next-questions.md, "After the answer").
 */
describe("the quiz and a what-happens-next reveal", () => {
  it("without instant feedback, moves on by itself once the reveal has played — not before", () => {
    const onNextQuestion = renderQuiz(false);
    expect(reveal()).toHaveAttribute("src", answered.revealUrl);

    act(() => { vi.advanceTimersByTime(30_000); });
    expect(onNextQuestion).not.toHaveBeenCalled();

    fireEvent.ended(reveal());
    expect(onNextQuestion).toHaveBeenCalledTimes(1);
  });

  it("with instant feedback, offers Next and counts down only after the reveal", () => {
    const onNextQuestion = renderQuiz(true);
    expect(screen.queryByRole("button", { name: /Next/ })).toBeNull();
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(onNextQuestion).not.toHaveBeenCalled();

    fireEvent.ended(reveal());

    expect(screen.getByRole("button", { name: /Next/ })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(onNextQuestion).toHaveBeenCalledTimes(1);
  });
});
