import "@testing-library/jest-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "framer-motion";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { QuestionType, type WhatHappensNextQuestion } from "@/types/question-types";
import { WhatHappensNextQuestionList } from "../What_Happens_Next-Question/what-happens-next-question-list";

vi.mock("@/lib/Auth", () => ({
  useUser: () => ({ data: { id: "owner", roles: ["Admin"], permissions: ["question:update:any", "question:delete:any"] } }),
}));
vi.mock("@/lib/Api-client", async (original) => ({
  ...(await original<object>()),
  // Lists are empty; a card's "Used in" (/questions/{id}/usage) gets a usage object, not a list.
  api: {
    get: (url: string) =>
      Promise.resolve({
        data: url.endsWith("/usage")
          ? { quizzes: [], otherQuizzes: 0, deletedQuizzes: 0, olderVersions: 0, canDelete: true, keptForHistory: false }
          : [],
      }),
    post: vi.fn(),
    put: vi.fn(),
  },
  apiService: { get: () => Promise.resolve([]), post: vi.fn() },
}));
vi.mock("@/pages/Dashboard/Pages/Question/api/get-question-editability", () => ({
  useQuestionEditability: () => ({ data: [] }),
}));
vi.mock("@/features/what-happens-next/components/video-cut-editor", () => ({
  VideoCutEditor: ({ value }: { value: { cutId: string } | null }) => <p>Cut: {value?.cutId ?? "none"}</p>,
}));

MotionGlobalConfig.skipAnimations = true;
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const question = {
  id: 41,
  type: QuestionType.WhatHappensNext,
  text: "He carries the cake up the stairs. What happens next?",
  userId: "owner",
  visibility: "Private",
  createdAt: "2026-12-01T10:00:00Z",
  category: { id: 2, name: "Funny" },
  difficulty: { id: 1, level: "Easy" },
  language: { id: 1, language: "English" },
  answerOptions: [
    { id: 1, text: "He trips", isCorrect: false },
    { id: 2, text: "The dog takes it", isCorrect: true },
    { id: 3, text: "He drops it", isCorrect: false },
    { id: 4, text: "It slides off", isCorrect: false },
  ],
  allowMultipleSelections: false,
  videoCutId: "8f8f1c55-0a3e-4b8e-9b0f-3a2c1d4e5f60",
  videoStatus: "Ready",
  startMs: 0,
  stopMs: 4000,
  endMs: 9000,
  mediaUrl: "https://media.test/lead-up.mp4",
  revealUrl: "https://media.test/reveal.mp4",
  stopFrameUrl: "https://media.test/frame.webp",
} as unknown as WhatHappensNextQuestion;

const renderList = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/dashboard/questions"]}>
        <WhatHappensNextQuestionList questions={[question]} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("What Happens Next? in the question bank", () => {
  it("lists the question with its video's status and its options", () => {
    renderList();
    expect(screen.getByText(question.text)).toBeInTheDocument();
    expect(screen.getByText("Video ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Video and options" }));
    expect(screen.getByText("The dog takes it")).toBeInTheDocument();
    expect(screen.getByLabelText("What really happens")).toBeInTheDocument();
  });

  it("edits in the bottom drawer, filled with the question — its cut, its text, the option that happens", async () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Video and options" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Question" }));

    const drawer = await screen.findByRole("dialog", { name: "Update Question" });
    expect(drawer).toHaveClass("bottom-0", "rounded-t-2xl");
    expect(await screen.findByLabelText("Question")).toHaveValue(question.text);
    expect(screen.getByText(`Cut: ${question.videoCutId}`)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Option B is what really happens" })).toBeChecked();
    expect(within(drawer).getByRole("button", { name: "Update" })).toBeInTheDocument();
  });
});
