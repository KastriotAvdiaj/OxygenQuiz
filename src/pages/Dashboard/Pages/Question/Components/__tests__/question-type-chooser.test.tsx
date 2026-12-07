import "@testing-library/jest-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MotionGlobalConfig } from "framer-motion";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

import { QuestionTypeChooser } from "../question-type-chooser";
import type { VideoCutSelection } from "@/features/what-happens-next/api/video-cuts";

// The screenshot import's own status call: on, for this staff member.
vi.mock("../Screenshot-Import/screenshot-import-api", () => ({
  useScreenshotImportStatus: () => ({ data: { enabled: true } }),
}));
vi.mock("../../Entities/select-visibility", async (original) => ({
  ...(await original<object>()),
  useCanShareQuestions: () => true,
}));

// The real editor uploads and cuts a video; here a button stands in for "the cut is made".
const CUT: VideoCutSelection = { cutId: "8f8f1c55-0a3e-4b8e-9b0f-3a2c1d4e5f60", startMs: 0, stopMs: 4000, endMs: 9000 };
vi.mock("@/features/what-happens-next/components/video-cut-editor", () => ({
  VideoCutEditor: ({ onChange, error }: { onChange: (v: VideoCutSelection) => void; error?: string }) => (
    <div>
      <button type="button" onClick={() => onChange(CUT)}>Use the test clip</button>
      {error && <p>{error}</p>}
    </div>
  ),
}));

const posted = vi.fn();
vi.mock("@/lib/Api-client", async (original) => ({
  ...(await original<object>()),
  apiService: { post: (url: string, data: unknown) => (posted(url, data), Promise.resolve({ id: 1 })) },
}));

// Staff by default; a test can make the author a plain user.
const roles = { current: ["Admin"] };
vi.mock("@/lib/Auth", () => ({ useUser: () => ({ data: { roles: roles.current } }) }));

MotionGlobalConfig.skipAnimations = true;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const renderChooser = (screenshotImport: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <QuestionTypeChooser
          languages={[{ id: 1, language: "English" }] as never}
          categories={[{ id: 2, type: "Movies" }] as never}
          difficulties={[{ id: 3, level: "Easy" }] as never}
          screenshotImport={screenshotImport}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );

/** A page of the chooser — by its label, since the one out of view is hidden from the role tree. */
const page = (name: string) => document.querySelector<HTMLElement>(`section[aria-label="${name}"]`)!;

describe("choose the type of question", () => {
  it("puts the four types on the first page and From a screenshot on the second", () => {
    renderChooser(true);
    const types = page("Question types");
    for (const name of ["Multiple Choice", "True / False", "Type The Answer", "What Happens Next?"]) {
      expect(within(types).getByRole("button", { name })).toBeInTheDocument();
    }
    // The second page is there but out of reach until it is paged to.
    expect(page("Other ways to add questions")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("button", { name: "From a screenshot" })).toBeNull();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
  });

  it("pages by the arrows, by a dot, and by the arrow keys", () => {
    renderChooser(true);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByRole("button", { name: "From a screenshot" })).toBeInTheDocument();
    expect(page("Question types")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: /Page 2 of 2/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Page 1 of 2/ }));
    expect(screen.getByRole("button", { name: "What Happens Next?" })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("button", { name: /Page 1 of 2/ }), { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: "From a screenshot" })).toBeInTheDocument();
  });

  it("offers What Happens Next? only to the roles that may make one", () => {
    roles.current = ["User"];
    renderChooser(false);
    roles.current = ["Admin"];
    expect(screen.getByRole("button", { name: "Type The Answer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "What Happens Next?" })).toBeNull();
  });

  it("has nothing to page with one page", () => {
    renderChooser(false);
    expect(screen.getByRole("button", { name: "What Happens Next?" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Pages" })).toBeNull();
  });
});

describe("a new What happens next? question", () => {
  const open = async () => {
    renderChooser(false);
    fireEvent.click(screen.getByRole("button", { name: "What Happens Next?" }));
    const drawer = await screen.findByRole("dialog", { name: "Create a What Happens Next? Question" });
    // Opened without a hover first, the form renders a couple of frames after the panel (FormDrawer).
    await screen.findByLabelText("Question");
    return drawer;
  };

  it("opens from the bottom, not the side like the other types", async () => {
    const drawer = await open();
    expect(drawer).toHaveClass("bottom-0", "rounded-t-2xl");
    expect(drawer).not.toHaveClass("right-0");
  });

  it("asks for the video and the one option that happens before it saves", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: "What happens next?" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Upload a video and choose where it stops")).toBeInTheDocument();
    expect(posted).not.toHaveBeenCalled();
  });

  it("marking an option unmarks the others; the cut from the editor fills the video", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Upload a video and choose where it stops")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Use the test clip" }));
    await waitFor(() => expect(screen.queryByText("Upload a video and choose where it stops")).toBeNull());

    fireEvent.click(screen.getByRole("switch", { name: "Option A is what really happens" }));
    fireEvent.click(screen.getByRole("switch", { name: "Option B is what really happens" }));
    expect(screen.getByRole("switch", { name: "Option A is what really happens" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Option B is what really happens" })).toBeChecked();
  });
});
