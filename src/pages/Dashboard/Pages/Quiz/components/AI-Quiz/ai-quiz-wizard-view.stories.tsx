import type { ReactNode } from "react";
import type { Decorator, Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, within, waitFor } from "@storybook/test";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { QuestionType } from "@/types/question-types";

import { AiGenerateError } from "../../api/generate-ai-quiz";
import {
  SOURCE_MATERIAL,
  categories,
  languages,
  parse,
} from "./__fixtures__/ai-quiz.fixtures";
import { AiQuizWizardView } from "./ai-quiz-wizard-view";
import { ImageIcon } from "lucide-react";
import { describeSource } from "./components/source-description";
import { SourceDetail, SourceNote } from "./components/source-note";
import { ReviewChips } from "./components/review-chips";
import { RecentGenerations } from "./components/recent-generations";
import { PictureDetail } from "./components/auto-images";
import { describePictures } from "./components/picture-description";
import type { ParseResult } from "./parse-ai-output";
import { AI_QUESTION_LIMITS, DEFAULT_QUESTION_COUNT } from "./prompt";

/**
 * The AI quiz wizard, end to end, with no backend and no LLM.
 *
 * `AiQuizWizardView` is presentational (the container `ai-quiz-wizard.tsx` owns the
 * queries, the generate call, the clipboard and the parse), so every state below is
 * reachable from plain args — including the generation failures catalogued in
 * docs/quiz/ai-quiz-generation-flow.md §5 and the parse failures in
 * docs/quiz/ai-quiz-architecture.md §6, both of which are otherwise awkward to reproduce
 * because they need a *specific* bad reply or a provider outage.
 *
 * The parse-result stories call the **real `parseAiOutput`** on fixture replies rather
 * than hand-writing a `ParseResult`. A hand-written result would keep rendering happily
 * after a parser regression; this way a change in what the parser drops, clamps or falls
 * back on shows up visually here.
 */

// ── Fixtures ───────────────────────────────────────────────────────────────────────────
// Lookups, the source-material sample and the `parse` helper are shared with the own-AI
// page's stories (`__fixtures__/ai-quiz.fixtures.ts`), because both paths render the same
// entities and the same parser. What stays here are the replies only this path shows.

// ── Fixture LLM replies ────────────────────────────────────────────────────────────────

const GOOD_REPLY = JSON.stringify({
  title: "The Water Cycle",
  category: "Science",
  language: "English",
  questions: [
    {
      type: QuestionType.MultipleChoice,
      text: "Which process turns water vapour back into liquid?",
      difficulty: "Easy",
      pointSystem: "Standard",
      timeLimitInSeconds: 20,
      answerOptions: [
        { text: "Condensation", isCorrect: true },
        { text: "Evaporation", isCorrect: false },
        { text: "Precipitation", isCorrect: false },
        { text: "Infiltration", isCorrect: false },
      ],
      allowMultipleSelections: false,
    },
    {
      type: QuestionType.TrueFalse,
      text: "Groundwater can return water to the sea.",
      difficulty: "Medium",
      pointSystem: "Standard",
      timeLimitInSeconds: 15,
      correctAnswer: true,
    },
    {
      type: QuestionType.TypeTheAnswer,
      text: "What is the name for water falling from clouds?",
      difficulty: "Hard",
      pointSystem: "Double",
      timeLimitInSeconds: 30,
      correctAnswer: "Precipitation",
      acceptableAnswers: ["rain", "rainfall"],
      isCaseSensitive: false,
    },
  ],
});

/** Real models wrap JSON in prose and code fences; `extractJson` is expected to cope. */
const FENCED_REPLY = `Sure! Here's a quiz based on your material:

\`\`\`json
${GOOD_REPLY}
\`\`\`

Let me know if you'd like more questions!`;

/** Two usable questions, three the parser must drop for different reasons. */
const PARTIALLY_INVALID_REPLY = JSON.stringify({
  questions: [
    {
      type: QuestionType.MultipleChoice,
      text: "Which process turns water vapour back into liquid?",
      difficulty: "Easy",
      answerOptions: [
        { text: "Condensation", isCorrect: true },
        { text: "Evaporation", isCorrect: false },
      ],
    },
    {
      // Dropped: only one option.
      type: QuestionType.MultipleChoice,
      text: "Where does most evaporation happen?",
      difficulty: "Easy",
      answerOptions: [{ text: "The oceans", isCorrect: true }],
    },
    {
      // Dropped: nothing marked correct.
      type: QuestionType.MultipleChoice,
      text: "Which of these is part of the water cycle, and by the way this question text is long enough to be truncated in the summary list?",
      difficulty: "Medium",
      answerOptions: [
        { text: "Condensation", isCorrect: false },
        { text: "Sublimation", isCorrect: false },
      ],
    },
    {
      // Dropped: TrueFalse needs a boolean.
      type: QuestionType.TrueFalse,
      text: "Water evaporates from lakes.",
      difficulty: "Easy",
      correctAnswer: "yes",
    },
    {
      type: QuestionType.TrueFalse,
      text: "Clouds form by condensation.",
      difficulty: "Medium",
      correctAnswer: true,
    },
  ],
});

