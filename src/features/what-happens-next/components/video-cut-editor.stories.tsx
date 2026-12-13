import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "@storybook/test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";

import { VideoCutEditor } from "./video-cut-editor";
import { videoCutKeys } from "@/lib/query-keys";
import type { VideoCut, VideoCutSelection } from "../api/video-cuts";
import stopFrame from "../__fixtures__/stop-frame.png";

/**
 * The editor for a What happens next? question's video (docs/quiz/what-happens-next-questions.md,
 * "Authoring"). **Empty** takes a real file from your disk and plays it locally — pick a video to
 * see the three handles and the previews; uploading needs the API, so it fails here and says so.
 * The other stories show a cut as the server reports it.
 */
const selection: VideoCutSelection = { cutId: "3f6c9e7a-0000-4000-8000-000000000001", startMs: 0, stopMs: 7_400, endMs: 11_000, stopFrameUrl: stopFrame };

const withCut = (cut: Partial<VideoCut> | null) => (Story: () => JSX.Element) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  if (cut) client.setQueryData(videoCutKeys.detail(selection.cutId), { id: selection.cutId, ...selection, ...cut });
  return (
    // A router for the rights box's "What can I upload?" link.
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <div className="mx-auto max-w-xl">
          <Story />
        </div>
      </QueryClientProvider>
    </MemoryRouter>
  );
};

const meta = {
  title: "Quiz/WhatHappensNext/VideoCutEditor",
  component: VideoCutEditor,
  parameters: { layout: "padded" },
  args: { value: null, onChange: fn() },
} satisfies Meta<typeof VideoCutEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  decorators: [withCut(null)],
  render: (args) => <EditorWithState {...args} />,
};

function EditorWithState(args: React.ComponentProps<typeof VideoCutEditor>) {
  const [value, setValue] = useState<VideoCutSelection | null>(null);
  return <VideoCutEditor {...args} value={value} onChange={(v) => { args.onChange(v); setValue(v); }} />;
}

/** Cut asked for; the question can already be saved and waits for it. */
export const Processing: Story = {
  decorators: [withCut({ status: "Processing", stopFrameUrl: null })],
  args: { value: { ...selection, stopFrameUrl: null } },
};

export const Ready: Story = { decorators: [withCut({ status: "Ready" })], args: { value: selection } };

export const Failed: Story = {
  decorators: [withCut({ status: "Failed", error: "That video couldn't be prepared. Please try another file.", stopFrameUrl: null })],
  args: { value: { ...selection, stopFrameUrl: null } },
};

/** Saving without a video: the builder's validation message under the editor. */
export const MissingVideo: Story = {
  decorators: [withCut(null)],
  args: { error: "Upload a video and choose where it stops" },
};
