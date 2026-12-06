/**
 * The options' colours, A to D — red, green, yellow, blue (docs/quiz/what-happens-next-questions.md,
 * "Colours"), each see-through so the picture shows under it. The four panels use them, and so
 * does the correct answer when it comes back alone to the middle — the same panel, moved.
 * Complete class strings, never built (CLAUDE.md: Tailwind reads them verbatim).
 */
export const OPTION_COLOURS = [
  { panel: "bg-red-500/55" },
  { panel: "bg-green-500/55" },
  { panel: "bg-yellow-400/55" },
  { panel: "bg-blue-500/55" },
] as const;

export const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