/** Difficulties the model invented, plus a point system and time limit out of bounds. */
const UNKNOWN_DIFFICULTY_REPLY = JSON.stringify({
  questions: [
    {
      type: QuestionType.TrueFalse,
      text: "Rivers carry water back to the sea.",
      difficulty: "Fiendish",
      pointSystem: "Legendary",
      timeLimitInSeconds: 9000,
      correctAnswer: true,
    },
    {
      type: QuestionType.TrueFalse,
      text: "Water vapour is a gas.",
      difficulty: "trivial",
      correctAnswer: true,
    },
    {
      type: QuestionType.TrueFalse,
      text: "Precipitation includes snow.",
      difficulty: "Easy",
      correctAnswer: true,
    },
  ],
});

/**
 * Stand-in for the real prefilled builder, which owns mutations and its own context
 * provider (that's why it's a slot prop, not part of the view). Listing what the parser
 * produced makes these stories a readable check on the handoff payload.
 */
/**
 * `notices` stands in for the builder's `reviewNotices` slot, where the real overview shows the
 * import report and the grounding note above the questions (use-ai-quiz-draft.tsx).
 */
const BuilderStandIn = ({ result, notices }: { result: ParseResult; notices?: ReactNode }) => (
  <div className="flex flex-col gap-3">
    {notices}
    <div className="mx-auto w-full max-w-[1600px] rounded-xl border-2 border-dashed border-border p-5">
    <p className="text-sm font-semibold">
      [ builderSlot ] — CreateQuizForm renders here, prefilled and in aiImportMode
    </p>
    <ol className="mt-3 space-y-1.5 text-xs text-muted-foreground list-decimal pl-5">
      {result.questions.map(({ question, settings }) => (
        <li key={question.id}>
          <span className="font-medium text-foreground">{question.text}</span>
          {" — "}
          {question.type} · difficulty #{question.difficultyId} · {settings.pointSystem} ·{" "}
          {settings.timeLimitInSeconds}s · {question.visibility}
        </li>
      ))}
    </ol>
    </div>
  </div>
);

/** Matches `Ai:DefaultDailyQuota` — two a day, and the wizard says so before you spend one. */
const quotaAvailable = {
  enabled: true,
  limit: 2,
  used: 0,
  remaining: 2,
  resetsAt: "2026-08-10T00:00:00Z",
  model: "deepseek-v4-flash",
  sourceModeEnabled: true,
};

// ── Meta ───────────────────────────────────────────────────────────────────────────────

/**
 * Two decorators, both required:
 *
 * - **MemoryRouter** — the header's Back control and the blocked-state "use your own AI"
 *   link navigate with react-router and throw outside a router.
 * - **QueryClientProvider** — the view itself is hook-free, but the three entity selects
 *   consult `useCanSelectUnspecifiedLookup` → `useUser` (React Query) to decide whether to
 *   offer the seeded "Unspecified" lookup. Without a client they throw. The fixtures
 *   contain no "Unspecified" row, so the resolved role doesn't change what renders;
 *   `retry: false` just keeps a doomed /Authentication/me call from retrying in a loop.
 *   This is the "component genuinely needs a context provider" case in
 *   docs/development/storybook.md §6.
 */
const meta = {
  title: "Dashboard/Quiz/AiQuizWizardView",
  component: AiQuizWizardView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false, enabled: false } },
      });
      return (
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <Story />
          </MemoryRouter>
        </QueryClientProvider>
      );
    },
  ],
  args: {
    categories,
    languages,
    isLoadingEntities: false,
    quizzesPath: "/dashboard/quizzes",
    ownAiPath: "/dashboard/quizzes/create-quiz/ai/own",
    mode: "Topic",
    topic: "",
    sourceData: "",
    questionCount: DEFAULT_QUESTION_COUNT,
    // Mirrors the container's initial state: multiple choice only.
    allowedTypes: [QuestionType.MultipleChoice],
    extraInstructions: "",
    isGenerating: false,
    generateError: null,
    quota: quotaAvailable,
    needsConfirmation: false,
    effectiveCategoryId: null,
    effectiveLanguageId: null,
    suggestedCategoryName: null,
    suggestedLanguageName: null,
    parseResult: null,
    onTopicChange: fn(),
    onSourceDataChange: fn(),
    onUploadFile: fn(),
    onAnswerSource: fn(),
    onDismissSourceChoice: fn(),
    onCategoryIdChange: fn(),
    onLanguageIdChange: fn(),
    onQuestionCountChange: fn(),
    onToggleType: fn(),
    onExtraInstructionsChange: fn(),
    difficultyLevels: [
      { id: 1, label: "Easy" },
      { id: 2, label: "Medium" },
      { id: 3, label: "Hard" },
    ],
    difficultyId: 2,
    onDifficultyChange: fn(),
    onGenerate: fn(),
    onStartOver: fn(),
  },
} satisfies Meta<typeof AiQuizWizardView>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The one box ────────────────────────────────────────────────────────────────────────

