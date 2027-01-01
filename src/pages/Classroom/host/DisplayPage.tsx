import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, MonitorPlay, Play } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Input } from "@/components/ui/form";
import { AssociationBoard } from "@/pages/Quiz/Associations/board/association-board";
import type { HostedGameView } from "../api/hosted-games";
import { endLine, teamName } from "./hosted-model";
import { BoardCard, HostedClocks, HostedRanking, LastGuess, TeamsStrip, TurnBanner } from "./hosted-parts";
import { useHostedClocks } from "./use-hosted-clocks";
import { useDisplayHub } from "./use-hosted-game-hub";

/**
 * `/screen` — a Display (docs/quiz/classroom.md, "Screens"; ADR 0024). Any browser, no sign-in:
 * type the Screen code from the Teacher's device and the game appears, big, and follows every move.
 * Read-only, and it only ever receives what the room may see.
 */
export const DisplayPage = () => {
  const { state, join } = useDisplayHub();

  if (state.status === "showing") return <Display view={state.view} receivedAtMs={state.receivedAtMs} />;

  return (
    <div className="flex w-full flex-1 flex-col px-4 py-4 sm:px-8 sm:py-6">
      <HomeLink />
      <div className="flex flex-1 items-center justify-center">
        <CodeForm
          onJoin={join}
          joining={state.status === "joining"}
          error={state.status === "error" ? state.message : null}
        />
      </div>
    </div>
  );
};

/**
 * The way out: this page has no header. Beside the code box and once a game is over, but not during
 * one — a stray touch on a smartboard would take the board away from the class.
 */
const HomeLink = () => (
  <Link
    to="/"
    className="inline-flex min-h-9 items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground animate-in fade-in-0 duration-200"
  >
    <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Home
  </Link>
);

const CodeForm = ({ onJoin, joining, error }: { onJoin: (code: string) => void; joining: boolean; error: string | null }) => {
  const [code, setCode] = useState("");
  const [tooShort, setTooShort] = useState(false);
  const message = tooShort ? "Type all 8 characters of the code." : error;
  return (
    <form
      className="w-full max-w-sm space-y-4 text-center"
      onSubmit={(e) => {
        e.preventDefault();
        if (joining) return;
        const short = code.replace(/[^A-Za-z0-9]/g, "").length < 8;
        setTooShort(short);
        if (!short) onJoin(code);
      }}
    >
      <MonitorPlay className="mx-auto h-10 w-10 text-primary" />
      <h1 className="text-2xl font-bold">Show a game on this screen</h1>
      <p className="text-sm text-muted-foreground">
        Type the code from the teacher&apos;s device — &ldquo;Show on a screen&rdquo;.
      </p>
      <Input
        variant="minimal"
        aria-label="Screen code"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        placeholder="ABCD-1234"
        maxLength={12}
        value={code}
        onChange={(e) => {
          setCode(e.target.value.toUpperCase());
          setTooShort(false);
        }}
        className="text-center font-quiz text-2xl font-bold tracking-[0.15em]"
      />
      {message && (
        <p role="alert" className="text-sm text-destructive animate-in fade-in-0 duration-200">
          {message}
        </p>
      )}
      <LiftedButton type="submit" outerClassName="w-full" className="flex items-center justify-center gap-2" isPending={joining}>
        <Play className="h-4 w-4" aria-hidden="true" />
        Show the game
      </LiftedButton>
    </form>
  );
};

const Display = ({ view, receivedAtMs }: { view: HostedGameView; receivedAtMs: number }) => {
  // No onTurnOver: the Controller asks the server when a turn runs out; this screen hears the result.
  const { turn, game } = useHostedClocks(view, receivedAtMs);
  return (
    <div className="flex w-full flex-1 flex-col px-4 py-4 sm:px-8 sm:py-6">
      {view.isOver && <HomeLink />}
      <div className="mx-auto my-auto flex w-full max-w-6xl flex-col gap-5">
        <TeamsStrip view={view} large />
        {view.isOver ? (
          <div className="space-y-1 text-center">
            <p className="text-base font-medium text-muted-foreground">{endLine(view)}</p>
            <HostedRanking view={view} large />
          </div>
        ) : (
          <>
            <HostedClocks view={view} turn={turn} game={game} />
            <TurnBanner view={view} large />
          </>
        )}
        <BoardCard>
          <AssociationBoard view={view} reveal={view.isOver} solverName={(seat) => teamName(view, seat)} />
        </BoardCard>
        {!view.isOver && <LastGuess view={view} large />}
      </div>
    </div>
  );
};
