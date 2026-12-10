import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, within } from "@storybook/test";

import type { AiRecentGeneration } from "../../../api/generate-ai-quiz";
import { RECENT_SHOWN, RecentGenerations } from "./recent-generations";

/**
 * The way back to a generation after its notification is deleted, its draft discarded, or a day
 * has passed — under the wizard's form (docs/quiz/ai-quiz-generation-flow.md §3c, "Coming back
 * to one later"). Pressing a row loads its questions into the review.
 *
 * On `bg-muted`, as inside a dashboard: the rows are `bg-card` with a hairline so they don't
 * vanish into the page in dark mode (CLAUDE.md, "Inside a dashboard").
 *
 * Seen in place, under the form: `Dashboard/Quiz/AiQuizWizardView` → `WithRecentGenerations`.
 */
const meta = {
  title: "Dashboard/Quiz/AI/RecentGenerations",
  component: RecentGenerations,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="min-h-screen bg-muted p-6">
        <div className="mx-auto w-full max-w-3xl">
          <Story />
        </div>
      </div>
    ),
  ],
  args: { onOpen: fn(), generations: [] },
} satisfies Meta<typeof RecentGenerations>;

export default meta;
type Story = StoryObj<typeof meta>;

const hoursAgo = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString();

const week: AiRecentGeneration[] = [
  { id: "1", topic: "Pixar films", createdAt: hoursAgo(0.1), opened: false },
  { id: "2", topic: "Volcanoes of Iceland", createdAt: hoursAgo(5), opened: true },
  { id: "3", topic: null, createdAt: hoursAgo(26), opened: true },
  { id: "4", topic: "World Cup finals", createdAt: hoursAgo(50), opened: false },
  { id: "5", topic: "Photosynthesis", createdAt: hoursAgo(75), opened: true },
  { id: "6", topic: "Roman emperors", createdAt: hoursAgo(98), opened: true },
  { id: "7", topic: "Kosovo's mountains", createdAt: hoursAgo(120), opened: true },
  { id: "8", topic: "The French Revolution", createdAt: hoursAgo(150), opened: true },
];

/** A few, one never opened — the case a deleted notification leaves behind. */
export const AFew: Story = {
  args: { generations: week.slice(0, 3) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Not opened yet", { exact: false })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /Volcanoes of Iceland/ }));
    await expect(args.onOpen).toHaveBeenCalledWith("2");
  },
};

/** One written from the author's own material has no topic, so it says so. */
export const FromMaterial: Story = {
  args: { generations: [week[2]] },
};

/** A long topic stays on one line; the date under it is never pushed off. */
export const LongTopic: Story = {
  args: {
    generations: [
      {
        id: "long",
        topic:
          "The history of the Ottoman Empire's administration of the Balkans from the fifteenth to the nineteenth century",
        createdAt: hoursAgo(2),
        opened: false,
      },
    ],
  },
};

/** More than five: the newest five, and *Show all* grows the rest in. */
export const ManyShowAll: Story = {
  args: { generations: week },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem")).toHaveLength(RECENT_SHOWN);
    await userEvent.click(canvas.getByRole("button", { name: `Show all ${week.length}` }));
    await expect(canvas.getAllByRole("listitem")).toHaveLength(week.length);
    await expect(canvas.getByRole("button", { name: "Show fewer" })).toBeInTheDocument();
  },
};

/** One is being fetched: its arrow becomes a spinner and the others wait. */
export const Opening: Story = {
  args: { generations: week.slice(0, 3), openingId: "2" },
};

/** It was deleted after a week between the list and the press, or the request failed. */
export const OpenFailed: Story = {
  args: {
    generations: week.slice(0, 3),
    openError:
      "That generation couldn't be opened. It may have been removed after a week — try another, or generate again.",
  },
};

/** While a generation runs, nothing else can be opened. */
export const WhileGenerating: Story = {
  args: { generations: week.slice(0, 3), disabled: true },
};

/** None this week: nothing at all, not a heading over an empty list. */
export const NoneThisWeek: Story = {
  args: { generations: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText("Recent generations")).toBeNull();
  },
};
