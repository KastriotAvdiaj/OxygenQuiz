import "@testing-library/jest-dom";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { CutScrubber } from "../components/cut-scrubber";
import { precheckVideo, validateCut, type CutTimes } from "../cut-rules";

const Harness = ({ onChange }: { onChange?: (c: CutTimes) => void }) => {
  const [cut, setCut] = useState<CutTimes>({ startMs: 0, stopMs: 8_000, endMs: 12_000 });
  return <CutScrubber durationMs={30_000} value={cut} onChange={(c) => { setCut(c); onChange?.(c); }} />;
};

/** The editor's three handles, driven the way a keyboard user would. */
describe("cut scrubber", () => {
  it("names each handle and says where it is", () => {
    render(<Harness />);
    expect(screen.getByRole("slider", { name: "Stop point" })).toHaveAttribute("aria-valuetext", "0:08.0");
    expect(screen.getByRole("slider", { name: "Reveal end" })).toHaveAttribute("aria-valuenow", "12000");
  });

  it("arrows move a handle by a tenth of a second, Shift by a second", () => {
    render(<Harness />);
    const stop = screen.getByRole("slider", { name: "Stop point" });
    fireEvent.keyDown(stop, { key: "ArrowRight" });
    expect(stop).toHaveAttribute("aria-valuenow", "8100");
    fireEvent.keyDown(stop, { key: "ArrowLeft", shiftKey: true });
    expect(stop).toHaveAttribute("aria-valuenow", "7100");
  });

  it("can't push the cut past 25 seconds: the start follows the reveal end", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("slider", { name: "Reveal end" }), { key: "End" });

    const last = onChange.mock.calls.at(-1)![0] as CutTimes;
    expect(last.endMs).toBe(30_000);
    expect(last.startMs).toBe(5_000);
    expect(validateCut(last, 30_000)).toBeNull();
  });
});

describe("choosing a video", () => {
  it("refuses what isn't a video, and anything over 200 MB, before it is sent", () => {
    expect(precheckVideo(new File(["x"], "notes.pdf", { type: "application/pdf" }))).toContain("Choose a video");
    const big = new File(["x"], "long.mp4", { type: "video/mp4" });
    Object.defineProperty(big, "size", { value: 200 * 1024 * 1024 + 1 });
    expect(precheckVideo(big)).toContain("200 MB");
    expect(precheckVideo(new File(["x"], "clip.mov", { type: "video/quicktime" }))).toBeNull();
  });
});

describe("moving around the video", () => {
  const Seekable = ({ onSeek }: { onSeek: (ms: number) => void }) => (
    <CutScrubber
      durationMs={30_000}
      value={{ startMs: 0, stopMs: 8_000, endMs: 12_000 }}
      onChange={() => {}}
      playheadMs={3_000}
      onSeek={onSeek}
    />
  );

  it("labels the two parts the handles make", () => {
    render(<Seekable onSeek={() => {}} />);
    expect(screen.getByText("Plays first")).toBeInTheDocument();
    expect(screen.getByText("Reveal")).toBeInTheDocument();
  });

  it("the playhead moves by keyboard, and moving it never touches the cut", () => {
    const onSeek = vi.fn();
    render(<Seekable onSeek={onSeek} />);
    const playhead = screen.getByRole("slider", { name: "Playhead" });
    expect(playhead).toHaveAttribute("aria-valuetext", "0:03.0");
    fireEvent.keyDown(playhead, { key: "ArrowRight", shiftKey: true });
    expect(onSeek).toHaveBeenLastCalledWith(4_000);
    expect(screen.getByRole("slider", { name: "Start" })).toHaveAttribute("aria-valuenow", "0");
  });

  it("dragging a handle doesn't also move the playhead", () => {
    const onSeek = vi.fn();
    render(<Seekable onSeek={onSeek} />);
    fireEvent.pointerDown(screen.getByRole("slider", { name: "Stop point" }), { button: 0, clientX: 10 });
    expect(onSeek).not.toHaveBeenCalled();
  });
});
