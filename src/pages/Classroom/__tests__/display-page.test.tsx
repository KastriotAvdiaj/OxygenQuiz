import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { DisplayPage } from "../host/DisplayPage";

const hub = vi.hoisted(() => ({ state: { status: "idle" } as object, join: vi.fn() }));
vi.mock("../host/use-hosted-game-hub", () => ({ useDisplayHub: () => hub }));

const game = (isOver: boolean) => ({
  status: "showing", receivedAtMs: 0,
  view: {
    currentSeat: isOver ? null : 0, canOpen: true, moves: [], isOver, endReason: isOver ? "EndedByHost" : null, timed: false,
    teams: [0, 1].map((seat) => ({ seat, name: `Team ${seat}`, colour: seat ? "blue" : "red", students: [], score: 0, endgameTurnsLeft: null })),
    columns: [], final: { solved: false, solvedBySeat: null, solution: "x", points: null },
  },
});
const show = () => render(<DisplayPage />, { wrapper: MemoryRouter });
const home = () => screen.queryByRole("link", { name: "Home" });

it("has a way home, except while a game is on", () => {
  const page = show();
  expect(home()?.getAttribute("href")).toBe("/");
  page.unmount();

  hub.state = game(false);
  const playing = show();
  expect(home()).toBeNull();
  playing.unmount();

  hub.state = game(true);
  show();
  expect(home()).not.toBeNull();
});

it("says when the code is too short instead of refusing the press", () => {
  hub.state = { status: "idle" };
  show();
  const box = screen.getByLabelText("Screen code");
  const press = () => fireEvent.click(screen.getByRole("button", { name: "Show the game" }));

  fireEvent.change(box, { target: { value: "abc" } });
  press();
  expect(screen.getByRole("alert").textContent).toContain("8 characters");
  expect(hub.join).not.toHaveBeenCalled();

  fireEvent.change(box, { target: { value: "abcd-1234" } });
  expect(screen.queryByRole("alert")).toBeNull();
  press();
  expect(hub.join).toHaveBeenCalledWith("ABCD-1234");
});
