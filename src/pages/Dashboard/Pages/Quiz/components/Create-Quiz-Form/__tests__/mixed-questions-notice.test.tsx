import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { QuestionType, type AnyQuestion } from "@/types/question-types";
import { QuizQuestionProvider, useQuiz } from "../Quiz-questions-context";
import { MixedQuestionsNotice } from "../components/mixed-questions-notice";
import { DEFAULT_NEW_WHAT_HAPPENS_NEXT } from "../constants";

/**
 * The builder's notice when a quiz starts mixing What happens next? clips with other question
 * types — through the provider's own add paths, as the builder uses them.
 */

vi.mock("@/pages/UserRelated/SettingsPage/api/get-settings", () => ({
  useSettingsData: () => ({ data: { askBeforeRemovingQuestion: false } }),
}));
vi.mock("@/pages/UserRelated/SettingsPage/api/update-settings", () => ({
  useUpdateSettings: () => ({ mutate: vi.fn() }),
}));
vi.mock("../../../../Question/api/get-question-editability", () => ({
  useQuestionEditability: () => ({ data: [] }),
}));

const trueFalse = (id: number, text: string) =>
  ({
    id, text, visibility: "Public", media: null, createdAt: "", correctAnswer: true, type: QuestionType.TrueFalse,
    difficulty: { id: 1, level: "Easy", weight: 1, createdAt: "" },
    category: { id: 1, name: "History", emoji: "" },
    language: { id: 1, language: "English", createdAt: "" },
    user: { id: "u", username: "u" },
  }) as unknown as AnyQuestion;

let nextId = -100;
const Harness = () => {
  const { addedQuestions, addQuestionToQuiz } = useQuiz();
  return (
    <div>
      <ol aria-label="questions">
        {addedQuestions.map((q) => <li key={q.id}>{q.type}</li>)}
      </ol>
      <button onClick={() => addQuestionToQuiz({ ...DEFAULT_NEW_WHAT_HAPPENS_NEXT, id: nextId-- })}>add a clip</button>
      <button onClick={() => addQuestionToQuiz(trueFalse(nextId--, "Another"))}>add true/false</button>
      <MixedQuestionsNotice />
    </div>
  );
};

const renderBuilder = (initial: AnyQuestion[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QuizQuestionProvider
        initialQuestions={initial.map((question, i) => ({ question, settings: { pointSystem: "Standard", timeLimitInSeconds: 10, orderInQuiz: i } }))}
      >
        <Harness />
      </QuizQuestionProvider>
    </QueryClientProvider>,
  );

const kinds = () => within(screen.getByRole("list", { name: "questions" })).queryAllByRole("listitem").map((li) => li.textContent);
const notice = () => screen.queryByRole("dialog", { name: "Clips mixed with other questions" });

describe("clips mixed with other questions — the builder's notice", () => {
  beforeEach(() => vi.stubEnv("DEV", false));
  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it("says what mixing costs when a clip joins other questions, and keeps it", async () => {
    renderBuilder([trueFalse(1, "A")]);
    fireEvent.click(screen.getByRole("button", { name: "add a clip" }));

    const dialog = await screen.findByRole("dialog", { name: "Clips mixed with other questions" });
    expect(dialog).toHaveTextContent("only be played solo");
    expect(dialog).toHaveTextContent("won't play full-screen");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep it" }));

    await waitFor(() => expect(notice()).not.toBeInTheDocument());
    expect(kinds()).toEqual([QuestionType.TrueFalse, QuestionType.WhatHappensNext]);
  });

  it("Remove it takes back the add that mixed it", async () => {
    renderBuilder([trueFalse(1, "A")]);
    fireEvent.click(screen.getByRole("button", { name: "add a clip" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove it" }));

    await waitFor(() => expect(notice()).not.toBeInTheDocument());
    expect(kinds()).toEqual([QuestionType.TrueFalse]);
  });

  it("says it once per mix — not for every question after — and never again once ticked", async () => {
    renderBuilder([trueFalse(1, "A")]);
    fireEvent.click(screen.getByRole("button", { name: "add a clip" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove it" }));
    await waitFor(() => expect(notice()).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "add a clip" })); // mixed again — but ticked
    expect(notice()).not.toBeInTheDocument();
  });

  it("is quiet for a quiz of clips alone", () => {
    renderBuilder([]);
    fireEvent.click(screen.getByRole("button", { name: "add a clip" }));
    fireEvent.click(screen.getByRole("button", { name: "add a clip" }));
    expect(notice()).not.toBeInTheDocument();
  });
});
