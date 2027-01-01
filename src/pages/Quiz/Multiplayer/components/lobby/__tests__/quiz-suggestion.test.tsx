import "@testing-library/jest-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LobbyChatView, type LobbyChatViewProps } from "../lobby-chat-view";

const quiz = { id: "7", title: "Ben's draft", category: "Science", difficulty: "Easy", questionCount: 5 };
const show = (props: Partial<LobbyChatViewProps>) =>
  render(
    <LobbyChatView
      messages={[{ username: "ben", text: "Suggested a quiz: Ben's draft", sentUtc: "", isSystem: false, suggestedQuiz: quiz }]}
      username="ana"
      draft=""
      sending={false}
      onDraftChange={vi.fn()}
      onSubmit={vi.fn()}
      {...props}
    />,
  );
const pick = () => screen.queryByRole("button", { name: "Pick this quiz: Ben's draft" });

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as never;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("a suggested quiz in the lobby chat", () => {
  it("is picked by the host with one press", async () => {
    const onPickQuiz = vi.fn();
    show({ onPickQuiz });
    await userEvent.click(pick()!);
    expect(onPickQuiz).toHaveBeenCalledWith(quiz);
  });

  it("is only something to look at for everyone else", () => {
    show({});
    expect(screen.getByText("Ben's draft")).toBeInTheDocument();
    expect(pick()).not.toBeInTheDocument();
  });

  it("says when it is the current pick, and can't be pressed again", () => {
    show({ onPickQuiz: vi.fn(), selectedQuizId: "7" });
    expect(screen.getByText("Picked")).toBeInTheDocument();
    expect(pick()).not.toBeInTheDocument();
  });
});
