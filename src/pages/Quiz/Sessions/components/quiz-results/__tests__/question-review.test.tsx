import "@testing-library/jest-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { QuestionReview } from "../question-review";
import { AnswerStatus, type QuizSession } from "@/types/quiz-session-types";

const answer = (id: number, questionType: string, status: AnswerStatus) => ({
  id, questionType, status, questionText: `Text ${id}`, timeSpentInSeconds: 3, score: 100,
  correctAnswerBoolean: true, submittedAnswer: "True", correctAnswerText: "x",
});

const session = {
  id: "s1",
  userAnswers: [
    answer(1, "TrueFalse", AnswerStatus.Correct),
    answer(2, "TypeTheAnswer", AnswerStatus.TimedOut),
  ],
} as unknown as QuizSession;

/** Each question has a Report button, which reads the queries. */
const show = (props: { large?: boolean } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QuestionReview session={session} {...props} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: false, media, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(),
  }));
});

describe("question review", () => {
  it("steps through the questions and stops at both ends", async () => {
    show({ large: true });
    expect(screen.getByText("Question 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous question" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Next question" }));

    expect(screen.getByRole("heading", { name: "Text 2" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "2" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Next question" })).toBeDisabled();
  });

  it("names the type and the outcome in words, not the API's", async () => {
    show();
    await userEvent.click(screen.getByRole("radio", { name: "List" }));

    expect(screen.getByText("True/False")).toBeInTheDocument();
    expect(screen.getByText("Type Answer")).toBeInTheDocument();
    expect(screen.getByText("Timed out")).toBeInTheDocument();
    expect(screen.queryByText("TypeTheAnswer")).not.toBeInTheDocument();
  });
});
