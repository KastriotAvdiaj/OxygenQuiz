import "@testing-library/jest-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LobbyChat } from "../lobby-chat";
import { timeLabel } from "../lobby-chat-messenger";
import { LobbyChatWindow } from "../lobby-chat-window";

const player = (username: string) => ({ username, isHost: false, isReady: false });
const line = (username: string, text: string, sentUtc = "") => ({ username, text, sentUtc, isSystem: false });

const show = ({ names = ["ana", "ben"], messages = [] as ReturnType<typeof line>[] } = {}) => {
  const onSend = vi.fn().mockResolvedValue(undefined);
  const onOpenChange = vi.fn();
  const participants = names.map(player);
  render(
    <LobbyChatWindow isOpen onOpenChange={onOpenChange} unreadCount={0} participants={participants} username="ana">
      <LobbyChat
        shell="window"
        messages={messages}
        username="ana"
        participants={participants}
        typing={[]}
        onTyping={vi.fn()}
        onSend={onSend}
      />
    </LobbyChatWindow>,
  );
  return { onSend, onOpenChange };
};

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("the lobby chat window", () => {
  it("is headed by whoever you are talking to", () => {
    show();
    expect(screen.getByRole("heading", { name: "ben" })).toBeInTheDocument();
  });

  it("names everyone else in a bigger lobby", () => {
    show({ names: ["ana", "ben", "cat"] });
    expect(screen.getByRole("heading", { name: "ben, cat" })).toBeInTheDocument();
  });

  it("sends a thumbs up until there is something written, then the text", async () => {
    const { onSend } = show();
    await userEvent.click(screen.getByRole("button", { name: "Send a thumbs up" }));
    expect(onSend).toHaveBeenLastCalledWith("👍");

    await userEvent.type(screen.getByRole("textbox", { name: "Message" }), "hi");
    await userEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(onSend).toHaveBeenLastCalledWith("hi");
    expect(onSend).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("");
  });

  it("closes on Escape, the emoji picker first", async () => {
    const { onOpenChange } = show();
    await userEvent.click(screen.getByRole("button", { name: "Add an emoji" }));
    await userEvent.click(screen.getByRole("button", { name: "Add 🔥" }));
    expect(screen.getByRole("textbox", { name: "Message", hidden: true })).toHaveValue("🔥");
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("textbox", { name: "Message" }));
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("writes the time above the first message and after a quiet stretch", () => {
    const first = line("ben", "one", "2026-12-18T12:00:00Z");
    expect(timeLabel(first)).toMatch(/^18\/12\/2026, \d\d:\d\d$/);
    expect(timeLabel(line("ben", "two", "2026-12-18T12:05:00Z"), first)).toBeNull();
    expect(timeLabel(line("ben", "three", "2026-12-18T12:20:00Z"), first)).not.toBeNull();
  });
});
