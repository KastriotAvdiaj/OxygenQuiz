import "@testing-library/jest-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { VideoCutEditor } from "../components/video-cut-editor";
import { requestCut, uploadSourceVideo, type VideoCut } from "../api/video-cuts";
import { AUTO_CUT_DELAY_MS, clearVideoCutSessions } from "../video-cut-sessions";
import { resetClipVolumeForTests } from "../clip-volume";

vi.mock("../api/video-cuts", async (original) => ({
  ...(await original<typeof import("../api/video-cuts")>()),
  uploadSourceVideo: vi.fn(),
  requestCut: vi.fn(),
  // The cut's status as the server reports it: not asked here — a cut the editor has is Processing.
  useVideoCut: () => ({ data: undefined }),
}));

const GUIDE_SEEN = "oxygenquiz:what-happens-next:cut-guide-seen";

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

/** Chooses a file the way an author does: the rights box first (ADR 0053), then the file. */
const uploadVideo = async (file: File) => {
  const box = screen.queryByRole("checkbox", { name: /right to use it/ });
  if (box && box.getAttribute("aria-checked") !== "true") await userEvent.click(box);
  await userEvent.upload(screen.getByLabelText("Upload a video"), file);
};

/** The builder's card, as far as the editor is concerned: one question, its video, its key. */
/** Uploads finish at once from here on. */
const uploaded = () => vi.mocked(uploadSourceVideo).mockResolvedValue(SOURCE);

const editorFor = (onChange = vi.fn()) => (
  <MemoryRouter>
    <QueryClientProvider client={new QueryClient()}>
      <VideoCutEditor sessionKey={7} value={null} onChange={onChange} />
    </QueryClientProvider>
  </MemoryRouter>
);