/** Where the wizard opens: a topic, a Generate button, everything else folded away. */
export const Empty: Story = {};

/** Generate lights up as soon as there's a topic — no other field is required. */
export const TopicEntered: Story = {
  args: { topic: "The French Revolution" },
};

const hoursAgo = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString();

/**
 * The week's generations under the form — the way back to one whose notification was deleted
 * or whose draft was discarded. One was never opened, one came from material, and there are
 * more than five, so "Show all" is there.
 */
export const WithRecentGenerations: Story = {
  args: {
    recentGenerations: (
      <RecentGenerations
        onOpen={fn()}
        generations={[
          { id: "1", topic: "The French Revolution", createdAt: hoursAgo(0.2), opened: false },
          { id: "2", topic: "Volcanoes of Iceland", createdAt: hoursAgo(5), opened: true },
          { id: "3", topic: null, createdAt: hoursAgo(26), opened: true },
          { id: "4", topic: "World Cup finals", createdAt: hoursAgo(50), opened: true },
          { id: "5", topic: "Photosynthesis", createdAt: hoursAgo(75), opened: true },
          { id: "6", topic: "Roman emperors", createdAt: hoursAgo(120), opened: true },
        ]}
      />
    ),
  },
};

/**
 * This site has no difficulty levels or languages — a fresh database before ADR 0052, or an admin
 * who removed them. Generate is blocked and says which, with the way to add them, instead of
 * sending a request the server refuses (production, 2026-12-12).
 */
export const NoCatalogue: Story = {
  args: {
    topic: "Pixar films",
    missingLookups: ["difficulty levels", "languages"],
    lookupsPath: "/dashboard/difficulties",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: /Generate quiz/ })).toBeDisabled();
    await expect(
      canvas.getByText("This site has no difficulty levels and languages yet", { exact: false }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Add them in the dashboard" })).toBeInTheDocument();
  },
};

/** The same for a Teacher, who can't add them: told who can. */
export const NoCatalogueForATeacher: Story = {
  args: { topic: "Pixar films", missingLookups: ["difficulty levels"] },
};

/**
 * Every optional field filled in. There is no drawer to open any more — the details form is
 * part of the screen — so this story is just the filled state of the page, and the old
 * `AdvancedDrawerOpen` twin that clicked the trigger went with the drawer.
 *
 * Fewer fields than it once had: title, description and the Classification group left the
 * wizard entirely, because the builder on the next screen owns all five. See
 * `AdvancedOptions`.
 */
export const AdvancedOverridden: Story = {
  args: {
    topic: "The French Revolution",
    questionCount: AI_QUESTION_LIMITS.maxGeneratedQuestions,
    // Two of the three types, so a ticked row sits next to an unticked one.
    allowedTypes: [QuestionType.MultipleChoice, QuestionType.TrueFalse],
    extraInstructions: "Focus on dates, exam style.",
  },
};

/** Deselecting every type blocks generation — the prompt needs at least one. */
export const NoTypesSelected: Story = {
  args: { topic: "The French Revolution", allowedTypes: [] },
};

/**
 * The wait. `isGenerating` raises `GeneratingOverlay` over the whole screen — the steps the
 * server has reported so far, and a blurred form behind it.
 *
 * What is *not* behind it is the result. The review screen used to mount as soon as the
 * payload parsed, which was while this was still saying the model was writing; it now
 * waits for the overlay to start leaving (`resultsMayShow`) and enters on its own.
 *
 * This story is where you check the form is still legible through the blur.
 */
export const Generating: Story = {
  args: {
    topic: "The French Revolution",
    isGenerating: true,
    generationStage: "Writing",
    onKeepBrowsing: fn(),
  },
};

/**
 * Leaving is offered, not blocked. The generation is a job on the server, so *Keep browsing*
 * just goes — there is no "are you sure" in the doorway any more, and no state in which a
 * navigation is held with nothing on screen to release it.
 */
