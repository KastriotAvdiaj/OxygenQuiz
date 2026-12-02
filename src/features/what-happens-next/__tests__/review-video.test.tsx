import "@testing-library/jest-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ReviewVideo } from "../components/review-video";

const LEAD_UP = "https://media.test/videos/lead-up.mp4";
const REVEAL = "https://media.test/videos/reveal.mp4";

const play = vi.fn().mockResolvedValue(undefined);
beforeEach(() => {
  play.mockClear();
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: play });
  Object.defineProperty(HTMLMediaElement.prototype, "pause", { configurable: true, value: vi.fn() });
});

/** Each part says how long it is, as the browser does once it has read it. */
const loaded = (label: string | RegExp, seconds: number) => {
  const el = screen.getByLabelText(label) as HTMLVideoElement;
  Object.defineProperty(el, "duration", { value: seconds, configurable: true });
  fireEvent.loadedMetadata(el);
  return el;
};

/** The results review's clip: the lead-up and the reveal as one, the stop point marked between. */
describe("the review clip", () => {
  it("is one clip on one timeline — 16 s up to the stop point, then the 5 s reveal", () => {
    render(<ReviewVideo leadUpUrl={LEAD_UP} revealUrl={REVEAL} stopFrameUrl="https://media.test/f.webp" />);
    loaded("The clip, up to where it stopped", 16);
    loaded("What really happened", 5);
    fireEvent.click(screen.getByRole("button", { name: "Watch the whole clip" }));

    const seek = screen.getByRole("slider", { name: "Seek" });
    expect(seek).toHaveAttribute("aria-valuemax", "21000");
    expect(screen.getByText("0:00 / 0:21")).toBeInTheDocument();
  });

  it("goes anywhere — into the reveal, and back before the stop point", () => {
    render(<ReviewVideo leadUpUrl={LEAD_UP} revealUrl={REVEAL} />);
    const lead = loaded("The clip, up to where it stopped", 16);
    const reveal = loaded("What really happened", 5);
    fireEvent.click(screen.getByRole("button", { name: "Watch the whole clip" }));
    const seek = screen.getByRole("slider", { name: "Seek" });

    fireEvent.keyDown(seek, { key: "End" });
    fireEvent.keyDown(seek, { key: "ArrowLeft", shiftKey: true }); // 21 s − 5 s = 16 s: the stop point
    fireEvent.keyDown(seek, { key: "ArrowRight" }); // 17 s: a second into the reveal
    expect(reveal.currentTime).toBe(1);
    expect(seek).toHaveAttribute("aria-valuetext", "0:17, in the reveal");

    fireEvent.keyDown(seek, { key: "ArrowLeft", shiftKey: true }); // 12 s: back before it
    expect(lead.currentTime).toBe(12);
    expect(seek).toHaveAttribute("aria-valuetext", "0:12, before the stop point");
  });

  it("the lead-up's end hands straight over to the reveal", () => {
    render(<ReviewVideo leadUpUrl={LEAD_UP} revealUrl={REVEAL} />);
    const lead = loaded("The clip, up to where it stopped", 16);
    const reveal = loaded("What really happened", 5);
    fireEvent.click(screen.getByRole("button", { name: "Watch the whole clip" }));
    play.mockClear();

    fireEvent.ended(lead);
    expect(play.mock.contexts.at(-1)).toBe(reveal);
  });

  it("before the answers are revealed it is the lead-up alone", () => {
    render(<ReviewVideo leadUpUrl={LEAD_UP} revealUrl={null} />);
    loaded("The clip, up to where it stopped", 16);
    expect(screen.queryByLabelText("What really happened")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Watch the clip" }));
    expect(screen.getByRole("slider", { name: "Seek" })).toHaveAttribute("aria-valuemax", "16000");
  });
});
