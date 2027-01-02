import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import { MemoryRouter } from "react-router-dom";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";

import { QuizInterface } from "./quiz-interface";
import { QuestionType } from "@/types/question-types";
import {
  AnswerStatus,
  type CurrentQuestion,
  type InstantFeedbackAnswerResult,
} from "../../../../../types/quiz-session-types";

/**
 * Teaching example: a PAGE-level flow rendered without the backend.
 *
 * The quiz route normally drives QuizInterface from a live session: it opens a
 * SignalR/HTTP connection, fetches the current question, submits answers, etc.
 * That orchestration lives in HOOKS and route wrappers — NOT inside QuizInterface.
 *
 * QuizInterface itself is presentational: hand it a `currentQuestion` +
 * `lastAnswerResult` and it renders that exact screen. So we can preview every
 * state of the quiz — fresh question, instant feedback, final question, loading —
 * instantly, with hand-written fake data and no real quiz session. This is the
 * "test it in my own time instead of playing through" workflow you wanted.
 *
 * The two states worth reading carefully are at the bottom: FirstQuestionLoading and
 * FetchingNextQuestion.
 *
 * KEY TAKEAWAY: you don't story the data-fetching wrapper; you story the
 * presentational component it renders. Keeping fetching in hooks and rendering in
 * prop-driven components is what makes a page storyable at all.
 */
const sampleQuestion: CurrentQuestion = {
  quizQuestionId: 1,
  questionText: "What is the chemical symbol for Oxygen?",
  options: [
    { id: 1, text: "O" },
    { id: 2, text: "Ox" },
    { id: 3, text: "O₂" },
    { id: 4, text: "Og" },
  ],
  timeLimitInSeconds: 30,
  timeRemainingInSeconds: 30,
  questionType: QuestionType.MultipleChoice,
  instantFeedback: true,
};

const meta = {
  title: "Quiz/QuizInterface",
  component: QuizInterface,
  parameters: { layout: "fullscreen" },
  // Shared defaults for every story; individual stories override what they need.
  args: {
    sessionId: "demo-session",
    quizTitle: "Chemistry Basics",
    category: "Science",
    isSubmitting: false,
    onNextQuestion: fn(),
    onSubmitAnswer: fn(),
    // Production always passes this, so the stories do too — without it the Leave button
    // does not render and every story below would be missing the quiz's only exit.
    onLeave: fn(),
  },
} satisfies Meta<typeof QuizInterface>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The answered states are reached by answering. The screen itself remembers which option was pressed,
 * so a story that only passes a result shows "Correct!" over four untouched options — a picture the
 * app never draws (these stories did until 2026-12-22). So: the question first, `play` presses "O" and
 * Submit, and the result arrives then, as it does from the API.
 */
const AnswersFirst = (args: ComponentProps<typeof QuizInterface>) => {
  const [answered, setAnswered] = useState(false);
  return (
    <QuizInterface
      {...args}
      lastAnswerResult={answered ? args.lastAnswerResult : null}
      showInstantFeedback={answered}
      isFetchingNextQuestion={answered && args.isFetchingNextQuestion}
      onSubmitAnswer={(...answer) => {
        args.onSubmitAnswer(...answer);
        setAnswered(true);
      }}
    />
  );
};

const answered = {
  render: (args) => <AnswersFirst {...args} />,
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    await userEvent.click(await screen.findByText("O"));
    await userEvent.click(await screen.findByRole("button", { name: /submit/i }));
  },
} satisfies Partial<Story>;

/** A new question, waiting for the user to answer. */
export const FreshQuestion: Story = {
  args: {
    currentQuestion: sampleQuestion,
    lastAnswerResult: null,
    showInstantFeedback: false,
  },
};

/** With a picture, the tallest ordinary question: on a laptop it fits without a scrollbar. */
export const WithPicture: Story = {
  // The Report link needs one.
  decorators: [(Story) => <MemoryRouter><Story /></MemoryRouter>],
  args: {
    currentQuestion: {
      ...sampleQuestion,
      questionText: "Who is this star of silent films?",
      questionId: 1,
      mediaType: "Image",
      mediaUrl:
        "data:image/svg+xml," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="1000"><rect width="400" height="1000" fill="#888"/></svg>',
        ),
      options: [
        { id: 1, text: "Buster Keaton" },
        { id: 2, text: "Harold Lloyd" },
        { id: 3, text: "Stan Laurel" },
        { id: 4, text: "Charlie Chaplin" },
      ],
    },
    lastAnswerResult: null,
    showInstantFeedback: false,
  },
};

