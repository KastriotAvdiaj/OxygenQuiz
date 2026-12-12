import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, within } from "@storybook/test";

import type { EmailDelivery } from "../api/email-check";
import { EmailCheckCard } from "./email-check-card";

/**
 * System checks → Email (docs/auth/email-verification.md, "Checking that email arrives"): send a
 * real message through the configured provider and follow it to the recipient's mail server.
 * Real email swallows its failures by design, so a wrong key or a blank provider looked like
 * silence until this.
 *
 * On `bg-muted`, as inside the admin dashboard.
 */
const meta = {
  title: "Dashboard/Application/EmailCheckCard",
  component: EmailCheckCard,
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
  args: { to: "kastriot@example.com", onToChange: fn(), onSend: fn() },
} satisfies Meta<typeof EmailCheckCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const at = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString();
const accepted = { provider: "brevo", accepted: true, messageId: "<1@smtp-relay.mailin.fr>", error: null };
const delivery = (status: EmailDelivery["status"], events: EmailDelivery["events"], opened = false): EmailDelivery => ({
  status,
  opened,
  events,
});

/** Before anything is sent: the address defaults to the admin's own. */
export const Ready: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Send test email/ }));
    await expect(args.onSend).toHaveBeenCalled();
  },
};

export const Sending: Story = { args: { sending: true } };

/** Brevo took it; no events yet. */
export const Accepted: Story = { args: { result: accepted, watching: true } };

/** The answer to "does email work": delivered, with what happened on the way. */
export const Delivered: Story = {
  args: {
    result: accepted,
    delivery: delivery("Delivered", [
      { event: "requests", at: at(9), reason: null },
      { event: "delivered", at: at(4), reason: null },
    ]),
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/Delivered to example\.com's mail server/),
    ).toBeInTheDocument();
  },
};

/** Greylisting: the recipient's server said "later", and Brevo is retrying. */
export const Deferred: Story = {
  args: {
    result: accepted,
    watching: true,
    delivery: delivery("Deferred", [
      { event: "requests", at: at(40), reason: null },
      { event: "deferred", at: at(30), reason: "451 4.7.1 Greylisted, please try again later" },
    ]),
  },
};

export const Bounced: Story = {
  args: {
    to: "nobody@example.com",
    result: accepted,
    delivery: delivery("Bounced", [
      { event: "requests", at: at(20), reason: null },
      { event: "hardBounces", at: at(15), reason: "550 5.1.1 The email account that you tried to reach does not exist" },
    ]),
  },
};

/** The wrong key: Brevo's own words, which tell "the key" from "the sender domain". */
export const RefusedByBrevo: Story = {
  args: {
    result: { provider: "brevo", accepted: false, messageId: null, error: "Brevo refused it (401): Key not found" },
  },
};

/** Production's likeliest finding: no provider, so every email so far was only logged. */
export const NoProvider: Story = {
  args: {
    result: {
      provider: "log",
      accepted: false,
      messageId: null,
      error:
        "No email provider is configured (Email:Brevo:ApiKey is blank), so email is only written to the API log. Nothing was sent.",
    },
  },
};

/** Three minutes and nothing reported. */
export const NothingReported: Story = {
  args: { result: accepted, delivery: delivery("Pending", [{ event: "requests", at: at(180), reason: null }]) },
};

export const RateLimited: Story = {
  args: { sendError: "That's five test emails in ten minutes — the limit. Try again shortly." },
};
