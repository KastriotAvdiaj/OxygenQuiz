import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "@storybook/test";

import { TopNotification } from "./TopNotification";

/**
 * The "top-center" notification variant — an animated, quiz-styled toast (font-quiz,
 * a sweep of light and a pulsing icon as it arrives) intended for the quiz-facing pages. Each
 * type is one colour throughout: tinted surface, border and icon badge (the Time's Up toast is
 * the amber `warning`).
 *
 * It's a pure prop-driven component: give it a `notification` + `onDismiss` and it renders
 * and animates itself, so every type/state is just a set of props. The companion bottom-left
 * toast lives in `Notification.tsx` (see Components/Notifications).
 *
 * Note on `timeout`: the component auto-dismisses after `timeout` ms (default 5000) and then
 * calls `onDismiss`, but waits while the pointer or the focus is on it — watch the Actions tab when it disappears. The showcase stories below use
 * a long timeout so they stay on screen for inspection; `AutoDismiss` uses a short one to
 * demonstrate the exit animation.
 */
const meta = {
  title: "Components/TopNotification",
  component: TopNotification,
  parameters: { layout: "centered" },
  args: {
    onDismiss: fn(),
    timeout: 60000, // long enough to inspect without it vanishing mid-look
  },
} satisfies Meta<typeof TopNotification>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = {
  args: {
    notification: {
      id: "1",
      type: "info",
      title: "Heads up!",
      message: "Your quiz starts in a few seconds.",
    },
  },
};

export const Success: Story = {
  args: {
    notification: {
      id: "2",
      type: "success",
      title: "Correct!",
      message: "Nice — +100 points.",
    },
  },
};

/** The one the app shows today (question-display.tsx). */
export const Warning: Story = {
  args: {
    notification: {
      id: "3",
      type: "warning",
      title: "Time's Up!",
      message:
        "You didn't submit your answer in time. Tip: Double-click an answer to submit it instantly, or use the Submit button.",
    },
  },
};

export const Error: Story = {
  args: {
    notification: {
      id: "4",
      type: "error",
      title: "Something went wrong",
      message: "Please try again.",
    },
  },
};

/** Title only — no message line. */
export const TitleOnly: Story = {
  args: {
    notification: {
      id: "5",
      type: "success",
      title: "Answer submitted",
    },
  },
};

/** Short timeout to show the auto-dismiss (fires onDismiss). Hover it: it stays until you leave. */
export const AutoDismiss: Story = {
  args: {
    timeout: 4000,
    notification: {
      id: "6",
      type: "info",
      title: "This will disappear",
      message: "Auto-dismisses after 4 seconds.",
    },
  },
};
