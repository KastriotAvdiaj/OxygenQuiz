import "@testing-library/jest-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QuizOverview } from "../quiz-overview";
import { AnswerStatus, type QuizSession } from "@/types/quiz-session-types";

const answer = (id: number, status: AnswerStatus) => ({ id, status }) as unknown as QuizSession["userAnswers"][number];

// 3 right, 1 wrong, 3 ran out: 3 / 7 → 43.
const session = {
  id: "s1",
  quizId: 1,
  quizTitle: "English Idioms",
  category: "Language",
  startTime: "2026-12-02T20:00:00Z",
  endTime: "2026-12-02T20:02:35Z",
  totalScore: 8189,
  userAnswers: [
    answer(1, AnswerStatus.Correct), answer(2, AnswerStatus.Correct), answer(3, AnswerStatus.Correct),
    answer(4, AnswerStatus.Incorrect),
    answer(5, AnswerStatus.TimedOut), answer(6, AnswerStatus.TimedOut), answer(7, AnswerStatus.TimedOut),
  ],
} as unknown as QuizSession;

const reducedMotion = (on: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: on && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: vi.fn(),
    addListener: vi.fn(), // framer-motion still uses the old API
    removeListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

/** The digits a sighted player sees (the counting span), as opposed to the screen-reader value. */
const shownScore = () => screen.getByText("Final Score").parentElement!.querySelector('[aria-hidden="true"]')!;

afterEach(() => vi.unstubAllGlobals());

describe("results overview", () => {
  it("counts the score up from 0 on arrival — screen readers get the final value", () => {
    reducedMotion(false);
    render(<QuizOverview session={session} entrance />);
    expect(shownScore()).toHaveTextContent(/^0$/);
    expect(screen.getByText("43")).toHaveClass("sr-only");
  });

  it("shows the numbers at rest once the entrance has been seen", () => {
    reducedMotion(false);
    render(<QuizOverview session={session} entrance={false} />);
    expect(shownScore()).toHaveTextContent(/^43$/);
  });

  it("under reduced motion the numbers arrive at their final values", () => {
    reducedMotion(true);
    render(<QuizOverview session={session} entrance />);
    expect(shownScore()).toHaveTextContent(/^43$/);
  });

  it("says how many ran out, so the score adds up", () => {
    reducedMotion(false);
    render(<QuizOverview session={session} />);
    expect(screen.getByText(/3 Correct/)).toBeInTheDocument();
    expect(screen.getByText(/1 Incorrect/)).toBeInTheDocument();
    expect(screen.getByText(/3 Timed out/)).toBeInTheDocument();
  });
});
