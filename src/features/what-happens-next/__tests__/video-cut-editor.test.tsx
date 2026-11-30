import "@testing-library/jest-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { VideoCutEditor } from "../components/video-cut-editor";
import { requestCut, uploadSourceVideo, type VideoCut } from "../api/video-cuts";
import { clearVideoCutSessions } from "../video-cut-sessions";

vi.mock("../api/video-cuts", async (original) => ({
  ...(await original<typeof import("../api/video-cuts")>()),
  uploadSourceVideo: vi.fn(),
  requestCut: vi.fn(),
}));

const clip = (name: string) => new File(["x"], name, { type: "video/mp4" });

/** What the browser does once it has read a file's header: says how long it is. */
const loadMetadata = (seconds: number) => {
  const video = document.querySelector("video")!;
  Object.defineProperty(video, "duration", { value: seconds, configurable: true });
  fireEvent.loadedMetadata(video);
};

const SOURCE = { assetId: "source-1", durationMs: 30_000, width: 1280, height: 720 };
const cutOf = (body: { startMs: number; stopMs: number; endMs: number }): VideoCut => ({
  id: "cut-1",
  status: "Processing",
  ...body,
});

/** The builder's card, as far as the editor is concerned: one question, its video, its key. */
const editorFor = (onChange = vi.fn()) => (
  <QueryClientProvider client={new QueryClient()}>
    <VideoCutEditor sessionKey={7} value={null} onChange={onChange} />
  </QueryClientProvider>
);

describe("video cut editor", () => {
  let urls = 0;
  const revoke = vi.fn();

  beforeEach(() => {
    urls = 0;
    revoke.mockClear();
    URL.createObjectURL = vi.fn(() => `blob:clip-${++urls}`);
    URL.revokeObjectURL = revoke;
    localStorage.setItem("oxygenquiz.what-happens-next.cut-guide-seen", "1");
    vi.mocked(uploadSourceVideo).mockReset().mockResolvedValue(SOURCE);
    vi.mocked(requestCut).mockReset().mockImplementation(async (body) => cutOf(body));
  });
  afterEach(() => {
    clearVideoCutSessions();
    localStorage.clear();
  });

  it("keeps playing from the file after learning its length", async () => {
    render(editorFor());
    await userEvent.upload(screen.getByLabelText("Upload a video"), clip("office.mp4"));
    loadMetadata(21.4);

    expect(screen.getByRole("slider", { name: "Reveal end" })).toHaveAttribute("aria-valuetext", "0:21.4");
    // Revoking the URL here was the bug: the preview stopped after what it had buffered.
    expect(revoke).not.toHaveBeenCalled();
    expect(document.querySelector("video")).toHaveAttribute("src", "blob:clip-1");
  });

  it("can change the video for another, or remove it", async () => {
    render(editorFor());
    await userEvent.upload(screen.getByLabelText("Upload a video"), clip("wrong.mp4"));
    loadMetadata(30);
    expect(screen.getByText("wrong.mp4")).toBeInTheDocument();

    await userEvent.upload(screen.getByLabelText("Change video"), clip("right.mp4"));
    expect(screen.getByText("right.mp4")).toBeInTheDocument();
    expect(revoke).toHaveBeenCalledWith("blob:clip-1");

    await userEvent.click(screen.getByRole("button", { name: "Remove video" }));
    expect(screen.getByLabelText("Upload a video")).toBeInTheDocument();
    expect(revoke).toHaveBeenCalledWith("blob:clip-2");
  });

  it("walks a first-time author through the handles in two steps", async () => {
    localStorage.clear();
    render(editorFor());
    await userEvent.upload(screen.getByLabelText("Upload a video"), clip("office.mp4"));
    loadMetadata(30);

    expect(screen.getByRole("heading", { name: "The first and last handle: the whole clip" })).toBeInTheDocument();
    expect(screen.getByText("The whole clip")).toBeInTheDocument(); // bracketed on the track

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: "The middle handle splits it in two" })).toBeInTheDocument();
    expect(screen.getByText("Plays to the player")).toBeInTheDocument();
    expect(screen.getByText("The reveal")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "How the handles work" })).not.toBeInTheDocument());
    expect(localStorage.getItem("oxygenquiz.what-happens-next.cut-guide-seen")).toBe("1");

    // Back whenever it's wanted.
    await userEvent.click(screen.getByRole("button", { name: "How the handles work" }));
    expect(screen.getByRole("region", { name: "How the handles work" })).toBeInTheDocument();
  });

  it("keeps the video when the author opens another question and comes back", async () => {
    const first = render(editorFor());
    await userEvent.upload(screen.getByLabelText("Upload a video"), clip("office.mp4"));
    loadMetadata(30);
    const stop = screen.getByRole("slider", { name: "Stop point" });
    fireEvent.keyDown(stop, { key: "ArrowLeft", shiftKey: true });
    const placed = stop.getAttribute("aria-valuenow");

    first.unmount();
    render(editorFor());

    expect(screen.getByText("office.mp4")).toBeInTheDocument();
    expect(document.querySelector("video")).toHaveAttribute("src", "blob:clip-1");
    expect(screen.getByRole("slider", { name: "Stop point" })).toHaveAttribute("aria-valuenow", placed);
    expect(revoke).not.toHaveBeenCalled();
  });

  it("leaving the question uses the cut as it is", async () => {
    const onChange = vi.fn();
    const editor = render(editorFor(onChange));
    await userEvent.upload(screen.getByLabelText("Upload a video"), clip("office.mp4"));
    loadMetadata(30);
    await waitFor(() => expect(screen.getByRole("button", { name: "Use this cut" })).toBeEnabled()); // uploaded

    editor.unmount(); // the author clicked another question without pressing Use this cut

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ cutId: "cut-1" })));
    expect(requestCut).toHaveBeenCalledWith({ sourceAssetId: "source-1", startMs: 0, stopMs: 18_750, endMs: 25_000 });
  });

  it("leaving while it still uploads cuts it once the upload is done", async () => {
    let finishUpload!: (s: typeof SOURCE) => void;
    vi.mocked(uploadSourceVideo).mockImplementation(() => new Promise((resolve) => (finishUpload = resolve)));
    const onChange = vi.fn();
    const editor = render(editorFor(onChange));
    await userEvent.upload(screen.getByLabelText("Upload a video"), clip("office.mp4"));
    loadMetadata(30);

    editor.unmount();
    await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(requestCut).not.toHaveBeenCalled();

    finishUpload(SOURCE);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ cutId: "cut-1" })));
  });
});
