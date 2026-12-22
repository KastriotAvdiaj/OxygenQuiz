import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Link, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { usePlayReview } from "../use-play-review";

const List = () => {
  const { playId, openFromClick, step, close } = usePlayReview();
  return (
    <>
      <p>open: {playId ?? "none"}</p>
      <Link to="/quiz/results/a" onClick={(e) => openFromClick(e, "a")}>
        Play a
      </Link>
      <button onClick={() => step("b")}>Next</button>
      <button onClick={close}>Close</button>
    </>
  );
};

const start = (entries: string[]) => {
  const router = createMemoryRouter(
    [
      { path: "/before", element: <p>before</p> },
      { path: "/history", element: <List /> },
      { path: "/quiz/results/:id", element: <p>results page</p> },
    ],
    { initialEntries: entries },
  );
  render(<RouterProvider router={router} />);
  return router;
};

describe("the play review in the URL", () => {
  it("opens over the list, steps in place, and Back closes it", async () => {
    const router = start(["/before", "/history"]);
    fireEvent.click(screen.getByText("Play a"));
    await screen.findByText("open: a");
    fireEvent.click(screen.getByText("Next"));
    await screen.findByText("open: b");

    router.navigate(-1);
    await screen.findByText("open: none");
    expect(router.state.location.pathname).toBe("/history");
  });

  it("closing leaves no extra entry behind, so the next Back leaves the page", async () => {
    const router = start(["/before", "/history"]);
    fireEvent.click(screen.getByText("Play a"));
    await screen.findByText("open: a");
    fireEvent.click(screen.getByText("Close"));
    await screen.findByText("open: none");

    router.navigate(-1);
    await screen.findByText("before");
  });

  it("closing a play opened by its address stays on the list", async () => {
    const router = start(["/before", "/history?play=a"]);
    await screen.findByText("open: a");
    fireEvent.click(screen.getByText("Close"));
    await screen.findByText("open: none");
    expect(router.state.location.pathname).toBe("/history");
  });

  it("leaves Ctrl-click to the link", () => {
    const router = start(["/history"]);
    fireEvent.click(screen.getByText("Play a"), { ctrlKey: true });
    expect(router.state.location.search).toBe("");
  });
});
