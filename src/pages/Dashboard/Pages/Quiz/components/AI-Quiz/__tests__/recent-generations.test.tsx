import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AiRecentGeneration } from "../../../api/generate-ai-quiz";
import { RECENT_SHOWN, RecentGenerations } from "../components/recent-generations";

/**
 * The wizard's way back to a generation after its notification is gone or its draft discarded
 * (docs/quiz/ai-quiz-generation-flow.md §3c, "Coming back to one later").
 */
const generation = (n: number, over: Partial<AiRecentGeneration> = {}): AiRecentGeneration => ({
  id: `job-${n}`,
  topic: `Topic ${n}`,
  createdAt: new Date(Date.now() - n * 60 * 60 * 1000).toISOString(),
  opened: true,
  ...over,
});

const rows = () =>
  screen
    .getAllByRole("listitem")
    .map((item) => item.textContent ?? "");

describe("RecentGenerations", () => {
  afterEach(cleanup);

  it("renders nothing when there are none", () => {
    const { container } = render(<RecentGenerations generations={[]} onOpen={() => {}} />);

    expect(container.innerHTML).toBe("");
  });

  it("names each by its topic, or as material, and marks the ones never opened", () => {
    render(
      <RecentGenerations
        generations={[generation(1, { opened: false }), generation(2, { topic: null })]}
        onOpen={() => {}}
      />,
    );

    expect(rows()[0]).toContain("Topic 1");
    expect(rows()[0]).toContain("Not opened yet");
    expect(rows()[1]).toContain("From your material");
    expect(rows()[1]).not.toContain("Not opened yet");
  });

  it("opens the one pressed", () => {
    const onOpen = vi.fn();
    render(<RecentGenerations generations={[generation(1), generation(2)]} onOpen={onOpen} />);

    fireEvent.click(screen.getByRole("button", { name: /Topic 2/ }));

    expect(onOpen).toHaveBeenCalledWith("job-2");
  });

  it("can't open a second while one is opening, or while a generation runs", () => {
    const { rerender } = render(
      <RecentGenerations generations={[generation(1), generation(2)]} onOpen={() => {}} openingId="job-1" />,
    );
    expect(screen.getByRole("button", { name: /Topic 2/ }).hasAttribute("disabled")).toBe(true);

    rerender(<RecentGenerations generations={[generation(1)]} onOpen={() => {}} disabled />);
    expect(screen.getByRole("button", { name: /Topic 1/ }).hasAttribute("disabled")).toBe(true);
  });

  it(`shows the newest ${RECENT_SHOWN}, and the rest on request`, () => {
    const all = Array.from({ length: RECENT_SHOWN + 3 }, (_, i) => generation(i + 1));
    render(<RecentGenerations generations={all} onOpen={() => {}} />);
    expect(rows()).toHaveLength(RECENT_SHOWN);

    fireEvent.click(screen.getByRole("button", { name: `Show all ${all.length}` }));

    expect(rows()).toHaveLength(all.length);
  });

  it("says why one didn't open", () => {
    render(
      <RecentGenerations generations={[generation(1)]} onOpen={() => {}} openError="It may have been removed." />,
    );

    expect(screen.getByRole("alert").textContent).toBe("It may have been removed.");
  });
});
