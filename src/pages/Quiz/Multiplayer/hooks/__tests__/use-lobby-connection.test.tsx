import { act, renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { useLobbyConnection } from "../use-lobby-connection";

const joinSession = vi.fn();
const lobby = { connection: null, isConnected: true, rejoinError: null, joinSession, leaveSession: vi.fn().mockResolvedValue(undefined) };

vi.mock("@/hooks/useMultiplayer", () => ({ useMultiplayer: () => lobby }));
vi.mock("@/lib/Auth", () => ({ useUser: () => ({ data: { id: "1", username: "ada" } }) }));
vi.mock("@/hooks/use-navigation-guard", () => ({
  useNavigationGuard: () => ({ isBlocked: false, confirm: vi.fn(), cancel: vi.fn(), allow: vi.fn() }),
}));

// The failed-join screen is drawn from the error: clearing it on "Try again" took the heading and the
// way out off the card until the answer came back.
test("the error stays while a failed join is tried again, and goes once it works", async () => {
  joinSession.mockRejectedValueOnce(new Error("Room code doesn't exist."));
  const { result } = renderHook(() => useLobbyConnection({ mode: "join" }), {
    wrapper: ({ children }) => (
      <MemoryRouter initialEntries={["/multiplayer/join?code=GG1KSZ"]}>{children}</MemoryRouter>
    ),
  });
  await waitFor(() => expect(result.current.joinError).toBe("Room code doesn't exist."));

  let finish = () => {};
  joinSession.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
  act(() => void result.current.handleJoinSession());
  expect(result.current.isJoining).toBe(true);
  expect(result.current.joinError).toBe("Room code doesn't exist.");

  await act(async () => finish());
  expect(result.current.hasJoined).toBe(true);
  expect(result.current.joinError).toBeNull();
});
