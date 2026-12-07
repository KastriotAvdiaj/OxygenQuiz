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
}));

import {
  NEEDS_FIXING_OUTLINE,
  NeedsFixingNotice,
  NeedsFixingProvider,
  QuestionNeedsFixing,
  useQuestionNeedsFixing,
} from "../components/needs-fixing-notice";
import { useNotifications } from "@/common/Notifications";
import type { NeedsFixingItem } from "../api/reports";
import { toFilterQuery, initialQuestionQueryParams } from "@/pages/Dashboard/Pages/Question/api/question-filter-query";
import { QuestionPerformanceRow } from "@/pages/Dashboard/Pages/Quiz/components/quiz-view/question-performance-row";
import { QuestionType, type AnyQuestion } from "@/types/question-types";

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

const item = (over: Partial<NeedsFixingItem> = {}): NeedsFixingItem => ({
  questionId: 7,
  quizId: null,
  title: "Which is the largest North Sea port?",
  reasons: ["WrongAnswer"],
  details: ["It's Rotterdam, not Hamburg."],
  moderatorNotes: ["The reporter is right."],
  upheldAt: "2026-12-02T10:00:00Z",
  canMarkFixed: true,
  ...over,
});

beforeEach(() => {
  post.mockReset();
  get.mockReset();
  window.localStorage.clear();
  useNotifications.setState({ notifications: [] });
});

describe("needs fixing", () => {
  it("says what was upheld, what reporters said and the moderator's note", () => {
    wrap(<NeedsFixingNotice item={item()} />);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("A moderator upheld a report: Wrong answer or information.");
    expect(note).toHaveTextContent("It's Rotterdam, not Hamburg.");
    expect(note).toHaveTextContent("The reporter is right.");
  });

  it("asks before marking it fixed, and the toast can undo it", async () => {
    post.mockResolvedValue({ data: { fixed: 1, releasedQuizIds: [3], fixedAt: "2026-12-03T17:00:00.123Z" } });
    const user = userEvent.setup();
    wrap(<NeedsFixingNotice item={item()} />);

    await user.click(screen.getByRole("button", { name: "Mark as fixed" }));
    expect(post).not.toHaveBeenCalled(); // asked first
    const dialog = await screen.findByRole("dialog", { name: "Mark as fixed?" });
    await user.click(within(dialog).getByRole("button", { name: "Mark as fixed" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/reports/fixed", { questionId: 7, quizId: null }));

    const toast = await waitFor(() => {
      const t = useNotifications.getState().notifications.find((n) => n.title === "Marked as fixed");
      expect(t).toBeDefined();
      return t!;
    });
    expect(toast.message).toMatch(/no longer under review/);
    toast.action!.onClick();
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/reports/fixed/undo", { questionId: 7, quizId: null, fixedAt: "2026-12-03T17:00:00.123Z" }),
    );
  });

  it("folds on a card to its first line — same box, red outline kept — and opens again", async () => {
    const user = userEvent.setup();
    const Card = () => {
      const fix = useQuestionNeedsFixing(7);
      return (
        <div data-testid="card" className={fix ? NEEDS_FIXING_OUTLINE : ""}>
          <QuestionNeedsFixing questionId={7} />
        </div>
      );
    };
    wrap(
      <NeedsFixingProvider items={[item({ questionId: 7 })]}>
        <Card />
      </NeedsFixingProvider>,
    );
    const hide = screen.getByRole("button", { name: "Hide" });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    await user.click(hide);

    // The first line stays, in the same box; what's under it goes.
    await waitFor(() => expect(screen.queryByText("Reporters said")).toBeNull());
    expect(screen.getByRole("note")).toHaveTextContent("Needs fixing.");
    expect(screen.getByRole("note")).toHaveClass("rounded-lg", "bg-destructive/5");
    expect(screen.getByTestId("card")).toHaveClass("border-destructive");
    expect(window.localStorage.length).toBe(1); // stays folded in this browser

    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(await screen.findByText("Reporters said")).toBeInTheDocument();
  });

  it("isn't the viewer's to mark fixed when they didn't write it", () => {
    wrap(<NeedsFixingNotice item={item({ canMarkFixed: false })} editHref="/dashboard/questions" />);
    expect(screen.queryByRole("button", { name: "Mark as fixed" })).toBeNull();
    expect(screen.getByText(/Its author marks it fixed/)).toBeInTheDocument();
  });

  it("shows on a question bank card only when that question needs fixing", () => {
    wrap(
      <NeedsFixingProvider items={[item({ questionId: 7 })]}>
        <div data-testid="seven"><QuestionNeedsFixing questionId={7} /></div>
        <div data-testid="eight"><QuestionNeedsFixing questionId={8} /></div>
      </NeedsFixingProvider>,
    );
    expect(within(screen.getByTestId("seven")).getByRole("note")).toBeInTheDocument();
    expect(within(screen.getByTestId("eight")).queryByRole("note")).toBeNull();
  });

  it("the bank's filter asks the API for needsFixing", () => {
    expect(toFilterQuery({ ...initialQuestionQueryParams, needsFixing: true }).filters).toContainEqual(
      { field: "needsFixing", operator: "eq", values: [true] },
    );
    expect((toFilterQuery(initialQuestionQueryParams).filters ?? []).some((f) => f.field === "needsFixing")).toBe(false);
  });

  it("flags the question's row on the quiz page, and says what to fix when it opens", async () => {
    const question = {
      id: 7, type: QuestionType.TrueFalse, text: item().title, correctAnswer: true,
      difficulty: { id: 1, level: "Easy" }, category: { id: 1, name: "Geography" }, language: { id: 1, language: "English" },
    } as unknown as AnyQuestion;
    const { rerender } = wrap(
      <QuestionPerformanceRow order={1} question={question} isOpen={false} onToggle={() => {}} timeLimitInSeconds={20}
        fix={item()} fixHref="/dashboard/questions?type=TrueFalse&needsFixing=1" />,
    );
    expect(screen.getByText("Needs fixing")).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <QuestionPerformanceRow order={1} question={question} isOpen onToggle={() => {}} timeLimitInSeconds={20}
            fix={item()} fixHref="/dashboard/questions?type=TrueFalse&needsFixing=1" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("link", { name: /Edit in Questions/ })).toHaveAttribute(
      "href", "/dashboard/questions?type=TrueFalse&needsFixing=1",
    );
  });
});
