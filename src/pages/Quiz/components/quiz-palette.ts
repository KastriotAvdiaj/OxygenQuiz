/**
 * Per-quiz colour palette helpers.
 *
 * A quiz's colours are **not** hardcoded — they come from its category, stored as a JSON
 * array of hex strings in `QuizSummaryDTO.colorPaletteJson` and edited by admins in
 * `color-palette-input.tsx`. Anything that paints itself with a quiz's colour must go
 * through here so the parsing and the fallback stay the same everywhere. Since 2026-12-22 that is
 * `category-tile.tsx` alone: a category's colour labels it in a list and never paints a button or a
 * dialog (docs/entities/category-palettes.md §2).
 */

/**
 * Used when a quiz has no palette yet, or its stored JSON is unreadable: the app's primary blue
 * (`--primary` in global.css, light theme), then two lighter steps of it. Hex, not the CSS
 * variable, so it is the same kind of value as a stored palette. If the brand colour changes,
 * change it here too — `__tests__/quiz-palette-default.test.ts` fails until you do.
 */
export const DEFAULT_QUIZ_PALETTE = ["#2563eb", "#3b82f6", "#60a5fa"] as const;

/**
 * Read a quiz's palette, falling back to the default on missing or malformed JSON.
 * Always returns at least one colour, so `parseQuizPalette(...)[0]` is safe.
 */
export function parseQuizPalette(colorPaletteJson?: string): string[] {
  if (!colorPaletteJson) return [...DEFAULT_QUIZ_PALETTE];

  try {
    const parsed = JSON.parse(colorPaletteJson);
    const colors = Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === "string" && c.length > 0)
      : [];
    return colors.length ? colors : [...DEFAULT_QUIZ_PALETTE];
  } catch {
    return [...DEFAULT_QUIZ_PALETTE];
  }
}

/**
 * Up to two initials for a display name ("Ada Rose" → "AR", "kastriot" → "K").
 * Used by the avatar fallback on the quiz card.
 */
export function initialsFromName(name?: string): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const letters = words.slice(0, 2).map((w) => w[0]);
  return letters.join("").toUpperCase();
}
