import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { CutScrubber } from "./cut-scrubber";
import type { CutTimes } from "../cut-rules";

/**
 * The three handles — start, stop point, reveal end — on a 40-second video. Drag them, or focus
 * one and use the arrows (Shift for whole seconds): the cut can't exceed 25 s, and each part stays
 * at least 1 s long, whatever you do.
 */
const meta = {
  title: "Quiz/WhatHappensNext/CutScrubber",
  component: CutScrubber,
  parameters: { layout: "padded" },
  args: { durationMs: 40_000, value: { startMs: 2_000, stopMs: 9_500, endMs: 13_000 }, onChange: () => {} },
} satisfies Meta<typeof CutScrubber>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { render: (args) => <ScrubberWithState {...args} /> };

function ScrubberWithState(args: React.ComponentProps<typeof CutScrubber>) {
  const [value, setValue] = useState<CutTimes>(args.value);
  return (
    <div className="mx-auto max-w-xl">
      <CutScrubber {...args} value={value} onChange={setValue} />
    </div>
  );
}

/** While a preview plays, the playhead runs along the track. */
export const WithPlayhead: Story = { args: { playheadMs: 6_200 } };

/**
 * As in the editor: press or drag anywhere on the track to move the playhead (the video, there) —
 * the handles stay where they are. The playhead is a slider too: focus it and use the arrows.
 */
export const Seekable: Story = {
  args: { playheadMs: 6_200 },
  render: (args) => <SeekableScrubber {...args} />,
};

function SeekableScrubber(args: React.ComponentProps<typeof CutScrubber>) {
  const [value, setValue] = useState<CutTimes>(args.value);
  const [playhead, setPlayhead] = useState(args.playheadMs ?? 0);
  return (
    <div className="mx-auto max-w-xl">
      <CutScrubber {...args} value={value} onChange={setValue} playheadMs={playhead} onSeek={setPlayhead} />
    </div>
  );
}

/** The walkthrough, step 1: the first and last handle bracket the whole clip that is kept. */
export const GuideWholeClip: Story = { args: { guide: "whole" } };

/** Step 2: the middle handle splits the clip — what plays to the player, and the reveal. */
export const GuideTwoParts: Story = { args: { guide: "parts" } };
