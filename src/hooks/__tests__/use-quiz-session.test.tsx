import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

import { queryConfig } from "@/lib/React-query";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/Api-client", () => ({
  apiService: {
    get: (...args: unknown[]) => get(...args),
    post: (...args: unknown[]) => post(...args),
    put: vi.fn(),
    delete: vi.fn(),
  },
  api: {
    get: vi.fn(),
    post: vi.fn(),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
}));
vi.mock("@/lib/audio", () => ({ audio: { play: vi.fn(), playMusic: vi.fn(), stopMusic: vi.fn() } }));

import { useQuizSession } from "../use-quiz-session";

const USER = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";

/** A new session as POST /quizsessions returns it — every field, the late additions included. */
const session = {
  id: "session-1",
  quizId: 1,
  userId: USER,
  quizTitle: "Office clips",
  format: "Classic",
  startTime: "2026-12-02T10:00:00Z",
  endTime: null,
  totalScore: 0,
  isCompleted: false,
  resultsRevealed: true,
  userAnswers: [],
  hasInstantFeedback: true,
  allWhatHappensNext: true,
  totalQuestions: 1,
  category: "Funny",
};
const question = { quizQuestionId: 10, questionText: "What happens next?", options: [] };

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: queryConfig })}>
    <MemoryRouter>{children}</MemoryRouter>
  </QueryClientProvider>
);

describe("useQuizSession — starting a new session (Try again)", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    // The session, then the first question.
    post.mockImplementation((url: string) => Promise.resolve(url === "/quizsessions" ? session : question));
    get.mockResolvedValue(question);
  });

  it("keeps the session whole — the full-screen flag included", async () => {
    const { result } = renderHook(() => useQuizSession({ quizId: 1, userId: USER }), { wrapper });

    await waitFor(() => expect(result.current.quizSession).not.toBeNull());

    // Copied field by field, this was dropped, and a quiz of clips came back in a card.
    expect(result.current.quizSession?.allWhatHappensNext).toBe(true);
    expect(result.current.quizSession).toEqual(session);
  });

  const asksForQuestion = () =>
    [...get.mock.calls, ...post.mock.calls].filter(([url]) => /next-question/i.test(String(url)));

  it("counts down first, and asks for the first question only when told to", async () => {
    post.mockImplementation((url: string) =>
      Promise.resolve(url === "/quizsessions" ? { ...session, allWhatHappensNext: false } : question),
    );
    const { result } = renderHook(() => useQuizSession({ quizId: 1, userId: USER }), { wrapper });

    await waitFor(() => expect(result.current.countsDown).toBe(true));
    // Asking is what starts the question's clock, so nothing may ask during the 3-2-1.
    expect(asksForQuestion()).toHaveLength(0);

    act(() => result.current.beginQuiz());
    await waitFor(() => expect(result.current.currentQuestion).toEqual(question));
    expect(result.current.currentQuestionNumber).toBe(1);
  });

  it("goes straight into a quiz of videos, whose clips count down themselves", async () => {
    const { result } = renderHook(() => useQuizSession({ quizId: 1, userId: USER }), { wrapper });

    await waitFor(() => expect(result.current.currentQuestion).toEqual(question));
    expect(result.current.countsDown).toBe(false);
  });
});
