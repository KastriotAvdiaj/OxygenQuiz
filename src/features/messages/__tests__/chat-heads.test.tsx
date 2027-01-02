import "@testing-library/jest-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const overview = vi.hoisted(() => ({ conversations: [] as object[] }));
vi.mock("@/lib/Auth", () => ({ useUser: () => ({ data: { id: "me" } }) }));
vi.mock("../api/messages", () => ({ useMessagesOverview: () => ({ data: overview }) }));

import { useFriendsPanel } from "@/features/friends/friends-panel-store";
import { showChatHead, useChatHeads } from "../chat-heads-store";
import { ChatHeads } from "../components/chat-heads";

const chat = (username: string, unread: number) => ({ userId: `id-${username}`, username, unread, lastAt: "" });
const head = (name: string) => screen.queryByRole("button", { name: new RegExp(`^Chat with ${name}`) });

beforeEach(() => {
  useChatHeads.setState({ shown: {} });
  useFriendsPanel.setState({ isOpen: false, chatWith: null, profileOf: null });
  overview.conversations = [chat("ben", 2), chat("cat", 0)];
});

it("shows whoever wrote, until removed, and again when they write again", async () => {
  render(<ChatHeads />);
  expect(head("ben")).toHaveAccessibleName("Chat with ben, 2 new");
  expect(head("cat")).toBeNull(); // nothing new from them

  await userEvent.click(screen.getByRole("button", { name: "Remove the chat with ben" }));
  await waitFor(() => expect(head("ben")).toBeNull());

  act(() => showChatHead("id-ben")); // what the hub does with each message
  expect(head("ben")).toBeInTheDocument();
});

it("opens the chat, makes way for the panel, and is still there once it was read", async () => {
  render(<ChatHeads />);
  await userEvent.click(head("ben")!);
  expect(useFriendsPanel.getState()).toMatchObject({ isOpen: true, chatWith: "id-ben" });
  await waitFor(() => expect(head("ben")).toBeNull());

  overview.conversations = [chat("ben", 0)];
  act(() => useFriendsPanel.getState().close());
  expect(head("ben")).toHaveAccessibleName("Chat with ben");
});
