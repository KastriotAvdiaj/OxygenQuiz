import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CatalogueFilterBar, CatalogueResultsBar } from "../catalogue-filter-bar";

const CATEGORIES = [
  { id: 1, name: "Geography" },
  { id: 2, name: "Gjeografí shqiptare" },
  { id: 3, name: "History" },
] as never;

const onToggle = vi.fn();

const Bar = ({ categoryIds = [] as number[] }) => {
  const [query, setQuery] = useState("");
  return (
    <CatalogueFilterBar
      searchQuery={query}
      onSearchChange={setQuery}
      categories={CATEGORIES}
      difficulties={[]}
      languages={[]}
      selections={{ categoryIds, difficultyIds: [], languageIds: [] }}
      onToggle={onToggle}
      onSetFacet={vi.fn()}
      onClearCategories={vi.fn()}
      showCategoryMenu={false}
      boardsAvailable={false}
      formatFilter="all"
      onFormatChange={vi.fn()}
      sortBy="variety"
      onSortChange={vi.fn()}
      resultCount={3}
      panelFilterCount={0}
    />
  );
};

const search = () => screen.getByRole("combobox", { name: "Search quizzes and categories" }) as HTMLInputElement;
const type = (value: string) => {
  fireEvent.focus(search());
  fireEvent.change(search(), { target: { value } });
};
const options = () => screen.queryAllByRole("option").map((o) => o.textContent);

describe("the catalogue's one search", () => {
  it("offers the categories whose names match, accents ignored", () => {
    render(<Bar />);
    type("geografi");
    expect(options()).toEqual([]);
    type("gjeografi");
    expect(options()).toEqual(["Gjeografí shqiptare"]);
  });

  it("turns a picked suggestion into the category filter and drops the text", () => {
    onToggle.mockClear();
    render(<Bar />);
    type("geo");
    fireEvent.click(screen.getByRole("option", { name: "Geography" }));
    expect(onToggle).toHaveBeenCalledWith("categoryIds", 1);
    // Left in, "geo" would also have to be in the title of every Geography quiz.
    expect(search().value).toBe("");
  });

  it("never picks a category on Enter alone, only after an arrow", () => {
    onToggle.mockClear();
    render(<Bar />);
    type("hist");
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(onToggle).not.toHaveBeenCalled();
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(onToggle).toHaveBeenCalledWith("categoryIds", 3);
  });

  it("doesn't offer a category that is already chosen — picking it would take it off", () => {
    render(<Bar categoryIds={[1]} />);
    type("geogr");
    expect(options()).toEqual([]);
  });
});

describe("the results bar", () => {
  it("shows the starting English as a removable filter, without offering to clear all", () => {
    const onClear = vi.fn();
    render(
      <CatalogueResultsBar
        resultCount={31}
        chips={[{ key: "languageIds-1", label: "English", onClear }]}
        sortBy="variety"
        onSortChange={vi.fn()}
      />
    );
    expect(screen.getByRole("status").textContent).toBe("31 quizzes");
    expect(screen.queryByRole("button", { name: "Clear all" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove filter English" }));
    expect(onClear).toHaveBeenCalled();
  });
});
