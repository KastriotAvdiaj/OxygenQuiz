import type { Meta, StoryObj } from "@storybook/react";

import { SourceNote } from "./source-note";

/**
 * Where a grounded quiz came from — shown above the quiz overview with the other review notices
 * (the import report, the picture notice), in the same shape. Renders nothing with grounding off.
 *
 * In place: `Dashboard/Quiz/AiQuizWizardView` → `ReviewGrounded`, `ReviewFromMemoryWikipediaDown`.
 */
const meta = {
  title: "Dashboard/Quiz/AI/SourceNote",
  component: SourceNote,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <div className="mx-auto w-full max-w-3xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SourceNote>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Grounded: the article is named and linked — also its CC BY-SA attribution. */
export const Grounded: Story = {
  args: {
    grounding: {
      status: "Grounded",
      language: "Albanian",
      source: {
        provider: "wikipedia",
        title: "Kuzhina shqiptare",
        url: "https://sq.wikipedia.org/wiki/Kuzhina_shqiptare",
        text: "…",
        language: "Albanian",
      },
    },
  },
};

/** A broad topic, read from several articles: each one is named and linked. */
export const GroundedOnSeveralArticles: Story = {
  args: {
    grounding: {
      status: "Grounded",
      language: "English",
      source: {
        provider: "wikipedia",
        title: "General Knowledge",
        url: null,
        text: "…",
        language: "English",
        parts: [
          "Solar System",
          "French Revolution",
          "Photosynthesis",
          "Amazon River",
          "Leonardo da Vinci",
          "Human heart",
          "Olympic Games",
          "Printing press",
        ].map((title) => ({
          provider: "wikipedia",
          title,
          url: `https://en.wikipedia.org/wiki/${title.replace(/ /g, "_")}`,
        })),
      },
    },
  },
};

/** A broad topic whose subtopics found too few articles: written from memory, and said. */
export const FromMemoryTooFewArticles: Story = {
  args: { grounding: { status: "Ungrounded", language: "Albanian", reason: "too-few-articles" } },
};

/** A Wikipedia article with Wikidata's facts about its subject below it: the note counts them. */
export const GroundedWithWikidataFacts: Story = {
  args: {
    grounding: {
      status: "Grounded",
      language: "Albanian",
      source: {
        provider: "wikipedia",
        title: "Shqipëria",
        url: "https://sq.wikipedia.org/wiki/Shqip%C3%ABria",
        text: "…",
        language: "Albanian",
        wikidataFacts: 8,
      },
    },
  },
};

/** A long title on a phone wraps rather than overflowing the box. */
export const GroundedLongTitleOnMobile: Story = {
  args: {
    grounding: {
      status: "Grounded",
      language: "English",
      source: {
        provider: "wikipedia",
        title: "Balkans campaign (World War II)",
        url: "https://en.wikipedia.org/wiki/Balkans_campaign_(World_War_II)",
        text: "…",
        language: "English",
      },
    },
  },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

/** Written from a Microsoft Learn page — a "page", not an "article", and linked the same way. */
export const GroundedOnMicrosoftLearn: Story = {
  args: {
    grounding: {
      status: "Grounded",
      language: "English",
      source: {
        provider: "microsoft-learn",
        title: "What is Azure Functions?",
        url: "https://learn.microsoft.com/azure/azure-functions/functions-overview",
        text: "…",
        language: "English",
      },
    },
  },
};

/** A quiz from a fact pack: no model, so the note says what to check — the wording, not the facts. */
export const GroundedOnWikidata: Story = {
  args: {
    grounding: {
      status: "Grounded",
      language: "Albanian",
      source: {
        provider: "wikidata",
        title: "Kryeqytetet e Evropës",
        url: "https://query.wikidata.org/#SELECT%20%3Fitem",
        text: "…",
        language: "Albanian",
      },
    },
  },
};

const finalsPack = {
  slug: "world-cup-finals",
  title: "World Cup finals",
  url: "https://github.com/openfootball/worldcup.json",
  source: "openfootball",
  licence: "CC0 1.0 (public domain)",
  facts: 14,
};

/**
 * No article fitted, and the topic reached fact packs (docs/quiz/fact-grounding.md): written from
 * checked facts alone, each pack named and linked to its dataset or query.
 */
export const GroundedOnFactPacks: Story = {
  args: {
    grounding: {
      status: "Grounded",
      language: "English",
      source: {
        provider: "factpacks",
        title: "World Cup finals",
        url: finalsPack.url,
        text: "…",
        language: "English",
        factPackFacts: 26,
        factPacks: [
          finalsPack,
          {
            slug: "premier-league-champions",
            title: "Premier League champions",
            url: "https://query.wikidata.org/#SELECT%20%3Fitem",
            source: "wikidata",
            licence: "CC0 1.0 (Wikidata)",
            facts: 12,
          },
        ],
      },
    },
  },
};

/** An article with fact-pack facts after it: the article's line names the packs too. */
export const GroundedWithFactPacks: Story = {
  args: {
    grounding: {
      status: "Grounded",
      language: "English",
      source: {
        provider: "wikipedia",
        title: "FIFA World Cup",
        url: "https://en.wikipedia.org/wiki/FIFA_World_Cup",
        text: "…",
        language: "English",
        factPackFacts: 14,
        factPacks: [finalsPack],
      },
    },
  },
};

/** Wikipedia was down and the author went ahead: the one amber notice. */
export const FromMemoryWikipediaDown: Story = {
  args: {
    grounding: { status: "Ungrounded", language: "Albanian", reason: "unavailable", unreachable: ["wikipedia"] },
  },
};

/** The same, when Microsoft Learn was the one down — the notice names it. */
export const FromMemoryMicrosoftLearnDown: Story = {
  args: {
    grounding: { status: "Ungrounded", language: "English", reason: "unavailable", unreachable: ["microsoft-learn"] },
  },
};

/** The author answered "none of these". */
export const FromMemoryDeclined: Story = {
  args: { grounding: { status: "Ungrounded", language: "English", reason: "declined" } },
};

/** No article matched the topic well enough, or the only match was a stub. */
export const FromMemoryNoArticle: Story = {
  args: { grounding: { status: "Ungrounded", language: "Albanian", reason: "not-found" } },
};

/** Grounding switched off: nothing at all. */
export const GroundingOff: Story = {
  args: { grounding: null },
};
