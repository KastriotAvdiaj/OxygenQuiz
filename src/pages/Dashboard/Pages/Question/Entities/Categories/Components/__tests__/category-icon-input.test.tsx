import "@testing-library/jest-dom";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CategoryIconInput } from "../category-icon-input";

const onChange = vi.fn();
const Harness = ({ initial = null }: { initial?: string | null }) => {
  const [icon, setIcon] = useState(initial);
  return (
    <CategoryIconInput
      value={icon}
      categoryName="Trips"
      onChange={(next) => {
        onChange(next);
        setIcon(next);
      }}
    />
  );
};

describe("CategoryIconInput", () => {
  it("starts on Automatic, takes a pick by its name, and goes back", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const automatic = screen.getByRole("radio", { name: "Automatic" });
    expect(automatic).toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Plane" }));
    expect(onChange).toHaveBeenLastCalledWith("plane");
    expect(screen.getByRole("radio", { name: "Plane" })).toBeChecked();
    expect(automatic).not.toBeChecked();

    await user.click(automatic);
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("shows a saved pick, and Automatic for a key it doesn't know", () => {
    const { unmount } = render(<Harness initial="plane" />);
    expect(screen.getByRole("radio", { name: "Plane" })).toBeChecked();
    unmount();
    render(<Harness initial="gone" />);
    expect(screen.getByRole("radio", { name: "Automatic" })).toBeChecked();
  });
});
