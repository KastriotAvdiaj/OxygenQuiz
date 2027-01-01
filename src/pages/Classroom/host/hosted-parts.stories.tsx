import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "@/components/ui/button";
import type { HostedGameView } from "../api/hosted-games";
import { AnswerKey as AnswerKeyPills } from "./ControllerPage";
import { HostedClocks, LastGuess, TeamsStrip, TurnBanner } from "./hosted-parts";

/** Everything around the board on the Controller and the Displays. Press the buttons to play the motion. */
const teams = (["red", "blue", "green", "yellow"] as const).map((colour, seat) => ({
  seat, colour, name: colour[0].toUpperCase() + colour.slice(1), students: [], score: seat * 5, endgameTurnsLeft: null,
}));

const Demo = ({ teamCount, large }: { teamCount: number; large: boolean }) => {
  const [patch, setPatch] = useState<Partial<HostedGameView>>({ currentSeat: 0, canOpen: true, moves: [] });
  const view = { teams: teams.slice(0, teamCount), timed: true, turnSeconds: 60, isOver: false, ...patch } as HostedGameView;
  const seat = view.currentSeat ?? 0;
  const guess = (isCorrect: boolean) =>
    setPatch({
      currentSeat: isCorrect ? seat : (seat + 1) % teamCount,
      canOpen: !isCorrect,
      moves: [...view.moves, {
        seq: view.moves.length + 1, seat, kind: "Guess", target: "A", guessText: isCorrect ? "Rome" : "Okay", isCorrect, points: isCorrect ? 8 : 0,
      } as HostedGameView["moves"][number]],
    });
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <TeamsStrip view={view} large={large} />
      <HostedClocks view={view} turn={57_000} game={1_116_000} />
      <TurnBanner view={view} large={large} />
      <LastGuess view={view} large={large} />
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="outline" onClick={() => setPatch({ ...patch, canOpen: false })}>Open a tile</Button>
        <Button variant="outline" onClick={() => guess(false)}>Wrong guess</Button>
        <Button variant="outline" onClick={() => guess(true)}>Right guess</Button>
        <Button variant="outline" onClick={() => setPatch({ ...patch, isPaused: !view.isPaused })}>Pause</Button>
      </div>
    </div>
  );
};

const meta = {
  title: "Classroom/Hosted game",
  component: Demo,
  args: { teamCount: 2, large: false },
} satisfies Meta<typeof Demo>;
export default meta;

type Story = StoryObj<typeof meta>;
export const Controller: Story = {};
export const Display: Story = { args: { teamCount: 4, large: true } };

/** B is solved already; the others open one at a time. */
export const AnswerKey: StoryObj = {
  render: () => (
    <AnswerKeyPills
      screenConnected={false}
      solved={["B"]}
      entries={[
        { target: "A", solution: "Volcano" },
        { target: "B", solution: "Eye" },
        { target: "C", solution: "Lady Gaga" },
        { target: "D", solution: "The United Nations" },
        { target: "Final", solution: "Bradley Cooper" },
      ]}
    />
  ),
};
