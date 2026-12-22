import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlayAgainButton } from "../play-again-button";

const hub = vi.hoisted(() => ({ createSession: vi.fn(), selectQuiz: vi.fn() }));
vi.mock("@/hooks/useMultiplayer", () => ({ useMultiplayer: () => hub }));
vi.mock("@/lib/Auth", () => ({ useUser: () => ({ data: { id: "me", username: "ana" } }) }));

const session = { quizId: 7, quizTitle: "Capitals", category: "Geography", totalQuestions: 8, format: "Classic" as const };

const show = (playerCount: number) => {
  const router = createMemoryRouter([
    { path: "/", element: <PlayAgainButton session={session} playerCount={playerCount} /> },
    { path: "*", element: <p>elsewhere</p> },
  ]);
  render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByRole("button", { name: "Play again" }));
  return router;
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("PlayAgainButton", () => {
  beforeEach(() => {
    hub.createSession.mockReset().mockResolvedValue(undefined);
    hub.selectQuiz.mockReset().mockResolvedValue(undefined);
  });

  it("asks before a single-player quiz starts", () => {
    const router = show(0);
    expect(router.state.location.pathname).toBe("/");
    expect(screen.queryByRole("button", { name: "Play together" })).toBeNull();
    press("Start quiz");
    expect(router.state.location.pathname).toBe("/quiz/7/play");
  });

  it("opens a lobby with the quiz picked for a match", async () => {
    const router = show(3);
    press("Play together");
    press("Create Lobby");

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/multiplayer\/lobby\//));
    const code = router.state.location.pathname.split("/").pop();
    expect(hub.createSession).toHaveBeenCalledWith(code, expect.any(String), 3);
    expect(hub.selectQuiz).toHaveBeenCalledWith(code, expect.objectContaining({ id: "7", title: "Capitals" }));
  });

  it("still opens the lobby when the quiz can't be picked", async () => {
    hub.selectQuiz.mockRejectedValue(new Error("You can't host this quiz."));
    const router = show(2);
    press("Play together");
    press("Create Lobby");
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/multiplayer\/lobby\//));
  });

  it("plays alone only when a match's player chooses to", () => {
    const router = show(2);
    expect(router.state.location.pathname).toBe("/");
    press("Play alone");
    expect(router.state.location.pathname).toBe("/quiz/7/play");
  });
});
