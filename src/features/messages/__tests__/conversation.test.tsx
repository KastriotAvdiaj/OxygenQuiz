import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock("@/lib/Api-client", () => ({ api: calls, apiErrorMessage: (e: Error) => e.message }));
vi.mock("@/hooks/useMultiplayer", () => ({ useMultiplayer: () => ({}) }));
vi.mock("@/lib/Auth", () => ({ useUser: () => ({ data: { id: "me" } }) }));

import { FriendsPanel } from "@/features/friends/components/friends-panel";
import { useFriendsPanel } from "@/features/friends/friends-panel-store";
import { TYPING_LAPSE_MS } from "@/lib/typing";
import type { Conversation } from "../api/messages";
import { friendIsTyping, friendStoppedTyping, useTypingFriends } from "../typing-store";

const line = (id: string, text: string, mine = false) => ({ id, text, mine, sentAt: "2026-12-29T10:00:00Z" });
const conversation = (over: Partial<Conversation> = {}): Conversation => ({
  userId: "id-ben", username: "ben", age: "Allowed", closedBecause: null, messages: [], hasOlder: false, ...over,
});

let answer: (before?: string) => Conversation;
beforeEach(() => {
  Object.values(calls).forEach((c) => c.mockReset().mockResolvedValue({ data: {} }));
  calls.get.mockImplementation(async (url: string, config?: { params?: { before?: string } }) => ({
    data: url === "/friends" ? { friends: [{ userId: "id-ben", username: "ben", since: "2026-12-01T10:00:00Z", online: false }], received: [], sent: [], blocked: [] } : answer(config?.params?.before),
  }));
});

const show = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <FriendsPanel />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  act(() => useFriendsPanel.getState().openChat("id-ben"));
};

describe("a conversation in the friends panel", () => {
  it("sends on Enter, not on Shift+Enter, and quietly returns to the box when there is nothing to send", async () => {
    answer = () => conversation();
    show();
    const box = await screen.findByRole("textbox", { name: "Message ben" });
    await userEvent.type(box, "  {Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(box).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(calls.post).not.toHaveBeenCalled();

    await userEvent.clear(box);
    await userEvent.type(box, "one{Shift>}{Enter}{/Shift}two{Enter}");
    // Blanks are not writing; then once for all these keys, and the message itself.
    expect(calls.post.mock.calls.map((c) => c.slice(0, 2))).toEqual([
      ["/messages/id-ben/typing", undefined],
      ["/messages/id-ben", { text: "one\ntwo" }],
    ]);
    await waitFor(() => expect(box).toHaveValue(""));
  });

  it("says when they are typing, until it lapses or their message comes", async () => {
    answer = () => conversation();
    show();
    await screen.findByRole("textbox", { name: "Message ben" });
    act(() => friendIsTyping("id-someone-else"));
    expect(await screen.findByText("Offline")).toBeInTheDocument();
    expect(screen.queryByText("Typing…")).toBeNull();
    act(() => friendIsTyping("id-ben"));
    expect(screen.getByText("Typing…")).toBeInTheDocument();
    act(() => friendStoppedTyping("id-ben"));
    await waitFor(() => expect(screen.queryByText("Typing…")).toBeNull());

    vi.useFakeTimers();
    try {
      friendIsTyping("id-ben");
      vi.advanceTimersByTime(TYPING_LAPSE_MS - 1);
      friendIsTyping("id-ben"); // still at it
      vi.advanceTimersByTime(TYPING_LAPSE_MS - 1);
      expect(useTypingFriends.getState().ids).toContain("id-ben");
      vi.advanceTimersByTime(1);
      expect(useTypingFriends.getState().ids).not.toContain("id-ben");
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts one time under what the same person says in one breath", async () => {
    const at = (sentAt: string, id: string, mine = false) => ({ ...line(id, id, mine), sentAt });
    answer = () => conversation({
      messages: [
        at("2026-12-29T10:00:00Z", "a"), at("2026-12-29T10:02:00Z", "b"), // together
        at("2026-12-29T10:30:00Z", "c"), // later
        at("2026-12-29T10:31:00Z", "d", true), // someone else
      ],
    });
    show();
    const log = await screen.findByRole("log");
    await within(log).findByText("d");
    expect([...log.querySelectorAll("time")].map((t) => t.dateTime.slice(11, 16))).toEqual(["10:02", "10:30", "10:31"]);
  });

  it("keeps the text when it couldn't be sent", async () => {
    answer = () => conversation();
    calls.post.mockRejectedValue(new Error("Messages aren't available right now."));
    show();
    const box = await screen.findByRole("textbox", { name: "Message ben" });
    await userEvent.type(box, "hi{Enter}");
    expect(await screen.findByText("Messages aren't available right now.")).toBeInTheDocument();
    expect(box).toHaveValue("hi");
  });

  it("puts older messages above, and marks only the newest of theirs as seen", async () => {
    answer = (before) =>
      before === "b"
        ? conversation({ messages: [line("a", "first")] })
        : conversation({ messages: [line("b", "second"), line("c", "third")], hasOlder: true });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Show older messages" }));
    await screen.findByText("first");
    const texts = within(screen.getByRole("log")).getAllByText(/first|second|third/).map((e) => e.textContent);
    expect(texts).toEqual(["first", "second", "third"]);
    expect(calls.put.mock.calls.map((c) => c.slice(0, 2))).toEqual([["/messages/id-ben/read", { upTo: "c" }]]);
  });

  it("asks the birth year first, and refuses what isn't one", async () => {
    answer = () => conversation({ age: "Unknown" });
    show();
    const year = await screen.findByLabelText("What year were you born?");
    expect(screen.queryByRole("textbox", { name: "Message ben" })).toBeNull();
    await userEvent.type(year, "98{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("four digits");
    await userEvent.clear(year);
    await userEvent.type(year, "1998{Enter}");
    expect(calls.put.mock.calls[0].slice(0, 2)).toEqual(["/messages/birth-year", { birthYear: 1998 }]);
  });

  it("keeps a closed conversation readable and reportable, with nowhere to write", async () => {
    answer = () => conversation({ messages: [line("a", "awful"), line("b", "mine", true)], closedBecause: "You and ben aren't friends any more." });
    show();
    await screen.findByText("You and ben aren't friends any more.");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Report: mine" })).toBeNull(); // not your own
    await userEvent.click(screen.getByRole("button", { name: "Report: awful" }));

    const dialog = await screen.findByRole("dialog", { name: /Report/ });
    expect(within(dialog).getByText(/up to 10 before it/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByLabelText("Threatening, sexual or hateful"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Send report" }));
    expect(calls.post.mock.calls[0].slice(0, 2)).toEqual([
      "/messages/reports",
      expect.objectContaining({ messageId: "a", reason: "Offensive" }),
    ]);
  });
});
