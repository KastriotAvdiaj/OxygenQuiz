import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "@storybook/test";
import { useState } from "react";
import { PreviewControls, type Rate } from "./preview-controls";
import stopFrame from "../__fixtures__/stop-frame.png";

/**
 * The cut editor's preview controls, inside the bottom sixth of the video: ⏮ / ⏭ to the previous /
 * next handle (hover one to see where), −5 / +5 seconds, play and pause, and the speed. Shown here
 * over a still; in the editor, over the playing preview.
 */
const meta = {
  title: "Quiz/WhatHappensNext/PreviewControls",
  component: PreviewControls,
  parameters: { layout: "padded" },
  args: {
    playing: false,
    atMs: 6_200,
    durationMs: 21_400,
    rate: 1,
    backTo: "startMs",
    forwardTo: "stopMs",
    onTogglePlay: fn(),
    onSkip: fn(),
    onNudge: fn(),
    onRate: fn(),
  },
  decorators: [
    (Story) => (
      <div className="relative mx-auto max-w-xl overflow-hidden rounded-xl border-2 border-primary/20 bg-foreground/90">
        <img src={stopFrame} alt="" className="aspect-video w-full object-contain" />
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PreviewControls>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before the stop point: ⏮ goes to the start, ⏭ to the stop point. */
export const BeforeTheStop: Story = { render: (args) => <Interactive {...args} /> };

/** In the reveal, playing at 2×: ⏮ goes back to the stop point, ⏭ to the reveal end. */
export const InTheReveal: Story = {
  args: { playing: true, atMs: 18_900, rate: 2, backTo: "stopMs", forwardTo: "endMs" },
  render: (args) => <Interactive {...args} />,
};

function Interactive(args: React.ComponentProps<typeof PreviewControls>) {
  const [playing, setPlaying] = useState(args.playing);
  const [rate, setRate] = useState<Rate>(args.rate);
  return (
    <PreviewControls
      {...args}
      playing={playing}
      rate={rate}
      onTogglePlay={() => {
        args.onTogglePlay();
        setPlaying((p) => !p);
      }}
      onRate={(r) => {
        args.onRate(r);
        setRate(r);
      }}
    />
  );
}
