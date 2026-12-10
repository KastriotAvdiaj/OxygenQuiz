import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { AiGrounding } from "../../../api/generate-ai-quiz";
import { SourceNote } from "../components/source-note";

/**
 * The line above a generated quiz that says what it was written from
 * (docs/quiz/ai-quiz-generation-flow.md §2e, §2f). Each link is also the article's attribution,
 * so "every article is named and linked" is a licence requirement, not decoration.
 */
const article = (title: string) => ({
  provider: "wikipedia",
  title,
  url: `https://en.wikipedia.org/wiki/${title.replace(/ /g, "_")}`,
});

const grounded = (source: Partial<NonNullable<AiGrounding["source"]>>): AiGrounding => ({
  status: "Grounded",
  language: "English",
  source: { provider: "wikipedia", title: "Photosynthesis", url: null, text: "…", language: "English", ...source },
});

/** The note's words, as one string. No jest-dom matchers in this project, so read the text. */
const noteText = () => screen.getByRole("status").textContent ?? "";

describe("SourceNote", () => {
  afterEach(cleanup);

  it("names and links the one article a quiz was written from", () => {
    render(<SourceNote grounding={grounded(article("Photosynthesis"))} />);

    expect(noteText()).toContain("Written from the Wikipedia article Photosynthesis");
    expect(screen.getByRole("link", { name: "Photosynthesis" }).getAttribute("href")).toBe(
      "https://en.wikipedia.org/wiki/Photosynthesis",
    );
  });

  it("names and links every article of a broad topic, not the topic", () => {
    const parts = ["Solar System", "French Revolution", "Amazon River"].map(article);
    render(<SourceNote grounding={grounded({ title: "General Knowledge", url: null, parts })} />);

    expect(noteText()).toContain(
      "Written from 3 Wikipedia articles: Solar System, French Revolution, Amazon River",
    );
    // The topic is not an article, so it is neither named as one nor linked.
    expect(noteText()).not.toContain("General Knowledge");
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(
      parts.map((part) => part.url),
    );
  });

  it("shows an article with no address as plain text", () => {
    const parts = [article("Solar System"), { provider: "wikipedia", title: "Amazon River", url: null }];
    render(<SourceNote grounding={grounded({ title: "General Knowledge", parts })} />);

    expect(noteText()).toContain("Solar System, Amazon River");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("says when a broad topic found too few articles and was written from memory", () => {
    render(<SourceNote grounding={{ status: "Ungrounded", language: "Albanian", reason: "too-few-articles" }} />);

    expect(noteText()).toContain("too few articles were found for a topic this wide");
  });

  // ── Table facts (docs/quiz/table-facts.md) ─────────────────────────────────────────────

  const finals = {
    provider: "wikipedia",
    title: "List of FIFA World Cup finals",
    url: "https://en.wikipedia.org/wiki/List_of_FIFA_World_Cup_finals",
    licence: "CC BY-SA 4.0",
    facts: 20,
  };

  it("names and links the list a quiz written from its entries alone drew on", () => {
    render(
      <SourceNote
        grounding={grounded({ provider: "facts", title: "World Cup finals", url: finals.url, factCount: 20, factSources: [finals] })}
      />,
    );

    expect(noteText()).toContain("Written from 20 entries of the Wikipedia list List of FIFA World Cup finals");
    expect(noteText()).toContain("No article fitted this topic");
    // The list's link is its attribution.
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([finals.url]);
  });

  it("names the list after the article when its entries were read beside it", () => {
    render(<SourceNote grounding={grounded({ ...article("FIFA World Cup"), factCount: 12, factSources: [finals] })} />);

    expect(noteText()).toContain("Written from the Wikipedia article FIFA World Cup, and 12 entries from List of FIFA World Cup finals");
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "https://en.wikipedia.org/wiki/FIFA_World_Cup",
      finals.url,
    ]);
  });

  it("renders nothing when grounding is off", () => {
    const { container } = render(<SourceNote grounding={null} />);

    expect(container.innerHTML).toBe("");
  });
});
