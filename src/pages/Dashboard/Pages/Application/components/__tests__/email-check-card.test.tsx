import "@testing-library/jest-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { EmailSample } from "../../api/email-check";
import { EmailCheckCard } from "../email-check-card";

const SAMPLES: EmailSample[] = [
  { id: "test", name: "Test message", when: "Only here.", subject: "A test", html: "<p>It works</p>" },
  { id: "reset-password", name: "Reset password", when: "When asked.", subject: "[Test] Reset", html: "<p>Reset</p>" },
];

const Card = ({ onSend }: { onSend: () => void }) => {
  const [to, setTo] = useState("");
  const [id, setId] = useState("test");
  return (
    <EmailCheckCard
      samples={SAMPLES}
      sample={SAMPLES.find((s) => s.id === id)!}
      onSampleChange={setId}
      to={to}
      onToChange={setTo}
      onSend={onSend}
    />
  );
};

describe("System checks → Email", () => {
  afterEach(cleanup);

  it("says what's missing when Send is pressed without an address, instead of a dead button", async () => {
    const onSend = vi.fn();
    render(<Card onSend={onSend} />);
    const send = screen.getByRole("button", { name: /Send test email/ });
    expect(send).toBeEnabled();

    await userEvent.click(send);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the address to send the test to.");

    await userEvent.type(screen.getByLabelText("Send a test email to"), "not-an-address");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument(); // typing clears it
    await userEvent.click(send);
    expect(screen.getByRole("alert")).toHaveTextContent("doesn't look like an email address");
    expect(onSend).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText("Send a test email to"), "@example.com");
    await userEvent.click(send);
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("previews the picked email, in a frame that can't run scripts", async () => {
    render(<Card onSend={vi.fn()} />);
    expect(screen.getByTitle("Preview of Test message")).toHaveAttribute("srcdoc", "<p>It works</p>");

    await userEvent.click(screen.getByRole("radio", { name: "Reset password" }));

    const frame = screen.getByTitle("Preview of Reset password");
    expect(frame).toHaveAttribute("srcdoc", "<p>Reset</p>");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-scripts");
    expect(screen.getByText("[Test] Reset")).toBeInTheDocument();
    expect(screen.getByText("When asked.")).toBeInTheDocument();
  });

  it("says which message the answer is about, and lets the next one go while that is followed", () => {
    const props = { samples: SAMPLES, sample: SAMPLES[1], onSampleChange: vi.fn(), onToChange: vi.fn(), onSend: vi.fn() };
    render(
      <EmailCheckCard
        {...props}
        to="next@example.com"
        sent={{ to: "first@example.com", name: "Test message" }}
        result={{ provider: "brevo", accepted: true, messageId: "<1>", error: null }}
        watching
      />,
    );
    expect(screen.getByText("Test message → first@example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Send test email/ })).toBeEnabled();
  });
});
