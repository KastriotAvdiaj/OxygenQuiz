import type { Transition } from "framer-motion";
import { useMediaQuery } from "@/hooks/use-media-query";

/**
 * The quiz catalogue's entrance (`/choose-quiz`) — docs/development/motion.md, "Page entrances".
 *
 * The page arrives with its data already cached (the route loader prefetches it), so nothing
 * here waits for anything: the animation starts on the first frame and is the page *arriving*,
 * not a curtain over a load. The old one faded the whole grid in and then staggered the cards
 * 50ms apart in DOM order, which took ~850ms and read as lag.
 *
 * Two beats, overlapping (the filter sidebar's slide-in went with the sidebar, 2026-11-23):
 *  1. The controls (filter bar) rise into place — `controlsEntrance`.
 *  2. The cards sweep in as a diagonal wave from the top-left: a card's delay is its row plus
 *     its column, so each diagonal of the grid lands together and the wave travels the way the
 *     eye reads. On a 4-column page of 12 that is 6 diagonals instead of 12 steps, which is what
 *     makes it fast: the first card is settled by ~340ms and the last by ~520ms, wherever the
 *     grid wraps. A card rises, grows from 96% and fades in on a soft ease-out, so it settles
 *     rather than stops.
 *
 * Reduced motion: the cards and controls arrive with a short fade only, all at once.
 */

/** A strong ease-out (easeOutQuint): fast off the mark, long gentle landing. */
const LAND = [0.22, 1, 0.36, 1] as const;

const CARD_DURATION = 0.3;
const DIAGONAL_STEP = 0.035;
/** Phones show one column — a 12-row "wave" would make the last card wait. Cap the steps. */
const MAX_DIAGONALS = 6;
/** Lets the controls lead by a beat, so the eye lands on the page before the cards. */
const CARD_LEAD_IN = 0.04;

const FADE_ONLY: Transition = { duration: 0.15, ease: "easeOut" };

/**
 * Columns of the grid at the current width. Mirrors `CATALOGUE_GRID_CLASS`
 * (quiz-card/grid.ts: `grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`) —
 * change both together.
 */
export const useCatalogueColumns = (): number => {
  const twoUp = useMediaQuery("(min-width: 480px)");
  const lg = useMediaQuery("(min-width: 1024px)");
  const xl = useMediaQuery("(min-width: 1280px)");
  return xl ? 4 : lg ? 3 : twoUp ? 2 : 1;
};

export const cardEntrance = (index: number, columns: number, reduceMotion: boolean) => {
  if (reduceMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: FADE_ONLY,
    };
  }
  const diagonal = Math.min(Math.floor(index / columns) + (index % columns), MAX_DIAGONALS);
  return {
    initial: { opacity: 0, y: 18, scale: 0.96 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: {
      duration: CARD_DURATION,
      ease: LAND,
      delay: CARD_LEAD_IN + diagonal * DIAGONAL_STEP,
    } satisfies Transition,
  };
};

export const controlsEntrance = (reduceMotion: boolean) =>
  reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: FADE_ONLY }
    : {
        initial: { opacity: 0, y: -8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.28, ease: LAND } satisfies Transition,
      };

/**
 * The shelves (catalogue-shelf.tsx) — docs/development/motion.md, "Shelves". Added 2026-12-10:
 * until then a shelf had no entrance at all and, fetched cold after the page painted, appeared at
 * full size in one frame above a grid that was mid-wave, shoving every card down by its height.
 *
 * Two cases, chosen once, when the shelf mounts:
 *  - **Cached on arrival** (the loader prefetched it — the usual case): the panel only fades, and
 *    its cards run the grid's wave along their one row, column by column. The panel doesn't rise
 *    as well: a container moving with its contents is the "second layer" motion.md warns about.
 *  - **Arrived late** (a failed or skipped prefetch): the panel opens from zero height, so the grid
 *    under it slides down instead of jumping, and the cards follow as above.
 *
 * Cards grow and fade in place — no rise, no slide. The row is a horizontal scroller, and
 * `overflow-x: auto` makes its vertical overflow clip too, so a card rising 18px would be cut off
 * along the row's bottom edge; a sideways slide pushes the last card past the row's end, where the
 * scroller measures it as overflow and shows an arrow for a row that fits. Growing from the left
 * edge (`originX: 0`) keeps every card inside its slot and still reads along the row.
 */
export const shelfEntrance = (arrivedLate: boolean, reduceMotion: boolean) => {
  if (reduceMotion) {
    return { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: FADE_ONLY };
  }
  if (!arrivedLate) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0.2, ease: "easeOut" } satisfies Transition,
    };
  }
  return {
    initial: { opacity: 0, height: 0 },
    animate: { opacity: 1, height: "auto" },
    transition: {
      height: { duration: 0.28, ease: LAND },
      opacity: { duration: 0.2, ease: "easeOut", delay: 0.08 },
    } satisfies Transition,
  };
};

export const shelfCardEntrance = (index: number, arrivedLate: boolean, reduceMotion: boolean) => {
  if (reduceMotion) return {};
  // A late shelf's cards wait for the panel to have mostly opened.
  const leadIn = arrivedLate ? 0.14 : CARD_LEAD_IN;
  return {
    initial: { opacity: 0, scale: 0.94 },
    animate: { opacity: 1, scale: 1 },
    style: { originX: 0 },
    transition: {
      duration: CARD_DURATION,
      ease: LAND,
      delay: leadIn + Math.min(index, MAX_DIAGONALS) * DIAGONAL_STEP,
    } satisfies Transition,
  };
};
