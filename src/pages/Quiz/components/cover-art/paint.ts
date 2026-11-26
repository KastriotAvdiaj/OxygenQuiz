import type { SVGProps } from "react";

/**
 * The paints every category cover shares (docs/quiz/quiz-card.md, "Category covers"). One ink —
 * `currentColor`, the cover's `text-muted-foreground` — at a few strengths, and the primary for one
 * detail per drawing (inside a `text-primary` group, so `currentColor` is the primary there).
 * No other colour: the catalogue is black, white and the primary.
 *
 * The family of the home page's line drawings (`Featured/art/strokes.ts` on feature/featured-quizzes,
 * docs/proposals/app-illustration-style.md): outlines at 70%, solid parts filled faintly, background
 * detail at 20%. Fills are lighter than there (16% / 45%) because these sit on a pale card field,
 * not on a saturated panel.
 */
type Paint = SVGProps<SVGElement>;

const ROUND = { strokeLinejoin: "round", strokeLinecap: "round" } satisfies Paint;

/** An outline. */
export const LINE = {
  fill: "none",
  stroke: "currentColor",
  strokeOpacity: 0.7,
  strokeWidth: 2,
  ...ROUND,
} satisfies Paint;

/** A body: outlined, filled faintly. */
export const FILL = { ...LINE, fill: "currentColor", fillOpacity: 0.16 } satisfies Paint;

/** A solid part: outlined, filled firmly. */
export const SOLID = { ...LINE, fill: "currentColor", fillOpacity: 0.45 } satisfies Paint;

/** Background detail: ground lines, grid, seams. */
export const FAINT = {
  fill: "none",
  stroke: "currentColor",
  strokeOpacity: 0.2,
  strokeWidth: 1.25,
  strokeLinecap: "round",
} satisfies Paint;

/** The scattered specks around every drawing. */
export const DOT = { fill: "currentColor", fillOpacity: 0.28 } satisfies Paint;

/** The primary detail's line (inside a `text-primary` group). */
export const ACCENT = { fill: "none", stroke: "currentColor", strokeWidth: 2.5, ...ROUND } satisfies Paint;

/** The primary detail's solid shape (inside a `text-primary` group). */
export const ACCENT_FILL = {
  fill: "currentColor",
  fillOpacity: 0.9,
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinejoin: "round",
} satisfies Paint;

/** The drawing box: the card cover's 16:10. */
export const COVER_W = 320;
export const COVER_H = 200;
