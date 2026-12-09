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

  // ── Fact packs (docs/quiz/fact-grounding.md) ───────────────────────────────────────────────

  const finals = {
    slug: "world-cup-finals",
    title: "World Cup finals",
    url: "https://github.com/openfootball/worldcup.json",
    source: "openfootball",
    licence: "CC0 1.0 (public domain)",
    facts: 12,
  };

  it("names and links every pack a quiz written from facts alone drew on", () => {
    const leagues = { ...finals, slug: "premier-league-champions", title: "Premier League champions", url: null, source: "wikidata" };
    render(
      <SourceNote
        grounding={grounded({ provider: "factpacks", title: "Football", url: null, factPackFacts: 20, factPacks: [finals, leagues] })}
      />,
    );

    expect(noteText()).toContain("Written from 20 checked facts: World Cup finals, Premier League champions");
    expect(noteText()).toContain("No article fitted this topic");
    // A pack's link is its attribution; one with no address is plain text.
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([finals.url]);
    // "Football" is the author's topic, not a source.
    expect(noteText()).not.toContain("Football");
  });

  it("names the packs after the article when facts were read beside it", () => {
    render(<SourceNote grounding={grounded({ ...article("FIFA World Cup"), factPackFacts: 12, factPacks: [finals] })} />);

    expect(noteText()).toContain("Written from the Wikipedia article FIFA World Cup, and 12 checked facts from World Cup finals");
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
