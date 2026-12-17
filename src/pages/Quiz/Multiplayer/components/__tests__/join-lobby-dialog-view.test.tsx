import "@testing-library/jest-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { JoinLobbyDialogView } from "../join-lobby-dialog-view";

const Dialog = ({ onJoin }: { onJoin: () => void }) => {
  const [code, setCode] = useState("");
  return (
    <JoinLobbyDialogView
      open
      onOpenChange={() => {}}
      username="kastriot"
      signedIn
      roomCode={code}
      onRoomCodeChange={setCode}
      error={null}
      connectionStatus={{ status: "connected" } as never}
      onJoin={onJoin}
      onCancel={() => {}}
    />
  );
};

describe("Join a lobby", () => {
  afterEach(cleanup);

  it("asks for the room code when Join is pressed without one, instead of a dead button", async () => {
    const onJoin = vi.fn();
    render(<Dialog onJoin={onJoin} />);
    const join = screen.getByRole("button", { name: "Join Lobby" });
    expect(join).toBeEnabled();

    await userEvent.click(join);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the room code your host shared.");
    expect(onJoin).not.toHaveBeenCalled();

    await userEvent.type(screen.getByPlaceholderText("XXXXXX"), "ab12cd");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(join);
    expect(onJoin).toHaveBeenCalledOnce();
  });
});