describe("video cut editor", () => {
  let urls = 0;
  const revoke = vi.fn();

  beforeEach(() => {
    urls = 0;
    revoke.mockClear();
    URL.createObjectURL = vi.fn(() => `blob:clip-${++urls}`);
    URL.revokeObjectURL = revoke;
    // Layout APIs jsdom doesn't have; the walkthrough measures and scrolls to the scrubber.
    Element.prototype.scrollIntoView = vi.fn();
    // jsdom can't play media; the editor only needs pause/play to be callable.
    HTMLMediaElement.prototype.pause = vi.fn();
    HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    // As in production, where the walkthrough shows once per browser; this one has seen it.
    vi.stubEnv("DEV", false);
    localStorage.setItem(GUIDE_SEEN, "1");
    // Uploads hang unless a test finishes them (`uploaded()`), so nothing lands after a test ends.
    vi.mocked(uploadSourceVideo).mockReset().mockReturnValue(new Promise(() => {}));
    vi.mocked(requestCut).mockReset().mockImplementation(async (body) => cutOf(body));
  });
  afterEach(() => {
    cleanup(); // unmount first: clearing the store re-renders whatever still shows it
    clearVideoCutSessions();
    localStorage.clear();
    resetClipVolumeForTests();
    vi.unstubAllEnvs();
  });

  it("asks the author to confirm their rights to the video before a file can be chosen", async () => {
    render(editorFor());
    const input = screen.getByLabelText("Upload a video");
    expect(input).toBeDisabled();

    // userEvent honours a disabled input: nothing is chosen, nothing uploads (ADR 0053).
    await userEvent.upload(input, clip("film-clip.mp4"));
    expect(screen.queryByText("film-clip.mp4")).not.toBeInTheDocument();
    expect(uploadSourceVideo).not.toHaveBeenCalled();

    expect(screen.getByRole("link", { name: "What can I upload?" })).toHaveAttribute("href", "/copyright");
    await userEvent.click(screen.getByRole("checkbox", { name: /I filmed this video, or I have the right to use it/ }));
    expect(input).toBeEnabled();
    await userEvent.upload(input, clip("my-own.mp4"));
    expect(screen.getByText("my-own.mp4")).toBeInTheDocument();
  });

  it("keeps playing from the file after learning its length", async () => {
    render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(21.4);

    expect(screen.getByRole("slider", { name: "Reveal end" })).toHaveAttribute("aria-valuetext", "0:21.4");
    // Revoking the URL here was the bug: the preview stopped after what it had buffered.
    expect(revoke).not.toHaveBeenCalled();
    expect(document.querySelector("video")).toHaveAttribute("src", "blob:clip-1");
  });

  it("can change the video for another, or remove it", async () => {
    render(editorFor());
    await uploadVideo(clip("wrong.mp4"));
    loadMetadata(30);
    expect(screen.getByText("wrong.mp4")).toBeInTheDocument();

    await userEvent.upload(screen.getByLabelText("Change video"), clip("right.mp4"));
    expect(screen.getByText("right.mp4")).toBeInTheDocument();
    expect(revoke).toHaveBeenCalledWith("blob:clip-1");

    await userEvent.click(screen.getByRole("button", { name: "Remove video" }));
    expect(screen.getByLabelText("Upload a video")).toBeInTheDocument();
    expect(revoke).toHaveBeenCalledWith("blob:clip-2");
  });

  it("walks a first-time author through the handles in two steps, the rest of the page out of reach", async () => {
    localStorage.clear();
    const { container } = render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);

    const guide = await screen.findByRole("dialog", { name: "The first and last handle: the whole clip" });
    expect(container.contains(guide)).toBe(false); // over the page, not inside the card
    expect(screen.getByText("The whole clip")).toBeInTheDocument(); // bracketed on the track
    expect(screen.getByRole("button", { name: "Next" })).toHaveFocus();

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("dialog", { name: "The middle handle splits it in two" })).toBeInTheDocument();
    expect(screen.getByText("Plays to the player")).toBeInTheDocument();
    expect(screen.getByText("The reveal")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(localStorage.getItem(GUIDE_SEEN)).toBe("1");

    // Back whenever it's wanted; Escape leaves it.
    await userEvent.click(screen.getByRole("button", { name: "How the handles work" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("doesn't walk a browser through it twice — except in development, every time", async () => {
    const first = render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); // seen (beforeEach)
    first.unmount();
    clearVideoCutSessions();

    vi.stubEnv("DEV", true);
    render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("keeps the video when the author opens another question and comes back", async () => {
    const first = render(editorFor());
    await uploadVideo(clip("office.mp4"));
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

  it("saves the cut by itself — once uploaded, and again when the handles rest", async () => {
    uploaded();
    const onChange = vi.fn();
    render(editorFor(onChange));
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);
    expect(screen.queryByRole("button", { name: /Use this cut/ })).not.toBeInTheDocument();

    // Uploaded: the handles as they are become the question's cut.
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ cutId: "cut-1" })));
    expect(requestCut).toHaveBeenLastCalledWith({ sourceAssetId: "source-1", startMs: 0, stopMs: 18_750, endMs: 25_000 });

    // Moved: saved again once they have rested, not on every step.
    const stop = screen.getByRole("slider", { name: "Stop point" });
    fireEvent.keyDown(stop, { key: "ArrowLeft", shiftKey: true });
    fireEvent.keyDown(stop, { key: "ArrowLeft", shiftKey: true });
    expect(screen.getByRole("status")).toHaveTextContent("Saving the cut…");
    expect(requestCut).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(requestCut).toHaveBeenCalledTimes(2), { timeout: AUTO_CUT_DELAY_MS + 1000 });
    expect(requestCut).toHaveBeenLastCalledWith({ sourceAssetId: "source-1", startMs: 0, stopMs: 16_750, endMs: 25_000 });
  });

  it("leaving the question saves a cut that was still waiting for the handles to rest", async () => {
    uploaded();
    const onChange = vi.fn();
    const editor = render(editorFor(onChange));
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);
    await waitFor(() => expect(requestCut).toHaveBeenCalledTimes(1));
    fireEvent.keyDown(screen.getByRole("slider", { name: "Stop point" }), { key: "Home" });

    editor.unmount(); // straight to another question

    await waitFor(() => expect(requestCut).toHaveBeenCalledTimes(2), { timeout: AUTO_CUT_DELAY_MS / 2 });
    expect(requestCut).toHaveBeenLastCalledWith(expect.objectContaining({ stopMs: 1_000 }));
  });

  it("moving the stop point shows its frame — a frame at a time if needed", async () => {
    uploaded();
    render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);
    await waitFor(() => expect(requestCut).toHaveBeenCalled()); // its first save, out of the way
    const video = document.querySelector("video")!;

    await userEvent.click(screen.getByRole("button", { name: "Stop point: one frame on" }));
    expect(screen.getByRole("slider", { name: "Stop point" })).toHaveAttribute("aria-valuenow", String(18_750 + 33));
    expect(video.currentTime).toBeCloseTo((18_750 + 33 - 1) / 1000); // the lead-up's last frame
    expect(video.pause).toHaveBeenCalled();
  });

  it("has its controls inside the video: play and pause, 1×, 2× or 4×", async () => {
    render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);
    const video = document.querySelector("video")!;
    const controls = within(screen.getByRole("group", { name: "Preview controls" }));

    await userEvent.click(controls.getByRole("button", { name: "4× speed" }));
    expect(controls.getByRole("button", { name: "4× speed" })).toHaveAttribute("aria-pressed", "true");
    expect(video.playbackRate).toBe(4);

    await userEvent.click(controls.getByRole("button", { name: "Play" }));
    expect(video.play).toHaveBeenCalled();
    fireEvent.play(video);
    expect(controls.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("has the sound in the bar too: mute, a volume, kept for the next video", async () => {
    render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);
    const video = document.querySelector("video")!;
    const controls = within(screen.getByRole("group", { name: "Preview controls" }));
    expect(video.muted).toBe(false);

    await userEvent.click(controls.getByRole("button", { name: "Mute" }));
    expect(video.muted).toBe(true);
    await userEvent.click(controls.getByRole("button", { name: "Unmute" }));
    expect(video.muted).toBe(false);

    fireEvent.change(controls.getByRole("slider", { name: "Volume" }), { target: { value: "0.4" } });
    expect(video.volume).toBeCloseTo(0.4);

    // Another video in its place keeps the author's volume.
    await userEvent.upload(screen.getByLabelText("Change video"), clip("street.mp4"));
    expect(document.querySelector("video")!.volume).toBeCloseTo(0.4);
  });

  it("⏭ lands on the stop point's frame, then the reveal end; ⏮ back; ±5 seconds", async () => {
    render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30); // the cut: 0 → 18.75 s → 25 s
    const video = document.querySelector("video")!;
    const controls = within(screen.getByRole("group", { name: "Preview controls" }));

    await userEvent.click(controls.getByRole("button", { name: "On to the stop point" }));
    expect(video.currentTime).toBeCloseTo(18.749); // the frame the player freezes on
    await userEvent.click(controls.getByRole("button", { name: "On to the reveal end" }));
    expect(video.currentTime).toBeCloseTo(24.999);

    await userEvent.click(controls.getByRole("button", { name: "Back to the stop point" }));
    expect(video.currentTime).toBeCloseTo(18.749);
    await userEvent.click(controls.getByRole("button", { name: "Back 5 seconds" }));
    expect(video.currentTime).toBeCloseTo(13.749);
    await userEvent.click(controls.getByRole("button", { name: "Back to the start" }));
    expect(video.currentTime).toBe(0);
    await userEvent.click(controls.getByRole("button", { name: "On 5 seconds" }));
    expect(video.currentTime).toBe(5);
  });

  it("±5 stops on the stop point rather than jumping over it, then goes on", async () => {
    render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30); // the cut: 0 → 18.75 s → 25 s
    const video = document.querySelector("video")!;
    const controls = within(screen.getByRole("group", { name: "Preview controls" }));
    const on = () => userEvent.click(controls.getByRole("button", { name: "On 5 seconds" }));
    const back = () => userEvent.click(controls.getByRole("button", { name: "Back 5 seconds" }));

    await on();
    await on();
    await on();
    expect(video.currentTime).toBe(15);
    await on(); // 20 s would be past the stop point: lands on it
    expect(video.currentTime).toBeCloseTo(18.749);
    await on(); // from the stop point: on into the reveal
    expect(video.currentTime).toBeCloseTo(23.749);
    await back(); // 18.7 s would be before it: lands on it
    expect(video.currentTime).toBeCloseTo(18.749);
    await back();
    expect(video.currentTime).toBeCloseTo(13.749);
  });

  it("a playing preview that ±5 brings to the stop point pauses there; short of it, it plays on", async () => {
    render(editorFor());
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30); // the cut: 0 → 18.75 s → 25 s
    const video = document.querySelector("video")!;
    const controls = within(screen.getByRole("group", { name: "Preview controls" }));
    const on = () => userEvent.click(controls.getByRole("button", { name: "On 5 seconds" }));

    await userEvent.click(controls.getByRole("button", { name: "Play" }));
    fireEvent.play(video);
    vi.mocked(video.pause).mockClear();
    await on(); // 5 s: short of the stop point
    await on(); // 10 s
    await on(); // 15 s
    expect(video.pause).not.toHaveBeenCalled();
    await on(); // would be 20 s: lands on the stop point, and stops
    expect(video.pause).toHaveBeenCalled();
    expect(video.currentTime).toBeCloseTo(18.749);
  });

  it("says where the cut is in one line while the preview shows; the card is for when it can't", async () => {
    const cut = { cutId: "cut-1", startMs: 0, stopMs: 7_400, endMs: 11_000, stopFrameUrl: "https://media.test/f.webp" };
    const withValue = (value: typeof cut | null) => (
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <VideoCutEditor sessionKey={8} value={value} onChange={vi.fn()} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    // A saved question opened again: no file to play, so the card — its picture and Replace video.
    const saved = render(withValue(cut));
    expect(screen.getByRole("img", { name: "Where the video stops" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace video" })).toBeInTheDocument();
    saved.unmount();

    // Being edited, the preview above: no second picture, no second Replace (Change video is there).
    const editing = render(withValue(null));
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);
    editing.rerender(withValue(cut));
    expect(screen.queryByRole("img", { name: "Where the video stops" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Replace video" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("plays 0:07.4, then stops · reveal 0:03.6");
  });

  it("leaving while it still uploads cuts it once the upload is done", async () => {
    let finishUpload!: (s: typeof SOURCE) => void;
    vi.mocked(uploadSourceVideo).mockImplementation(() => new Promise((resolve) => (finishUpload = resolve)));
    const onChange = vi.fn();
    const editor = render(editorFor(onChange));
    await uploadVideo(clip("office.mp4"));
    loadMetadata(30);

    editor.unmount();
    await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(requestCut).not.toHaveBeenCalled();

    finishUpload(SOURCE);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ cutId: "cut-1" })));
  });
});
