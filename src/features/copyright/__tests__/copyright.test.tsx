import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
const get = vi.fn();
vi.mock("@/lib/Api-client", () => ({
  api: { post: (...a: unknown[]) => post(...a), get: (...a: unknown[]) => get(...a) },
  apiErrorMessage: (e: { response?: { data?: { message?: string } } }) => e.response?.data?.message ?? "Something went wrong",
}));

const addNotification = vi.fn();
vi.mock("@/common/Notifications", () => ({
  useNotifications: (pick?: (s: { addNotification: typeof addNotification }) => unknown) =>
    pick ? pick({ addNotification }) : { addNotification },
}));

import { CopyrightPage } from "@/pages/Legal/CopyrightPage";
import { CopyrightNotices } from "@/pages/Dashboard/Pages/Reports/CopyrightNotices";
import type { CopyrightNotice } from "../api/copyright";

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  post.mockReset();
  get.mockReset();
  addNotification.mockReset();
});

const fillNotice = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText("Your name"), "Dana Rights");
  await user.type(screen.getByLabelText("Your email"), "dana@studio.example");
  await user.type(screen.getByLabelText(/Your work/), "Our film, Colours (2019)");
  await user.type(screen.getByLabelText(/Link to where it appears/), "https://oxygenquiz.com/q/12/colours");
  await user.click(screen.getByRole("checkbox", { name: /good faith/ }));
  await user.click(screen.getByRole("checkbox", { name: /information in this notice is accurate/ }));
  await user.type(screen.getByLabelText(/Signature/), "Dana Rights");
};

describe("the copyright notice form", () => {
  it("needs both statements before it sends anything", async () => {
    const user = userEvent.setup();
    wrap(<CopyrightPage />);
    await user.type(screen.getByLabelText("Your name"), "Dana Rights");
    await user.click(screen.getByRole("button", { name: "Send notice" }));

    expect(await screen.findAllByText("We need this statement to act on a notice.")).toHaveLength(2);
    expect(screen.getByText("Enter an email address we can reply to.")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("sends the notice without an account and shows the reference instead of the form", async () => {
    post.mockResolvedValue({ data: { reference: "CN-1A2B3C4D" } });
    const user = userEvent.setup();
    wrap(<CopyrightPage />);
    await fillNotice(user);
    await user.click(screen.getByRole("button", { name: "Send notice" }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const [url, body] = post.mock.calls[0];
    expect(url).toBe("/copyright-notices");
    expect(body).toMatchObject({
      claimantName: "Dana Rights",
      claimantEmail: "dana@studio.example",
      contentUrl: "https://oxygenquiz.com/q/12/colours",
      goodFaith: true,
      accurate: true,
      signature: "Dana Rights",
      onBehalfOf: undefined,
    });
    expect(await screen.findByRole("status")).toHaveTextContent("CN-1A2B3C4D");
    expect(screen.queryByRole("button", { name: "Send notice" })).not.toBeInTheDocument();
  });

  it("shows the API's reason when it refuses", async () => {
    post.mockRejectedValue({ response: { data: { message: "Paste the full link to the page, starting with https://." } } });
    const user = userEvent.setup();
    wrap(<CopyrightPage />);
    await fillNotice(user);
    await user.click(screen.getByRole("button", { name: "Send notice" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Paste the full link");
  });
});

const notice: CopyrightNotice = {
  id: "n1",
  reference: "CN-1A2B3C4D",
  receivedAt: "2026-12-12T10:00:00Z",
  claimantName: "Dana Rights",
  claimantEmail: "dana@studio.example",
  onBehalfOf: "Example Studios",
  work: "Our film, Colours (2019)",
  contentUrl: "https://oxygenquiz.com/q/12/colours",
  details: "Question 1",
  signature: "Dana Rights",
  quizId: 12,
  quizTitle: "Colours",
  status: "Open",
  media: [
    { questionId: null, isCover: true, title: "Colours", assetId: "a0", mediaUrl: "https://m.test/c.webp", mediaType: "Image", authorId: "u1", author: "author", authorRemovals: 0 },
    { questionId: 41, isCover: false, title: "What happens next?", assetId: "a1", stopFrameUrl: "https://m.test/f.webp", mediaType: "Video", authorId: "u1", author: "author", authorRemovals: 2 },
  ],
};

describe("the moderators' copyright tab", () => {
  it("removes the chosen media after asking, with the hold and the note", async () => {
    get.mockResolvedValue({ data: [notice] });
    post.mockResolvedValue({ data: null });
    const user = userEvent.setup();
    wrap(<CopyrightNotices />);

    expect(await screen.findByText("Our film, Colours (2019)")).toBeInTheDocument();
    expect(screen.getByText(/2 earlier removals/)).toBeInTheDocument();

    const remove = screen.getByRole("button", { name: /Remove media/ });
    expect(remove).toBeDisabled(); // nothing chosen yet
    await user.click(screen.getByRole("radio", { name: /What happens next\?/ }));
    await user.click(screen.getByRole("checkbox", { name: /Also hold/ }));
    await user.type(screen.getByRole("textbox", { name: /Note/ }), "Still from the film.");
    await user.click(remove);

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/moderation/copyright-notices/n1/resolve", {
        outcome: "Removed",
        questionId: 41,
        holdQuiz: true,
        note: "Still from the film.",
      }),
    );
  });

  it("rejects only with a reason", async () => {
    get.mockResolvedValue({ data: [notice] });
    post.mockResolvedValue({ data: null });
    const user = userEvent.setup();
    wrap(<CopyrightNotices />);

    await user.click(await screen.findByRole("button", { name: "Reject…" }));
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByText(/Say in the note why nothing was removed/)).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: /Note/ }), "Not in this quiz.");
    await user.click(screen.getByRole("button", { name: "Reject with this reason" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/moderation/copyright-notices/n1/resolve", {
        outcome: "Rejected",
        holdQuiz: undefined,
        note: "Not in this quiz.",
      }),
    );
  });
});