export const KeepBrowsingWhileGenerating: Story = {
  args: {
    topic: "The French Revolution",
    isGenerating: true,
    generationStage: "FindingSources",
    onKeepBrowsing: fn(),
  },
  play: async ({ args }) => {
    // The card is a fixed layer, so it is looked up on the document.
    const body = within(document.body);
    // Generate acknowledges the click for a beat (START_BEAT_MS) before the card comes up.
    await userEvent.click(await body.findByRole("button", { name: /keep browsing/i }, { timeout: 4000 }));
    await expect(args.onKeepBrowsing).toHaveBeenCalledTimes(1);
    await expect(body.getByText(/send you a notification/i)).toBeInTheDocument();
  },
};

/**
 * Generate stays clickable on an empty form — pressing it explains what's missing instead of
 * greying out and leaving the user to guess.
 *
 * A `play` function rather than an arg, because the "has the user tried yet?" flag is local
 * to the view: it's transient feedback, and lifting it to the container so a story could set
 * it would put a validation blush in the wizard's state.
 */
export const ValidationOnEmptyTopic: Story = {
  args: { topic: "" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /generate/i }));
  },
};

/** Same, for the other mode: source material needs more than a stray sentence. */
export const ValidationOnShortSource: Story = {
  args: { mode: "Source", sourceData: "Too short." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /generate/i }));
  },
};

// ── Source mode ────────────────────────────────────────────────────────────────────────
//
// `/ai/material`: paste, or upload a PDF, Word or text file that the server reads into the
// box. Open only when the server's vendor entry allows it (`sourceModeEnabled`); see
// docs/quiz/ai-quiz-generation-flow.md, "Source mode".

export const SourceModeEmpty: Story = {
  args: { mode: "Source" },
};

export const SourceModeReady: Story = {
  args: { mode: "Source", sourceData: SOURCE_MATERIAL },
};

/** At the 40,000-character limit: the box stops taking input and the counter turns amber. */
export const SourceModeAtLimit: Story = {
  args: {
    mode: "Source",
    sourceData: SOURCE_MATERIAL.repeat(
      Math.ceil(AI_QUESTION_LIMITS.maxSourceChars / SOURCE_MATERIAL.length) + 1,
    ).slice(0, AI_QUESTION_LIMITS.maxSourceChars),
  },
};

/** The server is reading an uploaded file; the box and Generate wait for it. */
export const SourceModeReadingFile: Story = {
  args: { mode: "Source", isReadingFile: true },
};

/** An upload read: its text is in the box, and the line under it says where from and in what language. */
export const SourceModeFromFile: Story = {
  args: {
    mode: "Source",
    sourceData: SOURCE_MATERIAL,
    sourceFile: { name: "photosynthesis-notes.pdf", language: "English", truncated: false },
  },
};

/** A file longer than the limit arrives already cut, and says so. */
export const SourceModeFileTruncated: Story = {
  args: {
    mode: "Source",
    sourceData: SOURCE_MATERIAL,
    sourceFile: { name: "biology-textbook.pdf", language: "English", truncated: true },
  },
};

/** A refused file leaves the box as it was; the message names the fix. */
export const SourceModeUploadRefused: Story = {
  args: {
    mode: "Source",
    uploadError:
      "We couldn't find any text in that PDF. If it's a scan, it holds pictures of text rather than text — paste the text instead.",
  },
};

/** Pasted material in another language: refused at Generate, before anything is spent. */
export const SourceModeUnsupportedLanguage: Story = {
  args: {
    mode: "Source",
    sourceData: SOURCE_MATERIAL,
    generateError: new AiGenerateError(
      "UnsupportedLanguage",
      "Your material needs to be in English or Albanian. The questions are written in the same language as the material.",
    ),
  },
};

/**
 * Reached by URL while the configured model isn't allowed to write from material. No upload,
 * Generate disabled, and the way out is the topic wizard — the own-AI page is topic-only.
 */
export const SourceModeClosed: Story = {
  args: {
    mode: "Source",
    quota: { ...quotaAvailable, sourceModeEnabled: false },
    topicPath: "/dashboard/quizzes/create-quiz/ai/topic",
  },
};

// ── Generation failures (docs/quiz/ai-quiz-generation-flow.md §5) ──────────────────────
// Each code is a different offer: retry, wait, verify, or fall back to copy-paste.

/** Transient. The panel says the allowance wasn't touched, because it wasn't. */
export const ErrorProviderUnavailable: Story = {
  args: {
    topic: "The French Revolution",
    generateError: new AiGenerateError(
      "ProviderUnavailable",
      "The quiz generator is unavailable right now. Please try again in a moment.",
    ),
  },
};

export const ErrorProviderTimeout: Story = {
  args: {
    topic: "The French Revolution",
    generateError: new AiGenerateError(
      "ProviderTimeout",
      "The quiz generator took too long to respond. Please try again.",
    ),
  },
};