/** The play route's shell: the scroll container and the column inside it (layouts/layout.tsx). */
const PlayShell = (Story: () => JSX.Element) => (
  <MemoryRouter>
    {/* -m-6: out of the padding every story gets. */}
    <div data-testid="play-shell" className="app-shell-viewport -m-6">
      <div className="flex min-h-full flex-col">
        <Story />
      </div>
    </div>
  </MemoryRouter>
);

/**
 * An iPhone X with the browser's bars showing: a picture, a question on two lines and four answers,
 * all on screen and none under Submit. Height regresses silently, so this one measures
 * (docs/quiz/quiz-playing-architecture.md, "On a phone").
 */
export const FitsAPhone: Story = {
  decorators: [PlayShell],
  args: {
    currentQuestion: {
      ...sampleQuestion,
      questionText: "Which spacecraft orbited this planet from 2004 to 2017?",
      questionId: 1,
      mediaType: "Image",
      mediaCredit: "NASA",
      mediaUrl:
        "data:image/svg+xml," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="400"><rect width="1000" height="400"/><ellipse cx="500" cy="190" rx="420" ry="80" fill="none" stroke="#a89f8a" stroke-width="40"/><circle cx="500" cy="200" r="165" fill="#d9c9a3"/></svg>',
        ),
      options: [
        { id: 1, text: "Juno" },
        { id: 2, text: "Galileo" },
        { id: 3, text: "Cassini" },
        { id: 4, text: "Voyager 2" },
      ],
    },
    lastAnswerResult: null,
    showInstantFeedback: false,
  },
  play: async ({ canvasElement }) => {
    // Only resolves under the vitest browser runner; in the Storybook UI the story just renders.
    const runner: { page?: { viewport?: (w: number, h: number) => Promise<void> } } | null =
      await import("@vitest/browser/context").catch(() => null);
    if (!runner?.page?.viewport) return;
    await runner.page.viewport(375, 630);
    await document.fonts.ready;

    const screen = within(canvasElement);
    const shell = screen.getByTestId("play-shell");
    const lastAnswer = await screen.findByRole("button", { name: "Voyager 2" });
    const submit = screen.getByRole("button", { name: "Submit" });
    // Once the entrances have settled.
    await waitFor(
      () => {
        expect(shell.scrollHeight).toBeLessThanOrEqual(shell.clientHeight);
        expect(lastAnswer.getBoundingClientRect().bottom).toBeLessThan(submit.getBoundingClientRect().top);
      },
      { timeout: 4000 },
    );
    await expect(lastAnswer.offsetHeight).toBeGreaterThanOrEqual(44);
  },
};

/** One option on two lines: all four are its height, in both rows and in one column on a phone. */
export const UnevenOptions: Story = {
  args: {
    currentQuestion: {
      ...sampleQuestion,
      questionText: 'What does the idiom "break the ice" mean?',
      options: [
        { id: 1, text: "To literally crack frozen water" },
        { id: 2, text: "To start a conversation in a social setting" },
        { id: 3, text: "To end a relationship" },
        { id: 4, text: "To cause trouble" },
      ],
    },
    lastAnswerResult: null,
    showInstantFeedback: false,
  },
  play: async ({ canvasElement }) => {
    const heights = within(canvasElement)
      .getAllByRole("button", { name: /^To / })
      .map((option) => option.offsetHeight);
    await expect(new Set(heights).size).toBe(1);
  },
};

/**
 * One option on three lines. Still equal from `sm`; on a phone each keeps its own height, so the
 * fourth isn't pushed under Submit — look at this one at 390px.
 */
export const VeryLongOption: Story = {
  args: {
    ...UnevenOptions.args,
    currentQuestion: {
      ...sampleQuestion,
      questionText: 'What does the idiom "break the ice" mean?',
      options: [
        { id: 1, text: "To literally crack frozen water" },
        { id: 2, text: "To start a conversation in a social setting where nobody knows each other" },
        { id: 3, text: "To end a relationship" },
        { id: 4, text: "To cause trouble" },
      ],
    },
  },
};

/** A new quiz: 3-2-1, then "GO" until the question arrives (here it never does). */
export const Countdown: Story = {
  args: {
    currentQuestion: null,
    lastAnswerResult: null,
    showInstantFeedback: false,
    totalQuestions: 7,
    onBegin: fn(),
  },
};

