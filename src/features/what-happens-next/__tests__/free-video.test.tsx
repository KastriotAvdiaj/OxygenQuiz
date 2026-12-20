import "@testing-library/jest-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { VideoCutEditor } from "../components/video-cut-editor";
import { requestCut, uploadSourceVideo, type VideoCut } from "../api/video-cuts";
import { importFreeVideo, useFreeVideoSearch, type FreeVideo } from "../api/free-videos";
import { SUGGESTED_TOPICS } from "../free-video-topics";
import { clearVideoCutSessions } from "../video-cut-sessions";
import { resetClipVolumeForTests } from "../clip-volume";

vi.mock("../api/video-cuts", async (original) => ({
  ...(await original<typeof import("../api/video-cuts")>()),
  uploadSourceVideo: vi.fn(),
  requestCut: vi.fn(),
  useVideoCut: () => ({ data: undefined }),
}));

const WAVES: FreeVideo = {
  provider: "pexels",
  id: "857195",
  thumbUrl: "https://images.pexels.com/videos/857195/w.jpg",
  durationMs: 40_000,
  width: 1920,
  height: 1080,
  title: "Waves on a beach",
  author: "Jane Doe",
  license: "Pexels License",
};

vi.mock("../api/free-videos", async (original) => ({
  ...(await original<typeof import("../api/free-videos")>()),
  useFreeVideoProviders: () => ({
    data: [
      { id: "pexels", name: "Pexels", enabled: true },
      { id: "pixabay", name: "Pixabay", enabled: false },
      { id: "nasa", name: "NASA", enabled: true },
      { id: "wikimedia", name: "Wikimedia Commons", enabled: true },
    ],
  }),
  useFreeVideoSearch: vi.fn(),
  importFreeVideo: vi.fn(),
}));

const cutOf = (body: { startMs: number; stopMs: number; endMs: number }): VideoCut => ({ id: "cut-1", status: "Processing", ...body });

const editor = (onChange = vi.fn()) => (
  <MemoryRouter>
    <QueryClientProvider client={new QueryClient()}>
      <VideoCutEditor sessionKey={9} value={null} onChange={onChange} />
    </QueryClientProvider>
  </MemoryRouter>
);