/** Two unreadable replies in a row. Copy-paste is offered as the way through. */
export const ErrorModelOutputInvalid: Story = {
  args: {
    topic: "The French Revolution",
    generateError: new AiGenerateError(
      "ModelOutputInvalid",
      "The AI's reply couldn't be read. Try again, or copy the prompt into your own AI instead.",
    ),
  },
};

/** Staff (Admin / SuperAdmin) have no daily cap — but still show up in the cost ledger. */
export const QuotaUnlimitedForStaff: Story = {
  args: {
    topic: "The French Revolution",
    quota: {
      enabled: true,
      limit: null,
      used: 7,
      remaining: null,
      resetsAt: "2026-08-10T00:00:00Z",
      model: "deepseek-v4-flash",
      sourceModeEnabled: true,
    },
  },
};

/** One left: called out in amber, because running out mid-thought is the bad surprise. */
export const QuotaLastOne: Story = {
  args: {
    topic: "The French Revolution",
    quota: { ...quotaAvailable, used: 1, remaining: 1 },
  },
};

/** Terminal for today: the error panel explains it and the copy-paste path is promoted. */
export const ErrorQuotaExceeded: Story = {
  args: {
    topic: "The French Revolution",
    quota: { ...quotaAvailable, used: 2, remaining: 0 },
    generateError: new AiGenerateError(
      "QuotaExceeded",
      "You've used all 2 AI generations for today. You can still copy the prompt into your own AI, or try again tomorrow.",
      "2026-08-10T00:00:00Z",
    ),
  },
};

export const ErrorEmailNotVerified: Story = {
  args: {
    topic: "The French Revolution",
    generateError: new AiGenerateError(
      "EmailNotVerified",
      "Verify your email address to generate quizzes with AI.",
    ),
  },
};

/**
 * The kill switch, or a blown budget. No Generate button — and, since this state raises no
 * error and `QuotaNote` stays silent on it, the note explaining why plus a promoted
 * "Use your own AI instead" button are the whole content of that row.
 */
export const FeatureDisabled: Story = {
  args: {
    topic: "The French Revolution",
    quota: { ...quotaAvailable, enabled: false },
  },
};

// ── Grounding: written from a source article (docs/quiz/ai-quiz-generation-flow.md §2e) ──
//
// With `Ai:Source:Enabled`, a topic is looked up on Wikipedia — and, in English, Microsoft Learn —
// before the model writes. When
// the server can't decide something it asks — before any allowance is spent — and the card
// below takes the topic box's place. The candidates are real search results (2026-10-29).

/** "Python": both Wikipedias have it, so the language is asked. */
export const GroundingAsksLanguage: Story = {
  args: {
    topic: "Python",
    sourceChoice: { status: "NeedsLanguage", languages: ["English", "Albanian"] },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Albanian · shqip/ }));
    await expect(args.onAnswerSource).toHaveBeenCalledWith({ sourceLanguage: "Albanian" });
  },
};

/** "Mercury": a disambiguation page. Picking an article generates from it. */
export const GroundingAsksArticle: Story = {
  args: {
    topic: "Mercury",
    sourceChoice: {
      status: "NeedsArticle",
      language: "English",
      articles: [
        {
          title: "Mercury (planet)",
          words: 16170,
          url: "https://en.wikipedia.org/wiki/Mercury_(planet)",
          provider: "wikipedia",
          key: "Mercury (planet)",
        },
        {
          title: "Freddie Mercury",
          words: 17329,
          url: "https://en.wikipedia.org/wiki/Freddie_Mercury",
          provider: "wikipedia",
          key: "Freddie Mercury",
        },
        {
          title: "Mercury (element)",
          words: 13576,
          url: "https://en.wikipedia.org/wiki/Mercury_(element)",
          provider: "wikipedia",
          key: "Mercury (element)",
        },
      ],
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Mercury \(planet\)/ }));
    await expect(args.onAnswerSource).toHaveBeenCalledWith({
      sourceTitle: "Mercury (planet)",
      sourceProvider: "wikipedia",
    });
  },
};

/**
 * A Microsoft Learn page picked: what goes back is its address and its source, so the server
 * fetches that page from Learn — Learn titles aren't unique.
 */
