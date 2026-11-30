import "@testing-library/jest-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { VideoCutEditor } from "../components/video-cut-editor";

// Uploading needs the API; here it never finishes, which is all the editor's own behaviour needs.
vi.mock("../api/video-cuts", async (original) => ({
  ...(await original<typeof import("../api/video-cuts")>()),
  useUploadSourceVideo: () => ({ mutate: vi.fn(), isPending: false }),
}));

const clip = (name: string) => new File(["x"], name, { type: "video/mp4" });

/** What the browser does once it has read a file's header: says how long it is. */
const loadMetadata = (seconds: number) => {
  const video = document.querySelector("video")!;
  Object.defineProperty(video, "duration", { value: seconds, configurable: true });
  fireEvent.loadedMetadata(video);
};

const renderEditor = (onChange = vi.fn()) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoCutEditor value={null} onChange={onChange} />
    </QueryClientProvider>,
  );

describe("video cut editor", () => {
  let urls = 0;
  const revoke = vi.fn();

  beforeEach(() => {
    urls = 0;
    revoke.mockClear();
    URL.createObjectURL = vi.fn(() => `blob:clip-${++urls}`);
    URL.revokeObjectURL = revoke;
  });
  afterEach(() => vi.restoreAllMocks());

  it("keeps playing from the file after learning its length", async () => {
    renderEditor();
    await userEvent.upload(screen.getByLabelText("Upload a video"), clip("office.mp4"));
    loadMetadata(21.4);

    expect(screen.getByRole("slider", { name: "Reveal end" })).toHaveAttribute("aria-valuetext", "0:21.4");
    // Revoking the URL here was the bug: the preview stopped after what it had buffered.
    expect(revoke).not.toHaveBeenCalled();
    expect(document.querySelector("video")).toHaveAttribute("src", "blob:clip-1");
  });

  it("can change the video for another, or remove it", async () => {
    renderEditor();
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

  it("explains which handles make which part", async () => {
    renderEditor();
    await userEvent.upload(screen.getByLabelText("Upload a video"), clip("office.mp4"));
    loadMetadata(30);
    expect(screen.getByText("Start → Stop point")).toBeInTheDocument();
    expect(screen.getByText("Stop point → Reveal end")).toBeInTheDocument();
  });
});
