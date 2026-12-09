import "@testing-library/jest-dom";
import { useState } from "react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MotionGlobalConfig } from "framer-motion";

import { BoardExplainer } from "../board-explainer";
import { boardExplainerFlag } from "../board-explainer-flag";

const KEY = "oxygenquiz:associations:board-explainer-seen";

/** Opened as the builder does: by itself until the box is ticked, and from a button any time. */
function Harness() {
  const [open, setOpen] = useState(() => !boardExplainerFlag.seen());
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        How boards work
      </button>
      <BoardExplainer open={open} onOpenChange={setOpen} />
    </>
  );
}

describe("BoardExplainer", () => {
  beforeAll(() => {
    MotionGlobalConfig.skipAnimations = true;
  });
  beforeEach(() => window.localStorage.clear());

  it("walks through its three steps, forwards and back", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(await screen.findByRole("dialog", { name: "Four clues lead to each column's solution" })).toBeInTheDocument();
    expect(screen.getByText(/no tile counts for more than another/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("dialog", { name: "The four solutions lead to the final" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("dialog", { name: "Four clues lead to each column's solution" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("dialog", { name: "Add the spellings players might type" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start building" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is remembered only with Don't show this again ticked", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(await screen.findByRole("button", { name: "Close" }));
    expect(window.localStorage.getItem(KEY)).toBeNull();

    await user.click(screen.getByRole("button", { name: "How boards work" }));
    await user.click(screen.getByRole("checkbox", { name: "Don't show this again" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(window.localStorage.getItem(KEY)).toBe("1");
  });

  it("starts again from the first step when reopened", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(KEY, "1");
    render(<Harness />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "How boards work" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "How boards work" }));
    expect(screen.getByRole("dialog", { name: "Four clues lead to each column's solution" })).toBeInTheDocument();
  });
});