export const GroundingAsksLearnPage: Story = {
  args: {
    topic: "New features in C# 12 and .NET 8",
    sourceChoice: {
      status: "NeedsArticle",
      language: "English",
      articles: [
        {
          title: "What's new in C# 12",
          words: 1410,
          url: "https://learn.microsoft.com/dotnet/csharp/whats-new/csharp-12",
          provider: "microsoft-learn",
          key: "https://learn.microsoft.com/dotnet/csharp/whats-new/csharp-12",
        },
        {
          title: "What's new in the .NET 8 runtime",
          words: 7172,
          url: "https://learn.microsoft.com/dotnet/core/whats-new/dotnet-8/runtime",
          provider: "microsoft-learn",
          key: "https://learn.microsoft.com/dotnet/core/whats-new/dotnet-8/runtime",
        },
      ],
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /What's new in C# 12/ }));
    await expect(args.onAnswerSource).toHaveBeenCalledWith({
      sourceTitle: "https://learn.microsoft.com/dotnet/csharp/whats-new/csharp-12",
      sourceProvider: "microsoft-learn",
    });
  },
};

/** "None of these" is always offered, and says what it costs. */
export const GroundingDeclined: Story = {
  args: GroundingAsksArticle.args,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /None of these/ }));
    await expect(args.onAnswerSource).toHaveBeenCalledWith({ sourceDeclined: true });
  },
};

/**
 * Wikipedia is down. Not a silent fallback: the author is told what writing from memory costs
 * and chooses — try again, or go ahead.
 */
export const GroundingWikipediaDown: Story = {
  args: {
    topic: "Rilindja Kombëtare",
    sourceChoice: { status: "SourceUnavailable", language: "Albanian", reason: "unavailable", unreachable: ["wikipedia"] },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Continue anyway/ }));
    await expect(args.onAnswerSource).toHaveBeenCalledWith({ sourceAcceptFromMemory: true });
  },
};

/** A topic that stops half-way. The AI asks what was meant, with finished topics to pick from. */
export const TopicNeedsFinishing: Story = {
  args: {
    topic: "The causes of the",
    onAnswerTopic: fn(),
    sourceChoice: {
      status: "NeedsTopic",
      language: "English",
      question: "The causes of what?",
      suggestions: ["The causes of the First World War", "The causes of the French Revolution"],
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "The causes of the First World War" }));
    await expect(args.onAnswerTopic).toHaveBeenCalledWith("The causes of the First World War");
  },
};

/** Nothing fits the topic: changing it is the main action, writing from memory the lesser one. */
export const GroundingFoundNothing: Story = {
  args: {
    topic: "My grandmother's village in 1960",
    sourceChoice: { status: "NoSource", language: "English", reason: "not-found" },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Write from memory/ }));
    await expect(args.onAnswerSource).toHaveBeenCalledWith({ sourceAcceptFromMemory: true });
  },
};

// ── Confirming what the AI couldn't match ──────────────────────────────────────────────

/**
 * The questions are fine; the model named a category we don't have. Rather than throw the
 * generation away, ask for the one missing field.
 */
export const NeedsCategoryConfirmation: Story = {
  args: {
    topic: "The French Revolution",
    needsConfirmation: true,
    suggestedCategoryName: "European History",
    // The model named a language we *do* have, so it resolved and is never asked about —
    // even though the user picked nothing by hand (`languageId` stays null). This story
    // used to set `languageId: 1` to get this render, which was the bug in miniature: the
    // only way to see the right card was to pretend the user had chosen.
    suggestedLanguageName: "English",
    effectiveLanguageId: 1,
  },
  // The card asks for what is *missing*, not for everything it wasn't handed by hand. The
  // language resolved, so it must not be asked for — and the user must certainly not be
  // told that English "isn't one of your languages" while English sits in the dropdown.
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("Select category")).toBeInTheDocument();
    await expect(canvas.queryByText("Select language")).not.toBeInTheDocument();
    await expect(
      canvas.queryByText(/isn't one of your languages/i),
    ).not.toBeInTheDocument();
  },
};

export const NeedsCategoryAndLanguageConfirmation: Story = {
  args: {
    topic: "Historia e Shqipërisë",
    needsConfirmation: true,
    suggestedCategoryName: "European History",
    suggestedLanguageName: "Shqip",
    effectiveCategoryId: null,
    effectiveLanguageId: null,
  },
};

// ── The review handoff ─────────────────────────────────────────────────────────────────

const goodResult = parse(GOOD_REPLY);
const fencedResult = parse(FENCED_REPLY);
const partialResult = parse(PARTIALLY_INVALID_REPLY);
const fallbackResult = parse(UNKNOWN_DIFFICULTY_REPLY);

/** The happy path. Topic mode, so the banner carries the fact-check nudge. */
export const ReviewHandoff: Story = {
  args: {
    topic: "The Water Cycle",
    parseResult: goodResult,
    builderSlot: <BuilderStandIn result={goodResult} />,
  },
};

