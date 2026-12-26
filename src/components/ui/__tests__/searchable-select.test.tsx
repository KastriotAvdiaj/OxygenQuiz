import "@testing-library/jest-dom";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { SearchableSelect } from "../searchable-select";

const CATEGORIES = [
  { value: "all", label: "All Categories" },
  { value: "1", label: "Science" },
  { value: "2", label: "History" },
  { value: "3", label: "Geography" },
  { value: "4", label: "Mythology & Folklore" },
  { value: "5", label: "Économie" },
];

function Harness({ initial = "all" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <SearchableSelect options={CATEGORIES} value={value} onValueChange={setValue} aria-label="Category" />
      <output>{value}</output>
    </>
  );
}

const trigger = () => screen.getByRole("combobox", { name: "Category" });
const search = () => screen.getByPlaceholderText("Search…");

describe("SearchableSelect", () => {
  // jsdom has no layout; the list keeps its active row in view with this.
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("shows the chosen option and opens on a search field with every option", async () => {
    const user = userEvent.setup();
    render(<Harness initial="2" />);
    expect(trigger()).toHaveTextContent("History");

    await user.click(trigger());
    expect(search()).toHaveFocus();
    expect(screen.getAllByRole("option")).toHaveLength(CATEGORIES.length);
    expect(screen.getByRole("option", { name: "History" })).toHaveAttribute("aria-selected", "true");
  });

  it("narrows the list as you type, ignoring case and accents, and Enter picks the first match", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(trigger());

    await user.type(search(), "GEO");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Geography"]);
    await user.keyboard("{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("3");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await user.click(trigger());
    await user.type(search(), "econ");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Économie"]);
  });

  it("moves with the arrow keys from the chosen option", async () => {
    const user = userEvent.setup();
    render(<Harness initial="1" />);
    await user.click(trigger());

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("2");
  });

  it("says when nothing matches, and picks on a click", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(trigger());

    await user.type(search(), "zzz");
    expect(screen.getByText("Nothing matches")).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("all");

    await user.clear(search());
    await user.click(screen.getByRole("option", { name: "Mythology & Folklore" }));
    expect(screen.getByRole("status")).toHaveTextContent("4");
    expect(trigger()).toHaveTextContent("Mythology & Folklore");
  });

  // Lost once: the categories had it as a Select, and not when they became searchable (2026-12-26).
  it("steps one row at a time while the pointer rests on the bottom chevron, and stops when it leaves", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(trigger());
    const list = screen.getByRole("listbox");
    Object.defineProperties(list, { scrollHeight: { value: 600 }, clientHeight: { value: 200 } });
    const scrollBy = vi.fn();
    list.scrollBy = scrollBy as never;
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const down = list.querySelector('[data-edge="down"]')!;

    vi.useFakeTimers();
    fireEvent.pointerMove(down);
    expect(scrollBy).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(1000));
    expect(scrollBy).toHaveBeenCalledTimes(3);
    fireEvent.pointerLeave(down);
    act(() => void vi.advanceTimersByTime(2000));
    expect(scrollBy).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
