import "@testing-library/jest-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { QuestionUsage as Usage } from "../../api/get-question-usage";
import { DeleteQuestion } from "../Re-Usable-Components/delete-question";
import { QuestionUsage } from "../Re-Usable-Components/question-usage";
import { QuestionType, type AnyQuestion } from "@/types/question-types";

let usage: Usage;
const del = vi.fn();
vi.mock("@/lib/Api-client", async (original) => ({
  ...(await original<object>()),
  api: { get: () => Promise.resolve({ data: usage }) },
  apiService: { delete: (...a: unknown[]) => (del(...a), Promise.resolve({})) },
}));
vi.mock("@/lib/Auth", () => ({
  useUser: () => ({ data: { id: "me", roles: ["User"], permissions: ["question:delete:own"] } }),
}));

const question = { id: 9, user: { id: "me" }, text: "Capital of Malta?" } as unknown as AnyQuestion;

const renderAt = (ui: React.ReactNode, path = "/my-dashboard/questions") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

const base: Usage = { quizzes: [], otherQuizzes: 0, deletedQuizzes: 0, olderVersions: 0, canDelete: true, keptForHistory: false };

describe("where a question is used", () => {
  it("names your quizzes with links, counts other people's private ones, and mentions history", async () => {
    usage = {
      ...base,
      quizzes: [
        { id: 3, title: "Island capitals", status: "Draft", isYours: true },
        { id: 4, title: "Med trivia", status: "Public", isYours: false, author: "nina" },
      ],
      otherQuizzes: 1,
      deletedQuizzes: 2,
      canDelete: false,
    };
    renderAt(<QuestionUsage questionId={9} />);
    expect(await screen.findByRole("link", { name: /^Island capitals/ })).toHaveAttribute("href", "/my-dashboard/quiz/3");
    expect(screen.getByRole("link", { name: "Med trivia" })).toHaveAttribute("href", "/q/4"); // someone else's: its listing
    expect(screen.getByRole("link", { name: "Med trivia" })).toHaveAttribute("title", "Public · by nina");
    expect(screen.getByText(/1 private quiz by other authors/)).toBeInTheDocument();
    expect(screen.getByText("Also in the history of 2 deleted quizzes.")).toBeInTheDocument();
  });

  it("shows the first few quizzes, then +N more", async () => {
    usage = {
      ...base,
      canDelete: false,
      quizzes: ["A", "B", "C", "D", "E"].map((t, i) => ({ id: i + 1, title: `Quiz ${t}`, status: "Public" as const, isYours: true })),
    };
    const user = userEvent.setup();
    renderAt(<QuestionUsage questionId={9} />);
    expect(await screen.findByText("Used in 5 quizzes")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "+2 more" }));
    expect(screen.getAllByRole("link")).toHaveLength(5);
    await user.click(screen.getByRole("button", { name: "Show less" }));
    await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(3));
  });

  it("won't delete a question that's in a quiz now, and says which", async () => {
    usage = { ...base, quizzes: [{ id: 3, title: "Island capitals", status: "Draft", isYours: true }], canDelete: false };
    const user = userEvent.setup();
    renderAt(<DeleteQuestion question={question} questionType={QuestionType.TrueFalse} />);
    await user.click(screen.getByRole("button", { name: "Delete Question" }));

    const dialog = await screen.findByRole("dialog", { name: "Still in a quiz" });
    expect(within(dialog).getByRole("link", { name: /^Island capitals/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("deletes one that's only in deleted quizzes, saying it stays in old results", async () => {
    usage = { ...base, deletedQuizzes: 1, keptForHistory: true };
    const user = userEvent.setup();
    renderAt(<DeleteQuestion question={question} questionType={QuestionType.TrueFalse} />);
    await user.click(screen.getByRole("button", { name: "Delete Question" }));

    const dialog = await screen.findByRole("dialog", { name: "Delete Question" });
    expect(dialog).toHaveTextContent("Results already played on it keep showing it.");
    expect(dialog).toHaveTextContent("Also in the history of 1 deleted quiz.");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(del).toHaveBeenCalledWith("/Questions/9");
  });
});
