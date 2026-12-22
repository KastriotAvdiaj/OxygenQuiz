import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TopNotification } from "../TopNotification";

// Real timers, kept short: framer-motion's exit, which is what calls onDismiss, doesn't finish on
// faked ones.
const TIMEOUT = 150;

const show = () => {
  const onDismiss = vi.fn();
  render(
    <TopNotification
      notification={{ id: "1", type: "success", title: "Correct!", message: "+100 points" }}
      onDismiss={onDismiss}
      timeout={TIMEOUT}
    />
  );
  return onDismiss;
};
/** Not inside `act`: that holds the toast's own updates back until the wait is over, so it could never be caught closing. */
const wait = async (ms: number) => {
  const end = Date.now() + ms;
  await waitFor(() => expect(Date.now()).toBeGreaterThanOrEqual(end), { timeout: ms + 1000 });
};
const dismissed = (onDismiss: ReturnType<typeof show>) =>
  waitFor(() => expect(onDismiss).toHaveBeenCalledWith("1"), { timeout: 4000 });
/** Longer than the timeout, the second a toast keeps once let go, and the exit together. */
const LONG = 2500;

describe("a quiz toast closes itself", () => {
  it("after its timeout", async () => {
    await dismissed(show());
  });

  it("but not while the pointer is on it, and not the instant it leaves", async () => {
    const onDismiss = show();
    const toast = screen.getByRole("alert").parentElement!;
    fireEvent.pointerEnter(toast);
    await wait(LONG);
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.pointerLeave(toast);
    const left = Date.now();
    await dismissed(onDismiss);
    expect(Date.now() - left).toBeGreaterThanOrEqual(950);
  });

  it("nor while its close button has the keyboard's focus", async () => {
    const onDismiss = show();
    const close = screen.getByRole("button", { name: "Close" });
    act(() => close.focus());
    await wait(LONG);
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => close.blur());
    await dismissed(onDismiss);
  });
}, 15000);
