import "@testing-library/jest-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LobbyChatView, type LobbyChatViewProps } from "../lobby-chat-view";

const line = (username: string, text: string, isSystem = false) => ({ username, text, sentUtc: "", isSystem });
const show = (props: Partial<LobbyChatViewProps>) =>
  render(
    <LobbyChatView
      messages={[]}
      username="ana"
      draft=""
      sending={false}
      onDraftChange={vi.fn()}
      onSubmit={vi.fn()}
      {...props}
    />,
  );

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as never;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("the lobby chat", () => {
  it("names a player once per run of messages, and never yourself", () => {
    show({ messages: [line("ben", "one"), line("ben", "two"), line("ana", "mine"), line("ben", "three")] });

    expect(screen.getAllByText("ben")).toHaveLength(2);
    expect(screen.queryByText("ana")).not.toBeInTheDocument();
  });

  it.each([
    [["ben"], "ben is typing"],
    [["ben", "cat"], "ben and cat are typing"],
    [["ben", "cat", "dan"], "Several players are typing"],
    [["ben", "ana"], "ben is typing"], // ana is you, on another tab
  ])("says who is typing: %j", (typing, text) => {
    show({ typing });
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
