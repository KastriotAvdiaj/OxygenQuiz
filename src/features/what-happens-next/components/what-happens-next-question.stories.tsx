import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "@storybook/test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { useState } from "react";

import { WhatHappensNextQuestion } from "./what-happens-next-question";
import { QuestionType } from "@/types/question-types";
import { AnswerStatus, type CurrentQuestion, type InstantFeedbackAnswerResult } from "@/types/quiz-session-types";
import leadUp from "../__fixtures__/lead-up.mp4";
import reveal from "../__fixtures__/reveal.mp4";
import stopFrame from "../__fixtures__/stop-frame.png";

/**
 * A What happens next? question being played (docs/quiz/what-happens-next-questions.md): the video
 * plays and stops, four options pop up over its last frame one by one with the clock where they
 * meet; after the answer they fade out, the clip goes back three seconds and plays on, and the
 * correct answer appears in the middle the moment the reveal starts. The *FullScreen* stories are a
 * quiz of clips alone, where the video is the page. The clips are ffmpeg test patterns (`__fixtures__/README.md`).
 *
 * **Interactive** is the one to try end to end: watch, pick (tap twice), and the reveal plays —
 * its answer comes back after a short pause, as from the server.
 */
const question: CurrentQuestion = {
  quizQuestionId: 1,
  questionId: 10,
  questionText: "He carries the cake up the stairs. What happens next?",
  questionType: QuestionType.WhatHappensNext,
  mediaUrl: leadUp,
  mediaType: "Video",
  stopFrameUrl: stopFrame,
  leadUpDurationMs: 3_000,
  options: [
    { id: 1, text: "He trips on the top step" },
    { id: 2, text: "The dog takes the cake" },
    { id: 3, text: "He drops it on purpose" },
    { id: 4, text: "The cake slides off the plate" },
  ],
  timeLimitInSeconds: 15,
  timeRemainingInSeconds: 15,
};

const wrong: InstantFeedbackAnswerResult = {
  status: AnswerStatus.Incorrect,
  scoreAwarded: 0,
  isQuizComplete: false,
  timeSpentInSeconds: 4,
  correctOptionId: 2,
  revealUrl: reveal,
  explanation: "The dog had been waiting at the top of the stairs the whole time.",
};

const meta = {
  title: "Quiz/WhatHappensNext/Player",
  component: WhatHappensNextQuestion,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <div className="mx-auto max-w-3xl">
            <Story />
          </div>
        </MemoryRouter>
      </QueryClientProvider>
    ),
  ],
  args: { question, onSubmit: fn(), onRevealEnded: fn(), isSubmitting: false, instantFeedback: true },
} satisfies Meta<typeof WhatHappensNextQuestion>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The whole question: lead-up → options → pick → the last 3 s again → the reveal, with the answer over it. */
export const Interactive: Story = { render: (args) => <InteractivePlayer {...args} /> };

function InteractivePlayer(args: React.ComponentProps<typeof WhatHappensNextQuestion>) {
  const [result, setResult] = useState<InstantFeedbackAnswerResult | null>(null);
  return (
    <WhatHappensNextQuestion
      {...args}
      answerResult={result}
      onSubmit={(id, answer, timedOut) => {
        args.onSubmit(id, answer, timedOut);
        setTimeout(() => setResult(id === 2 ? { ...wrong, status: AnswerStatus.Correct, scoreAwarded: 1150 } : wrong), 400);
      }}
    />
  );
}

/** 3, 2, 1, then the lead-up: no options, no clock yet — the clock starts when the last option lands. */
export const LeadUp: Story = {};

/** The stop point, full-screen: the freeze, the question in the middle floating to the top, the options. */
export const FullScreenStop: Story = {
  args: { fullScreen: true, startAt: "split" },
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <div className="fixed inset-0"><Story /></div>],
};

/** The four panels over the frozen frame, the clock where they meet. */
export const Answering: Story = { args: { startAt: "answering" } };

/** The reveal playing, the correct answer over it in its own colour — a wrong pick. */
export const Reveal: Story = { args: { startAt: "reveal", answerResult: wrong } };

/** After the video: the correct answer stays, the explanation below. */
export const ResultWrong: Story = { args: { startAt: "result", answerResult: { ...wrong, revealUrl: null } } };

/** A right answer: "You got it!" over the reveal. */
export const ResultRight: Story = {
  args: { startAt: "result", answerResult: { ...wrong, status: AnswerStatus.Correct, scoreAwarded: 1150, revealUrl: null } },
};

/** A quiz holding its results until the end: the reveal still played, no verdict (here no pick either). */
export const ResultWithoutFeedback: Story = {
  args: { startAt: "result", instantFeedback: false, answerResult: { ...wrong, status: AnswerStatus.Pending, correctOptionId: undefined, revealUrl: null } },
};

/** A browser that won't play sound before a gesture (a reloaded page): one tap, then it plays. */
export const TapToStart: Story = { args: { startAt: "tapToStart" } };

/** Media under a moderation cover: the options on a plain stage, Show anyway above. */
export const HiddenVideo: Story = {
  args: { question: { ...question, mediaUrl: null, stopFrameUrl: null, mediaHidden: true }, startAt: "answering" },
};

/** A quiz of clips alone: the video is the page, the question a title over it (`fullScreen`). */
const fullPage = (Story: () => JSX.Element) => (
  <div className="fixed inset-0">
    <Story />
  </div>
);

/** Full-screen, end to end — tap the pick twice to lock it in; there is no Submit button. */
export const FullScreen: Story = {
  args: { fullScreen: true },
  parameters: { layout: "fullscreen" },
  decorators: [fullPage],
  render: (args) => <InteractivePlayer {...args} />,
};

/** Full-screen, answering: the four see-through panels edge to edge, the number in the middle. */
export const FullScreenAnswering: Story = {
  args: { fullScreen: true, startAt: "answering" },
  parameters: { layout: "fullscreen" },
  decorators: [fullPage],
};

/** Full-screen, after the reveal: the correct answer in the middle, the explanation under it. */
export const FullScreenResult: Story = {
  args: { fullScreen: true, startAt: "result", answerResult: { ...wrong, revealUrl: null } },
  parameters: { layout: "fullscreen" },
  decorators: [fullPage],
};
