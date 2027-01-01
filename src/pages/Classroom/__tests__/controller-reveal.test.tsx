import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { HostedGameView } from "../api/hosted-games";
import { ControllerPage } from "../host/ControllerPage";

const { reveal, view } = vi.hoisted(() => ({
  reveal: vi.fn((_letter: string, options?: { onSettled?: () => void }) => options?.onSettled?.()),
  view: { current: null as unknown },
}));
vi.mock("../api/hosted-games", async (original) => {
  const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isSuccess: false };
  return {
    ...(await original<object>()),
    useHostedGame: () => ({ data: view.current, isLoading: false, dataUpdatedAt: 0, refetch: vi.fn() }),
    useHostedActions: () => new Proxy({}, { get: (_, name) => (name === "reveal" ? { ...idle, mutate: reveal } : idle) }),
  };
});
vi.mock("../host/use-hosted-game-hub", () => ({ useControllerHub: vi.fn() }));

view.current = {
  id: "g", quizTitle: "Board", currentSeat: 0, canOpen: true, moves: [], displaysConnected: 0, isOver: false, timed: false,
  teams: [0, 1].map((seat) => ({ seat, name: `Team ${seat}`, colour: seat ? "blue" : "red", students: [], score: 0, endgameTurnsLeft: null })),
  columns: ["A", "B", "C", "D"].map((letter, c) => ({
    letter, solved: false, solvedBySeat: null, solution: null, points: null, viaFinal: false,
    tiles: [0, 1, 2, 3].map((position) => ({ id: c * 4 + position, position, isOpen: false, openedBySeat: null, text: null })),
  })),
  final: { solved: false, solvedBySeat: null, solution: null, points: null },
} as unknown as HostedGameView;

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const tick = () => fireEvent.click(screen.getByRole("checkbox", { name: "Don't ask again in this game" }));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

it("asks before a reveal, until told not to in this game", async () => {
  render(<ControllerPage />, { wrapper: MemoryRouter });

  // A tick that ends in Cancel is not an answer.
  press("Reveal column A");
  tick();
  press("Cancel");
  await closed();
  press("Reveal column A");
  expect(reveal).not.toHaveBeenCalled();
  expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");

  tick();
  press("Reveal to everyone");
  await closed();
  expect(reveal).toHaveBeenCalledTimes(1);

  press("Reveal column B");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(reveal.mock.lastCall![0]).toBe("B");
});
