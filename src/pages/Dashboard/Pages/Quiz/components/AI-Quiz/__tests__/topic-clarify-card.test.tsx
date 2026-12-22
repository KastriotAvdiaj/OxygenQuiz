import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TopicClarifyCard } from "../components/topic-clarify-card";

const show = (question = {}) => {
  const onAnswer = vi.fn();
  render(
    <TopicClarifyCard
      question={{ status: "NeedsTopic", question: "The causes of what?", suggestions: ["The causes of the First World War"], ...question }}
      topic="The causes of the"
      onAnswer={onAnswer}
      onBack={vi.fn()}
    />,
  );
  return onAnswer;
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("TopicClarifyCard", () => {
  it("asks the AI's question and goes on with a picked topic", () => {
    const onAnswer = show();
    expect(screen.getByText("The causes of what?")).toBeTruthy();
    press("The causes of the First World War");
    expect(onAnswer).toHaveBeenCalledWith("The causes of the First World War");
  });

  it("starts from the author's own words and lets them add to it", () => {
    const onAnswer = show();
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(box.value).toBe("The causes of the");
    fireEvent.change(box, { target: { value: "The causes of the\nKosovo War " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onAnswer).toHaveBeenCalledWith("The causes of the Kosovo War");
  });

  it("says so when nothing was added, and still allows the topic as it is", () => {
    const onAnswer = show();
    press("Continue");
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Add a few words");
    press("Use it as it is");
    expect(onAnswer).toHaveBeenCalledWith("The causes of the");
  });

  it("asks in its own words when the AI gave neither question nor suggestions", () => {
    show({ question: null, suggestions: null });
    expect(screen.getByText("Can you say a bit more?")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Did you mean" })).toBeNull();
  });
});
