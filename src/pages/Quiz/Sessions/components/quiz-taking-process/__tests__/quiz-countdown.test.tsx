import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuizCountdown } from "../quiz-countdown";

describe("the countdown before the first question", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const second = () => act(() => void vi.advanceTimersByTime(1000));

  it("asks for the question once, after three seconds, whatever its parent does meanwhile", () => {
    const onDone = vi.fn();
    const view = () => <QuizCountdown quizTitle="Idioms" totalQuestions={7} onDone={() => onDone()} />;
    const { rerender } = render(view());

    second();
    second();
    rerender(view()); // a new onDone each time, as the page passes it
    act(() => void vi.advanceTimersByTime(900));
    expect(onDone).not.toHaveBeenCalled();

    act(() => void vi.advanceTimersByTime(100));
    rerender(view());
    second();
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("starts at once on Start now, and doesn't ask again when the time is up", () => {
    const onDone = vi.fn();
    render(<QuizCountdown quizTitle="Idioms" totalQuestions={7} onDone={onDone} />);

    fireEvent.click(screen.getByRole("button", { name: "Start now" }));
    expect(onDone).toHaveBeenCalledOnce();
    act(() => void vi.advanceTimersByTime(5000));
    expect(onDone).toHaveBeenCalledOnce();
  });
});
