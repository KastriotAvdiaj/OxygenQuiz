/**
 * The options' colours, A to D — red, green, yellow, blue (docs/quiz/what-happens-next-questions.md,
 * "Colours"). Complete class strings, never built (CLAUDE.md: Tailwind reads them verbatim).
 *
 * `panel` is see-through, for the four options over the frozen frame; `card` is the same colour
 * near solid, for the one answer shown over the playing reveal — it has to read over motion.
 */
export const OPTION_COLOURS = [
  { panel: "bg-red-500/55", card: "bg-red-500/95" },
  { panel: "bg-green-500/55", card: "bg-green-500/95" },
  { panel: "bg-yellow-400/55", card: "bg-yellow-400/95" },
  { panel: "bg-blue-500/55", card: "bg-blue-500/95" },
] as const;

export const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