/** Same questions from source material — no fact-check nudge, because there's a source. */
export const ReviewHandoffFromSource: Story = {
  args: {
    mode: "Source",
    sourceData: SOURCE_MATERIAL,
    parseResult: goodResult,
    builderSlot: <BuilderStandIn result={goodResult} />,
  },
};

/** The reply arrived wrapped in prose and code fences. */
export const ReviewHandoffFromFencedReply: Story = {
  args: {
    mode: "Source",
    sourceData: SOURCE_MATERIAL,
    parseResult: fencedResult,
    builderSlot: <BuilderStandIn result={fencedResult} />,
  },
};

/**
 * Partial success — the point of the summary banner. Bad questions are dropped with a
 * reason instead of sinking the import, and the user is told which ones.
 */
export const ReviewHandoffWithDroppedQuestions: Story = {
  args: {
    topic: "The Water Cycle",
    parseResult: partialResult,
    builderSlot: <BuilderStandIn result={partialResult} />,
  },
};

/**
 * The notice permanently dismissed. `Start over` survives as a slim row, which is the point:
 * a preference about a *notice* must not remove an *action*, and this is the only place that
 * control lives. The Sparkles button brings the notice back for this import, so the choice is
 * reversible without going near browser settings.
 *
 * Note what is NOT suppressed — compare `ReviewHandoffWithDroppedQuestions`, whose report comes
 * from `ImportNotices` and has no dismiss at all.
 */
export const ReviewHandoffWithNoticeDismissed: Story = {
  decorators: [
    (Story) => {
      try {
        localStorage.setItem("oxygenquiz:ai-import-notice:v1", "1");
      } catch {
        // Nothing to assert against if storage is blocked; the story renders the banner instead.
      }
      return <Story />;
    },
  ],
  args: {
    topic: "The Water Cycle",
    parseResult: goodResult,
    builderSlot: <BuilderStandIn result={goodResult} />,
  },
};

/**
 * Invented difficulty names fall back to the quiz's own difficulty (never create a new
 * row), and out-of-range scoring is clamped — visible in the stand-in's per-question line.
 */
export const ReviewHandoffWithDifficultyFallbacks: Story = {
  args: {
    topic: "The Water Cycle",
    parseResult: fallbackResult,
    builderSlot: <BuilderStandIn result={fallbackResult} />,
  },
};

// ── Lookup query states ────────────────────────────────────────────────────────────────
// Only loading. A lookup *failure* throws to the route's error element, so there is no
// in-view state to story — see docs/development/error-handling.md.

// ── Grounding, in the review ──

const groundedSource = describeSource({
  status: "Grounded",
  language: "Albanian",
  source: {
    provider: "wikipedia",
    title: "Kuzhina shqiptare",
    url: "https://sq.wikipedia.org/wiki/Kuzhina_shqiptare",
    text: "…",
    language: "Albanian",
  },
})!;
const addedPictures = describePictures({ requested: 3, notFound: [2], asked: true })!;

/**
 * The review, grounded and with pictures: one line of chips above the questions. Press a chip for
 * the rest — the article, linked; which question got no picture.
 */
export const ReviewGrounded: Story = {
  args: {
    topic: "Kuzhina tradicionale shqiptare",
    parseResult: goodResult,
    builderSlot: (
      <BuilderStandIn
        result={goodResult}
        notices={
          <ReviewChips
            items={[
              { id: "source", icon: groundedSource.Icon, label: groundedSource.chip, detail: <SourceDetail source={groundedSource} /> },
              { id: "pictures", icon: ImageIcon, label: addedPictures.chip, detail: <PictureDetail pictures={addedPictures} /> },
            ]}
          />
        }
      />
    ),
  },
};

/** The review after going ahead while Wikipedia was down: the one amber notice. */
export const ReviewFromMemoryWikipediaDown: Story = {
  args: {
    topic: "Rilindja Kombëtare",
    parseResult: goodResult,
    builderSlot: (
      <BuilderStandIn
        result={goodResult}
        notices={
          <SourceNote
            grounding={{ status: "Ungrounded", language: "Albanian", reason: "unavailable", unreachable: ["wikipedia"] }}
          />
        }
      />
    ),
  },
};

export const LoadingEntities: Story = {
  args: { isLoadingEntities: true },
};

// ── Unfinished work brought back ───────────────────────────────────────────────────────
// docs/quiz/quiz-draft-persistence.md, and ADR 0009 for why this is a notice and not a
// dialog: the work is already restored, so this reports it rather than asking permission.
// The generate path is where it matters most — a restored draft here carries the model's
// reply, which cost the user quota.

// ── Responsive checks (docs/RESPONSIVE.md: verify at 360/390px) ────────────────────────

export const OnMobile: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
  args: { topic: "The French Revolution" },
};

