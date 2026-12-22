import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { JoinForm } from "../lobby/join-form";

const Form = ({ onJoin, code = "", isJoining = false }: { onJoin: () => void; code?: string; isJoining?: boolean }) => {
  const [sessionId, setSessionId] = useState(code);
  return (
    <MemoryRouter>
      <JoinForm
        mode="join"
        username="kastriot"
        sessionId={sessionId}
        isConnected
        isJoining={isJoining}
        joinError="Room not found. Check the code and try again."
        onSessionIdChange={setSessionId}
        onJoin={onJoin}
      />
    </MemoryRouter>
  );
};

describe("the lobby page's code form, after a failed join", () => {
  it("asks for a code when Try again is pressed without one, and clears that on typing", () => {
    const onJoin = vi.fn();
    render(<Form onJoin={onJoin} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onJoin).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Enter the room code");

    fireEvent.change(screen.getByLabelText("Try another code"), { target: { value: "ab12cd" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onJoin).toHaveBeenCalledOnce();
  });

  it("doesn't join twice when Enter is pressed while it is joining", () => {
    const onJoin = vi.fn();
    render(<Form onJoin={onJoin} code="AB12CD" isJoining />);
    fireEvent.keyDown(screen.getByLabelText("Try another code"), { key: "Enter" });
    expect(onJoin).not.toHaveBeenCalled();
  });
});
