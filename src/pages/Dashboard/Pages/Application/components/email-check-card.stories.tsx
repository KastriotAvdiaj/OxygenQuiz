import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { expect, fn, userEvent, within } from "@storybook/test";

import type { EmailDelivery, EmailSample } from "../api/email-check";
import { EmailCheckCard } from "./email-check-card";

/**
 * System checks → Email (docs/auth/email-verification.md, "Checking that email arrives"): pick
 * any email the app sends, see it, send it through the configured provider and follow it to the
 * recipient's mail server. The bodies here are stand-ins; the page shows the API's own HTML.
 * Real email swallows its failures by design, so a wrong key or a blank provider looked like
 * silence until this.
 *
 * On `bg-muted`, as inside the admin dashboard.
 */
const body = (title: string) =>
  `<body style="margin:0;background:#e4e8f6;padding:28px 12px;font-family:sans-serif"><div style="max-width:520px;margin:auto;background:#fff;border-radius:20px;padding:28px"><h1>${title}</h1><p>Hi Alex,</p><p>What this email says.</p></div></body>`;
const email = (id: string, name: string, when: string, subject: string): EmailSample => ({
  id,
  name,
  when,
  subject,
  html: body(name),
});
const SAMPLES = [
  email("test", "Test message", "Only from this page. The quickest check that email works.", "Oxygen Quiz — test email"),
  email("confirm-signup", "Confirm signup", "When someone creates an account.", "[Test] Confirm your Oxygen Quiz email"),
  email("reset-password", "Reset password", "When someone asks for a new password.", "[Test] Reset your Oxygen Quiz password"),
  email("confirm-new-address", "New address", "To the new address, when someone changes their email.", "[Test] Confirm your new Oxygen Quiz email"),
  email("address-changed", "Address changed", "To the old address, once the new one is confirmed.", "[Test] Your Oxygen Quiz email was changed"),
  email("account-closing", "Account closing", "Once, before a closed account is deleted for good.", "[Test] Your Oxygen Quiz account is about to be deleted"),
  email("copyright-removed", "Media removed", "To a rights holder, when their copyright notice was right.", "[Test] Your copyright notice CN-SAMPLE: the material was removed"),
  email("copyright-rejected", "Media kept", "To a rights holder, when their copyright notice was turned down.", "[Test] Your copyright notice CN-SAMPLE: nothing was removed"),
];

const meta = {
  title: "Dashboard/Application/EmailCheckCard",
  component: EmailCheckCard,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="min-h-screen bg-muted p-6">
        <div className="mx-auto w-full max-w-6xl">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    samples: SAMPLES,
    sample: SAMPLES[0],
    onSampleChange: fn(),
    to: "kastriot@example.com", onToChange: fn(), onSend: fn(),
  },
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

/** Picking another email changes the preview and says when a real one goes out. */
export const PickAnother: Story = {
  render: function Picking(args) {
    const [id, setId] = useState("test");
    return <EmailCheckCard {...args} sample={SAMPLES.find((s) => s.id === id)!} onSampleChange={setId} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: "Account closing" }));
    await expect(canvas.getByTitle("Preview of Account closing")).toBeInTheDocument();
    await expect(canvas.getByText("Once, before a closed account is deleted for good.")).toBeInTheDocument();
  },
};

export const LoadingEmails: Story = { args: { samples: [], sample: null, samplesLoading: true } };

/** The list failed: the plain test message can still be sent. */
export const EmailsNotLoaded: Story = { args: { samples: [], sample: null, onRetrySamples: fn() } };

export const Sending: Story = { args: { sending: true } };

/** Brevo took it; no events yet. */
export const Accepted: Story = { args: { result: accepted, watching: true } };

/** The answer to "does email work": delivered, with what happened on the way. */
export const Delivered: Story = {
  args: {
    sent: { to: "kastriot@example.com", name: "Reset password" },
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
  args: { sendError: "That's ten test emails in ten minutes — the limit. Try again shortly." },
};
