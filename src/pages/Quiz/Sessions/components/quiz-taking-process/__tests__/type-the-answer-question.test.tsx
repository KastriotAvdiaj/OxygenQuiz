import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { InstantFeedbackAnswerResult } from "@/types/quiz-session-types";
import { TypeTheAnswerQuestion } from "../question-display-type-files/type-the-answer-question";

const type = async (text: string, status: "Correct" | "Incorrect") => {
  const props = { onSubmit: vi.fn(), isSubmitting: false, instantFeedback: true };
  const { rerender } = render(<TypeTheAnswerQuestion {...props} />);
  await userEvent.type(screen.getByRole("textbox"), text);
  const answerResult = { status, correctAnswer: "Mitochondria" } as unknown as InstantFeedbackAnswerResult;
  rerender(<TypeTheAnswerQuestion {...props} answerResult={answerResult} />);
};

describe("TypeTheAnswerQuestion", () => {
  it("shows how the answer is written when a typo was accepted", async () => {
    await type("mitoxhondria", "Correct");
    expect(screen.getByText("Full answer:")).toBeTruthy();
    expect(screen.getByText("Mitochondria")).toBeTruthy();
  });

  it("says nothing more when only capitals differ", async () => {
    await type("mitochondria", "Correct");
    expect(screen.queryByText("Mitochondria")).toBeNull();
  });

  it("still shows the answer to a wrong one", async () => {
    await type("nucleus", "Incorrect");
    expect(screen.getByText("Correct answer:")).toBeTruthy();
  });
});
