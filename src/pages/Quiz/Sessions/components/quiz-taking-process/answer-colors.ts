/**
 * The typed answer's border while it is being written (options have their own faces, answer-option.tsx).
 *
 * An inline style, like the field's judged colours beside it. Referencing the
 * theme token keeps it honest: `--primary` differs between light and dark mode,
 * so a hardcoded hex (this used to be `#2540d9`) drifts from the rest of the app the moment
 * the palette changes, and reads wrong in one of the two modes.
 */

/** A written-but-not-yet-submitted answer. */
export const ANSWER_SELECTED_BORDER = "hsl(var(--primary))";

