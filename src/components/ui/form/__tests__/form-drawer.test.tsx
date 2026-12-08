import "@testing-library/jest-dom";
import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { FormDrawer } from "../form-drawer";

/**
 * A walkthrough the form opens over the page, as the video cut editor's PageSpotlight does: on
 * <body>, outside the panel, with a Next button keyed by step — so the button pressed is gone
 * from the page by the click Radix judges "outside" on. In a browser React commits a click's update
 * in a microtask, which runs between the click's listeners — before Radix's, on the document.
 * jsdom dispatches the click as one script call, with no microtasks between listeners, so
 * flushSync stands in for that.
 */
function Walkthrough() {
  const [step, setStep] = useState(1);
  return createPortal(
    // pointer-events: auto, as the real one has — a Radix modal turns them off on <body>.
    <div data-page-spotlight="" style={{ pointerEvents: "auto" }}>
      <button key={step} type="button" onClick={() => flushSync(() => setStep((s) => s + 1))}>
        Next {step}
      </button>
    </div>,
    document.body,
  );
}

const renderDrawer = () =>
  render(
    <FormDrawer
      title="Create a question"
      isDone={false}
      triggerButton={<button type="button">Open</button>}
      submitButton={<button type="submit">Submit</button>}
    >
      <Walkthrough />
    </FormDrawer>,
  );

describe("FormDrawer", () => {
  it("stays open when a walkthrough over the page replaces the button that was pressed", async () => {
    // Radix aria-hides what sits outside the dialog on <body>, the walkthrough included.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderDrawer();
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByRole("dialog", { name: "Create a question" })).toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Next 1", hidden: true }));
    await user.click(await screen.findByRole("button", { name: "Next 2", hidden: true }));

    expect(screen.getByRole("dialog", { name: "Create a question" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next 3", hidden: true })).toBeInTheDocument();
  });

  it("still closes on a press outside everything", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderDrawer();
    await user.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByRole("dialog", { name: "Create a question" });

    await user.click(document.body);

    await expect.poll(() => screen.queryByRole("dialog", { name: "Create a question" })).toBeNull();
  });
});
