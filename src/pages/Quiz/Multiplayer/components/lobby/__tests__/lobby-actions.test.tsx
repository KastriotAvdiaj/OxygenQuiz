import "@testing-library/jest-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LobbyActions } from "../lobby-actions";

const quiz = { id: "1", title: "Map Masters", format: "Classic" as const };
const show = (props: Partial<React.ComponentProps<typeof LobbyActions>>) =>
  render(
    <LobbyActions
      isHost
      isReady={false}
      canStartQuiz={false}
      participants={[]}
      hasSelectedQuiz
      selectedQuiz={quiz}
      onToggleReady={vi.fn()}
      onStartQuiz={vi.fn()}
      {...props}
    />,
  );
/** A Start that can't be pressed wears the muted face. */
const isGreen = (name: string) => screen.getByRole("button", { name }).querySelector(".bg-emerald-700") !== null;
const isMuted = (name: string) => screen.getByRole("button", { name }).querySelector(".bg-muted") !== null;

describe("lobby actions", () => {
  it("asks the host to ready up first, and says why Start can't be pressed", () => {
    show({});
    expect(isGreen("Ready up")).toBe(false);
    expect(isMuted("Start")).toBe(true);
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
    expect(screen.getByText("Waiting for more players…")).toBeInTheDocument();
  });

  it("turns Ready green, and Start blue once everyone is ready", () => {
    show({ isReady: true, canStartQuiz: true });
    expect(isGreen("Ready")).toBe(true);
    expect(isMuted("Start")).toBe(false);
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("gives a guest only the ready button, and the host nothing before a quiz is picked", () => {
    const { unmount } = show({ isHost: false });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    unmount();
    show({ hasSelectedQuiz: false, selectedQuiz: null });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