describe("a free video for a Video question", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    HTMLMediaElement.prototype.pause = vi.fn();
    HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    vi.stubEnv("DEV", false);
    localStorage.setItem("oxygenquiz:what-happens-next:cut-guide-seen", "1");
    vi.mocked(useFreeVideoSearch).mockImplementation(
      (_provider, q) =>
        ({
          data: q ? { pages: [{ items: [WAVES], page: 1, hasMore: false }] } : undefined,
          isLoading: false,
          isError: false,
          hasNextPage: false,
        }) as unknown as ReturnType<typeof useFreeVideoSearch>,
    );
    vi.mocked(importFreeVideo).mockReset().mockResolvedValue({
      source: { assetId: "lib-1", durationMs: 40_000, width: 1280, height: 720 },
      previewUrl: "https://videos.pexels.com/video-files/857195/sd.mp4",
      title: "Waves on a beach",
      credit: {
        provider: "Pexels",
        line: "Video: Jane Doe / Pexels",
        sourceUrl: "https://www.pexels.com/video/857195/",
      },
    });
    vi.mocked(requestCut).mockReset().mockImplementation(async (body) => cutOf(body));
    vi.mocked(uploadSourceVideo).mockReset();
  });
  afterEach(() => {
    cleanup();
    clearVideoCutSessions();
    localStorage.clear();
    resetClipVolumeForTests();
    vi.unstubAllEnvs();
  });

  it("is found and imported without the rights box, credited, and cut like an upload", async () => {
    const onChange = vi.fn();
    render(editor(onChange));
    // The rights box guards uploads only (ADR 0053): a library video's licence is on record.
    expect(screen.getByRole("checkbox", { name: /right to use it/ })).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Find a free video" }));

    const dialog = await screen.findByRole("dialog");
    // Only the libraries the site has switched on; each by name, as their terms ask.
    expect(within(dialog).getByRole("radio", { name: "Pexels" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("radio", { name: "Pixabay" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Videos from Pexels/ })).toHaveAttribute("href", "https://www.pexels.com");

    await userEvent.type(within(dialog).getByRole("searchbox", { name: "Search free videos" }), "waves{Enter}");
    await userEvent.click(within(dialog).getByRole("button", { name: /Waves on a beach/ }));

    // The editor imports it by provider and id — never a URL the browser chose.
    expect(importFreeVideo).toHaveBeenCalledWith(expect.objectContaining({ provider: "pexels", id: "857195" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByRole("link", { name: "Video: Jane Doe / Pexels" })).toHaveAttribute(
      "href",
      "https://www.pexels.com/video/857195/",
    );
    expect(screen.getByText("Waves on a beach")).toBeInTheDocument();
    expect(document.querySelector("video")).toHaveAttribute("src", "https://videos.pexels.com/video-files/857195/sd.mp4");

    // From here it is any source: the default cut is saved by itself.
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ cutId: "cut-1" })));
    expect(requestCut).toHaveBeenLastCalledWith(expect.objectContaining({ sourceAssetId: "lib-1" }));
    expect(uploadSourceVideo).not.toHaveBeenCalled();
  });

  it("says where the video is coming from while it imports, and why when it can't", async () => {
    let fail!: (e: unknown) => void;
    vi.mocked(importFreeVideo).mockReturnValue(new Promise((_, reject) => (fail = reject)));
    render(editor());
    await userEvent.click(screen.getByRole("button", { name: "Find a free video" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByRole("searchbox", { name: "Search free videos" }), "waves{Enter}");
    await userEvent.click(within(dialog).getByRole("button", { name: /Waves on a beach/ }));

    expect(await screen.findByText("Getting the video from Pexels…")).toBeInTheDocument();
    fail(Object.assign(new Error("x"), { response: { status: 503, data: { message: "Pexels isn't answering right now." } } }));
    expect(await screen.findByText(/isn't answering right now|couldn't|could not/i)).toBeInTheDocument();
  });

  it("shows suggestions before anything is searched, and an empty Search says what to do", async () => {
    render(editor());
    await userEvent.click(screen.getByRole("button", { name: "Find a free video" }));
    const dialog = await screen.findByRole("dialog");

    // A topic drawn from the library's list, searched at once: there is something to pick.
    const asked = vi.mocked(useFreeVideoSearch).mock.calls.filter(([p, q]) => p === "pexels" && q).map(([, q]) => q);
    expect(asked.length).toBeGreaterThan(0);
    const topic = asked.at(-1)!;
    expect(SUGGESTED_TOPICS.pexels).toContain(topic);
    const suggestions = () => within(dialog).getByText((_, el) => el?.tagName === "P" && /^Suggestions:/.test(el.textContent ?? ""));
    expect(suggestions()).toHaveTextContent(`Suggestions: ${topic}`);
    expect(within(dialog).getByRole("button", { name: /Waves on a beach/ })).toBeInTheDocument();

    // Search is never dead: pressed empty, it says what to do beside the suggestions.
    const search = within(dialog).getByRole("button", { name: "Search" });
    expect(search).toBeEnabled();
    await userEvent.click(search);
    expect(within(dialog).getByText((_, el) => el?.tagName === "P" && /^Type what you're looking for/.test(el.textContent ?? ""))).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Something else" }));
    expect(suggestions().textContent).not.toBe(`Suggestions: ${topic}`);
  });

  it("says a library is unavailable, with Try again and the other libraries, in the results' place", async () => {
    const refetch = vi.fn();
    vi.mocked(useFreeVideoSearch).mockImplementation(
      (provider) =>
        ({
          data: undefined,
          isLoading: false,
          isError: provider === "pexels",
          error: { response: { status: 503, data: { detail: "Pexels couldn't be reached. Try again in a moment.", isCustomMessage: true } } },
          isFetching: false,
          refetch,
          hasNextPage: false,
        }) as unknown as ReturnType<typeof useFreeVideoSearch>,
    );
    render(editor());
    await userEvent.click(screen.getByRole("button", { name: "Find a free video" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText("Pexels isn't available right now")).toBeInTheDocument();
    expect(within(dialog).getByText(/couldn't be reached/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Search NASA instead" }));
    expect(within(dialog).getByRole("radio", { name: "NASA" })).toBeChecked();
    expect(within(dialog).queryByText("Pexels isn't available right now")).not.toBeInTheDocument();
  });
});
