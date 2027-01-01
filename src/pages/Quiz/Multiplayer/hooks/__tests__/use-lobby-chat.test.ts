import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TYPING_EVERY_MS, TYPING_LAPSE_MS } from "@/lib/typing";
import { useLobbyChat } from "../use-lobby-chat";

const handlers: Record<string, (payload: unknown) => void> = {};
const connection = {
  on: (name: string, handler: (payload: unknown) => void) => void (handlers[name] = handler),
  off: (name: string) => void delete handlers[name],
  send: vi.fn(() => Promise.resolve()),
};
const sendLobbyMessage = vi.fn(() => Promise.resolve());
vi.mock("@/hooks/useMultiplayer", () => ({
  useMultiplayer: () => ({ connection, sendLobbyMessage }),
}));

const receive = (event: string, payload: unknown) => act(() => handlers[event](payload));
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  connection.send.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("who is typing in the lobby chat", () => {
  it("lapses unless they keep typing", () => {
    const { result } = renderHook(() => useLobbyChat("ROOM01"));

    receive("PlayerTyping", "ben");
    pass(TYPING_EVERY_MS);
    receive("PlayerTyping", "ben");
    pass(TYPING_EVERY_MS);
    expect(result.current.typing).toEqual(["ben"]);

    pass(TYPING_LAPSE_MS);
    expect(result.current.typing).toEqual([]);
  });

  it("ends with their message, and nobody else's", () => {
    const { result } = renderHook(() => useLobbyChat("ROOM01"));
    receive("PlayerTyping", "ben");
    receive("PlayerTyping", "cat");

    receive("ChatMessageReceived", { username: "ben", text: "hi", sentUtc: "", isSystem: false });

    expect(result.current.typing).toEqual(["cat"]);
  });

  it("is told to the others once per interval, and again right after a message", async () => {
    const { result } = renderHook(() => useLobbyChat("ROOM01"));

    result.current.notifyTyping();
    result.current.notifyTyping();
    expect(connection.send).toHaveBeenCalledTimes(1);
    expect(connection.send).toHaveBeenCalledWith("Typing", "ROOM01");

    await act(() => result.current.send("hi"));
    result.current.notifyTyping();
    expect(connection.send).toHaveBeenCalledTimes(2);

    pass(TYPING_EVERY_MS);
    result.current.notifyTyping();
    expect(connection.send).toHaveBeenCalledTimes(3);
  });
});