/** A long title wraps, balanced, over the same dial. */
export const CountdownLongTitle: Story = {
  args: { ...Countdown.args, quizTitle: "European Geography: Cities, Seas, and Landforms" },
};

/** Just answered correctly, mid-quiz: the verdict on Next's line, one mark on the answer. */
export const AnsweredCorrectly: Story = {
  ...answered,
  args: {
    currentQuestion: sampleQuestion,
    showInstantFeedback: true,
    lastAnswerResult: {
      status: AnswerStatus.Correct,
      scoreAwarded: 100,
      isQuizComplete: false,
      correctOptionId: 1,
      timeSpentInSeconds: 8,
    } satisfies InstantFeedbackAnswerResult,
  },
};

/** Answered wrongly, with the author's explanation over the line. */
export const AnsweredWrongly: Story = {
  ...answered,
  args: {
    currentQuestion: sampleQuestion,
    showInstantFeedback: true,
    lastAnswerResult: {
      status: AnswerStatus.Incorrect,
      scoreAwarded: 0,
      isQuizComplete: false,
      correctOptionId: 3,
      timeSpentInSeconds: 1.9,
      readingAllowanceSeconds: 10,
      explanation: "In this story the answer pressed is wrong, so both marks show: ✕ on it and ✓ on the right one.",
    } satisfies InstantFeedbackAnswerResult,
  },
};

const trueFalse: CurrentQuestion = {
  ...sampleQuestion,
  questionType: QuestionType.TrueFalse,
  questionText: "Oxygen is a noble gas.",
  options: [
    { id: 1, text: "True" },
    { id: 2, text: "False" },
  ],
};

/** True / False, answered wrongly: the mark sits at the left and the word doesn't move. */
export const TrueFalseWrong: Story = {
  ...answered,
  args: {
    currentQuestion: trueFalse,
    showInstantFeedback: true,
    lastAnswerResult: {
      status: AnswerStatus.Incorrect,
      scoreAwarded: 0,
      isQuizComplete: false,
      correctAnswer: "False",
      timeSpentInSeconds: 1.9,
    } satisfies InstantFeedbackAnswerResult,
  },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    await userEvent.click(await screen.findByText("True"));
    await userEvent.click(await screen.findByRole("button", { name: /submit/i }));
  },
};

/** Final question answered: shows "Finish" (no countdown) instead of "Next". */
export const FinalQuestionComplete: Story = {
  ...answered,
  args: {
    currentQuestion: sampleQuestion,
    showInstantFeedback: true,
    lastAnswerResult: {
      status: AnswerStatus.Correct,
      scoreAwarded: 100,
      isQuizComplete: true,
      correctOptionId: 1,
      timeSpentInSeconds: 5,
    } satisfies InstantFeedbackAnswerResult,
  },
};

/**
 * Cold start: the session exists but its first question is still in flight. The ONLY time
 * `currentQuestion` is null — from the second question on, `fetchNextQuestion` holds the one
 * on screen until its replacement arrives, so there is no gap and no loader between questions
 * (docs/quiz/quiz-playing-architecture.md §3d).
 *
 * The old between-questions loading state used to live here, and before that it was
 * unreachable: QuizPage gated on `useQuizSession.isInitialLoading`, which ORs in
 * `!currentQuestion`, so the page short-circuited to its own full-screen card and
 * QuizInterface was never rendered without a question.
 */
export const FirstQuestionLoading: Story = {
  args: {
    currentQuestion: null,
    lastAnswerResult: null,
    showInstantFeedback: false,
  },
};

/**
 * Next pressed, the request in flight, the answered question still on screen. This is what a
 * slow network looks like now: a spinner in the Next button, the countdown gone, and nothing
 * else moving. Compare it with AnsweredCorrectly — same screen, one changed prop.
 */
export const FetchingNextQuestion: Story = {
  ...answered,
  args: {
    currentQuestion: sampleQuestion,
    showInstantFeedback: true,
    isFetchingNextQuestion: true,
    lastAnswerResult: {
      status: AnswerStatus.Correct,
      scoreAwarded: 100,
      isQuizComplete: false,
      correctOptionId: 1,
      timeSpentInSeconds: 8,
    } satisfies InstantFeedbackAnswerResult,
  },
};
