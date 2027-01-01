import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SelectedQuizDisplay } from "../selected-quiz-display";

describe("the prompt before a quiz is picked", () => {
  it.each(["the line above the button", "the button"])("opens the picker once from %s", async (from) => {
    const onBrowse = vi.fn();
    render(<SelectedQuizDisplay selectedQuiz={null} isHost={false} onBrowse={onBrowse} />);
    await userEvent.click(
      from === "the button"
        ? screen.getByRole("button", { name: "Suggest a quiz" })
        : screen.getByText("The host is choosing a quiz…"),
    );
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it("opens from the keyboard", async () => {
    const onBrowse = vi.fn();
    render(<SelectedQuizDisplay selectedQuiz={null} isHost onBrowse={onBrowse} />);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });
});
