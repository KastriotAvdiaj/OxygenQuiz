import type { Meta, StoryObj } from "@storybook/react";
import type { AssociationBoardView } from "@/types/association-types";
import { AssociationBoard } from "./association-board";

/** B is partly opened, C is solved with three Tiles opened and the fourth turned over by the solve. */
const OPENED: Record<string, number> = { A: 0, B: 3, C: 3, D: 0 };
const midGame = {
  isOver: false,
  columns: (["A", "B", "C", "D"] as const).map((letter, c) => {
    const solved = letter === "C";
    return {
      letter,
      solved,
      solution: solved ? "Lady Gaga" : null,
      points: solved ? 6 : null,
      solvedBySeat: solved ? 1 : null,
      viaFinal: false,
      tiles: [0, 1, 2, 3].map((position) => {
        const opened = position < OPENED[letter];
        return {
          id: c * 4 + position,
          position,
          isOpen: opened || solved,
          text: opened || solved ? `Word ${letter}${position + 1}` : null,
          openedBySeat: opened ? 0 : null,
        };
      }),
    };
  }),
  final: { solved: false, solution: null, points: null, solvedBySeat: null },
} as unknown as AssociationBoardView;

const meta = {
  title: "Associations/Board",
  component: AssociationBoard,
  args: { view: midGame, onGuess: async () => false, solverName: () => "Blue" },
} satisfies Meta<typeof AssociationBoard>;
export default meta;

export const SolvedColumn: StoryObj<typeof meta> = {};

/** The Controller's board: Reveal under each unsolved Column, and D already revealed for nobody's points. */
export const HostReveal: StoryObj<typeof meta> = {
  args: {
    view: {
      ...midGame,
      columns: midGame.columns.map((column) =>
        column.letter === "D"
          ? {
              ...column,
              solved: true,
              solution: "The UN",
              points: 0,
              tiles: column.tiles.map((tile) => ({ ...tile, isOpen: true, text: `Word D${tile.position + 1}` })),
            }
          : column,
      ),
    },
    revealColumn: { onReveal: () => {}, disabled: false },
  },
};
