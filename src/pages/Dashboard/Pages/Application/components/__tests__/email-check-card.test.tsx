import "@testing-library/jest-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { EmailCheckCard } from "../email-check-card";

const Card = ({ onSend }: { onSend: () => void }) => {
  const [to, setTo] = useState("");
  return <EmailCheckCard to={to} onToChange={setTo} onSend={onSend} />;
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
});
