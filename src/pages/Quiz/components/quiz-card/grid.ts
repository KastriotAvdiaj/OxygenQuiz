/**
 * The catalogue grid's classes, shared by the grid and its skeleton so the two can't drift.
 * `useCatalogueColumns` (catalogue-motion.ts) mirrors the breakpoints — change both together.
 * A complete literal (CLAUDE.md, "Tailwind class strings stay complete literals").
 */
export const CATALOGUE_GRID_CLASS =
  "grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:gap-5 auto-rows-fr";
