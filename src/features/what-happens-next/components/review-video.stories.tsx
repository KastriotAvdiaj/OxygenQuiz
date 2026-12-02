import type { Meta, StoryObj } from "@storybook/react";
import { ReviewVideo } from "./review-video";
import leadUp from "../__fixtures__/lead-up.mp4";
import reveal from "../__fixtures__/reveal.mp4";
import stopFrame from "../__fixtures__/stop-frame.png";

/**
 * A what-happens-next question in the results review, as one clip: press *Watch the whole clip*,
 * then seek anywhere — the white tick on the bar is where the question stopped, blue before it is
 * what the player saw, the rest is the reveal. The clips are ffmpeg test patterns.
 */
const meta = {
  title: "Quiz/WhatHappensNext/ReviewClip",
  component: ReviewVideo,
  parameters: { layout: "padded" },
  args: { leadUpUrl: leadUp, revealUrl: reveal, stopFrameUrl: stopFrame },
} satisfies Meta<typeof ReviewVideo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Answers revealed: the lead-up and the reveal, one timeline. */
export const WholeClip: Story = {};

/** Before the session reveals its answers: the lead-up alone. */
export const LeadUpOnly: Story = { args: { revealUrl: null } };