/**
 * The whole form on a phone. This is where the two-column details grid has to collapse: below
 * `md` the "what the quiz is" and "what the AI makes" columns stack, the dividing rule
 * disappears with them, and nothing should sit side by side or overflow at 360px
 * (docs/RESPONSIVE.md).
 */
export const DetailsOnMobile: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
  args: { ...AdvancedOverridden.args },
};

// ── The fold ───────────────────────────────────────────────────────────────────────────

/**
 * The viewport this screen is *designed* to fit: a 15" 1920×1080 laptop at 125% scaling,
 * which is 1525×730 CSS pixels. Not an arbitrary choice — it is the machine the "I have to
 * scroll" report came from, and 730px is under the `short:` threshold (860px), so the
 * density steps are live while this measures.
 */
const FOCUS_MODE_VIEWPORT = { width: 1525, height: 730 };

/**
 * How much clear space must sit below Generate. The target is not "it fits" — a screen that
 * fits by 1px is one `EmailVerificationBanner`, one `GenerateErrorPanel` or one
 * user-selected display font away from hiding its primary action again. See
 * docs/adr/0002-quiz-creation-routes-hide-the-dashboard-header.md.
 */
const REQUIRED_HEADROOM_PX = 60;

/**
 * Reproduces focus mode's geometry: `DashboardLayout`'s scrolling `<main>` with no header
 * above it, so it owns the whole viewport height. Kept in step with
 * `layouts/dashboard-layout.tsx` by hand — if that padding changes, change it here.
 */
const FocusModeShell: Decorator = (Story) => (
  <div
    data-testid="focus-mode-main"
    className="overflow-y-auto bg-muted p-4 sm:p-6 lg:p-8 short:p-4"
    style={{ height: FOCUS_MODE_VIEWPORT.height }}
  >
    <Story />
  </div>
);

/**
 * **The regression guard for the whole density pass.**
 *
 * The wizard used to overflow this viewport by 174px, with the Generate button in those
 * 174px — the primary action of the screen, below the fold, on an ordinary laptop. Getting
 * it back cost a header, a padding step and a moved link, and none of that is visible in a
 * diff: the next person adds a field, the page grows, nothing errors, and the button
 * quietly goes under again.
 *
 * So the fit is asserted rather than eyeballed. Chromatic covers whether it still *looks*
 * right; this covers whether it is still *reachable*, which is the part that can regress
 * silently.
 *
 * Requires Playwright's browsers — `npx playwright install` — since it needs a real layout.
 */
export const FitsTheFold: Story = {
  decorators: [FocusModeShell],
  args: {
    topic: "",
    quota: quotaAvailable,
  },
  play: async ({ canvasElement }) => {
    // `short:` is a height media query, so the assertion is only meaningful at the real
    // viewport. Guarded: this import only resolves under the vitest browser runner, and
    // the story must still open in the Storybook UI, where it simply renders.
    const runner: { page?: { viewport?: (w: number, h: number) => Promise<void> } } | null =
      await import("@vitest/browser/context").catch(() => null);
    await runner?.page?.viewport?.(
      FOCUS_MODE_VIEWPORT.width,
      FOCUS_MODE_VIEWPORT.height,
    );

    const main = canvasElement.querySelector<HTMLElement>(
      '[data-testid="focus-mode-main"]',
    );
    if (!main) throw new Error("focus-mode shell missing");
    main.scrollTop = 0;

    const generate = within(canvasElement).getByRole("button", {
      name: /generate/i,
    });

    const measure = () =>
      Math.round(main.getBoundingClientRect().bottom - generate.getBoundingClientRect().bottom);

    // The settled page, not the first frame after the resize: CI once read 58px where every other run
    // of the same code read 73 (2026-12-22). A form that really is too tall never gets there.
    await document.fonts.ready;
    await waitFor(() => expect(measure()).toBeGreaterThanOrEqual(REQUIRED_HEADROOM_PX), {
      timeout: 3000,
    }).catch(() => undefined); // the assertion below says what is wrong, with the number
    const headroom = measure();

    // Printed on success too: this number is how you tell "we just scraped in" from
    // "there is room to spare", and the difference decides whether the next change needs
    // to buy space before it can spend any.
    // eslint-disable-next-line no-console
    console.log(`[FitsTheFold] ${headroom}px below Generate at 1525x730`);

    await expect(
      headroom,
      `Generate must sit at least ${REQUIRED_HEADROOM_PX}px above the fold at ` +
        `${FOCUS_MODE_VIEWPORT.width}x${FOCUS_MODE_VIEWPORT.height}; measured ${headroom}px. ` +
        `See docs/adr/0002-quiz-creation-routes-hide-the-dashboard-header.md.`,
    ).toBeGreaterThanOrEqual(REQUIRED_HEADROOM_PX);
  },
};
