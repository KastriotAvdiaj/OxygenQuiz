import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, KeyRound, MonitorSmartphone, Pause, Play, Presentation, RotateCcw, SkipForward, Square, Undo2, CircleStop } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ConfirmationDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/form";
import { LiftedButton } from "@/common/LiftedButton";
import { cn } from "@/utils/cn";
import { QuizLoadingView } from "@/pages/Quiz/Sessions/components/quiz-loading-view";
import { AssociationBoard, type GuessOutcome } from "@/pages/Quiz/Associations/board/association-board";
import type { ColumnLetter, GuessTarget } from "@/types/association-types";
import { useHostedActions, useHostedGame, type HostedGameView } from "../api/hosted-games";
import { endLine, teamName } from "./hosted-model";
import { BoardCard, HostedClocks, HostedRanking, LastGuess, TeamsStrip, TurnBanner } from "./hosted-parts";
import { useHostedClocks } from "./use-hosted-clocks";
import { useControllerHub } from "./use-hosted-game-hub";

/**
 * `/host/:gameId` — the Controller (docs/quiz/classroom.md, "Screens"). The Teacher makes every
 * move here for whichever Team's turn it is. It fits a phone; with no Display connected it is
 * also what the class sees, which is why the Answer key shows nothing until it's tapped.
 */
export const ControllerPage = () => {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const game = useHostedGame(gameId);
  useControllerHub(gameId);

  if (game.isLoading) return <QuizLoadingView label="Loading the game" />;
  if (!game.data)
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center">
        <div className="space-y-4">
          <p className="text-lg font-semibold">This game isn&apos;t available.</p>
          <Button asChild variant="outline">
            <Link to="/my-dashboard/hosted-games">Hosted games</Link>
          </Button>
        </div>
      </div>
    );
  return <Controller view={game.data} receivedAtMs={game.dataUpdatedAt} onTurnOver={() => game.refetch()} />;
};

const Controller = ({
  view,
  receivedAtMs,
  onTurnOver,
}: {
  view: HostedGameView;
  receivedAtMs: number;
  onTurnOver: () => void;
}) => {
  const navigate = useNavigate();
  const actions = useHostedActions(view.id);
  const { turn, game } = useHostedClocks(view, receivedAtMs, onTurnOver);
  const [screenOpen, setScreenOpen] = useState(false);
  // The letter outlives `open`, so the dialog doesn't lose its title while it closes.
  const [revealing, setRevealing] = useState<{ open: boolean; letter: ColumnLetter }>({ open: false, letter: "A" });
  // For this game only: the next class starts with the question again.
  const [dontAskReveal, setDontAskReveal] = useState(false);
  const [skipRevealDialog, setSkipRevealDialog] = useState(false);

  const busy = actions.open.isPending || actions.guess.isPending || actions.pass.isPending || actions.reveal.isPending || actions.undo.isPending;
  const team = teamName(view, view.currentSeat);

  const handleGuess = async (target: GuessTarget, text: string): Promise<GuessOutcome> => {
    try {
      const result = await actions.guess.mutateAsync({ target, text });
      return result.isCorrect;
    } catch {
      // The interceptor has said why (a turn that ran out, a pause); keep what was typed.
      return undefined;
    }
  };

  // The game-time zoom, on the play area only (Teams + prompt, and the board). Buttons stay out of
  // it and keep LiftedButton's own size — zooming them made "Play again" twice the size of every
  // other button in the app. The tiles are fixed-height, so width alone would stretch them flat.
  const zoomed = "2xl:[zoom:1.15] min-[1920px]:[zoom:1.3]";
  // The column widens by the same factor, so the unzoomed header and buttons line up with it.
  const column = "mx-auto w-full max-w-5xl 2xl:max-w-[73.6rem] min-[1920px]:max-w-[83.2rem]";

  return (
    <div className="flex w-full flex-1 flex-col gap-4 px-3 py-3 sm:px-4 sm:py-5">
      {/* Pinned to the top, outside the centred play area so the controls don't mix with the
          board: the way out on the far left, the game's controls (screens, Pause, End) in the
          middle. A three-column grid with an empty right column keeps that group truly centred. */}
      <header className={cn(column, "flex flex-wrap items-center justify-between gap-2 sm:grid sm:grid-cols-[1fr_auto_1fr]")}>
        <Link
          to="/my-dashboard/hosted-games"
          className="inline-flex items-center gap-1 justify-self-start text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Hosted games
        </Link>
        {view.isOver ? (
          <span aria-hidden />
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <LiftedButton
              size="sm"
              className="flex items-center gap-2 bg-muted text-foreground"
              liftColor="muted"
              onClick={() => {
                // The code is issued when it's first asked for, not with every game.
                if (!view.screenCode) actions.screenCode.mutate();
                setScreenOpen(true);
              }}
            >
              <MonitorSmartphone className="h-3.5 w-3.5" aria-hidden="true" />
              {view.displaysConnected > 0 ? `${view.displaysConnected} screen${view.displaysConnected === 1 ? "" : "s"}` : "Show on a screen"}
            </LiftedButton>
            {view.isPaused ? (
              // A timed game waits here until the screens are up; starting it is the first resume.
              <LiftedButton size="sm" onClick={() => actions.resume.mutate()} isPending={actions.resume.isPending}>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {view.waitingToStart ? "Start game" : "Resume"}
              </LiftedButton>
            ) : (
              <LiftedButton
                size="sm"
                className="flex items-center gap-2 bg-muted text-foreground"
                liftColor="muted"
                onClick={() => actions.pause.mutate()}
                isPending={actions.pause.isPending}
              >
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </LiftedButton>
            )}
            <ConfirmationDialog
              icon="danger"
              title="End the game now?"
              body="The game ends with the scores as they are, and the whole board is revealed."
              isDone={actions.end.isSuccess}
              triggerButton={
                <LiftedButton
                  size="sm"
                  className="flex items-center gap-2 bg-muted text-foreground"
                  liftColor="muted"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  End game
                </LiftedButton>
              }
              confirmButton={
                <LiftedButton
                  size="sm"
                  className="flex items-center gap-2 bg-red-600 text-white"
                  liftColor="red-700"
                  type="button"
                  isPending={actions.end.isPending}
                  onClick={() => actions.end.mutate()}
                >
                  <CircleStop className="h-3.5 w-3.5" aria-hidden="true" />
                  End game
                </LiftedButton>
              }
            />
          </div>
        )}
        <span aria-hidden className="hidden sm:block" />
      </header>

      {/* m-auto centres the play area in the height that's left — margins, not justify-center, so
          a board taller than the window scrolls from its top instead of being clipped. */}
      <div className={cn(column, "my-auto flex flex-col gap-4")}>
        <div className={cn("flex flex-col gap-4", zoomed)}>
          <TeamsStrip view={view} />

          {view.isOver ? (
            <div className="space-y-1 pt-2 text-center">
              <p className="text-sm font-medium text-muted-foreground">{endLine(view)}</p>
              <HostedRanking view={view} />
            </div>
          ) : (
            <>
              <HostedClocks view={view} turn={turn} game={game} />
              <TurnBanner view={view} />
            </>
          )}
        </div>

        <div className="flex flex-col gap-2">
          {/* Undo and Pass on the board's top-right corner — next to what they act on. The row
              keeps its height when both are hidden, so the board doesn't jump between turns. */}
          {!view.isOver && (
            <div className="flex min-h-8 justify-end gap-2">
              {view.undoLabel && (
                <ConfirmationDialog
                  icon="info"
                  title="Undo the last move?"
                  body={`${view.undoLabel}. The class has already seen it, but the game goes back to before it.`}
                  isDone={actions.undo.isSuccess}
                  triggerButton={
                    <Button size="sm" variant="ghost" disabled={busy}>
                      <Undo2 className="mr-1 h-4 w-4" /> Undo
                    </Button>
                  }
                  confirmButton={
                    <LiftedButton
                      size="sm"
                      className="flex items-center gap-2"
                      type="button"
                      isPending={actions.undo.isPending}
                      onClick={() => actions.undo.mutate()}
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Undo
                    </LiftedButton>
                  }
                />
              )}
              {view.canPass && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => actions.pass.mutate()}>
                  <SkipForward className="mr-1 h-4 w-4" /> Pass
                </Button>
              )}
            </div>
          )}

          <div className={zoomed}>
            <BoardCard>
              <AssociationBoard
                view={view}
                onOpenTile={view.canOpen ? (tileId) => actions.open.mutate(tileId) : undefined}
                onGuess={view.canGuess ? handleGuess : undefined}
                busy={busy}
                revealColumn={
                  view.isOver
                    ? undefined
                    : {
                        onReveal: (letter) =>
                          skipRevealDialog ? actions.reveal.mutate(letter) : setRevealing({ open: true, letter }),
                        disabled: busy || view.isPaused,
                      }
                }
                reveal={view.isOver}
                solverName={(seat) => teamName(view, seat)}
                // A second Tile in one turn isn't allowed: say what is, on the Tile they clicked.
                openBlockedHint={view.waitingToStart ? "Press Start game first." : view.isPaused ? "Resume the game to keep playing." : `${team}: guess a column or the final, or pass.`}
              />
            </BoardCard>
          </div>
        </div>

        {view.isOver ? (
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <LiftedButton
              onClick={() => actions.again.mutate(undefined, { onSuccess: (next) => navigate(`/host/${next.id}`, { replace: true }) })}
              isPending={actions.again.isPending}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Play again, same teams
            </LiftedButton>
            <Link to="/my-dashboard/host" tabIndex={-1}>
              <LiftedButton className="bg-muted text-foreground hover:bg-muted" liftColor="muted">
                <Presentation className="h-4 w-4" aria-hidden="true" />
                Host another board
              </LiftedButton>
            </Link>
          </div>
        ) : (
          <LastGuess view={view} />
        )}

        {view.answerKey && !view.isOver && (
          <AnswerKey
            entries={view.answerKey}
            solved={view.columns.filter((column) => column.solved).map((column) => column.letter)}
            screenConnected={view.displaysConnected > 0}
          />
        )}
      </div>

      <ConfirmationDialog
        icon="info"
        title={`Reveal column ${revealing.letter}?`}
        body="Everyone will see its solution and all its tiles, and no team gets points for it. Use it to help the teams reach the final."
        isOpen={revealing.open}
        onOpenChange={(open) => {
          setRevealing((current) => ({ ...current, open }));
          // Cancelled: a tick only counts together with Reveal.
          if (!open) setDontAskReveal(false);
        }}
        confirmButton={
          <LiftedButton
            size="sm"
            type="button"
            isPending={actions.reveal.isPending}
            onClick={() => {
              setSkipRevealDialog(dontAskReveal);
              actions.reveal.mutate(revealing.letter, {
                onSettled: () => setRevealing((current) => ({ ...current, open: false })),
              });
            }}
          >
            {/* No icon, unlike other lifted buttons: the eye looked wrong here (2026-12-29). */}
            Reveal to everyone
          </LiftedButton>
        }
      >
        <div className="mt-2 flex items-center gap-2">
          <Checkbox id="dont-ask-reveal" checked={dontAskReveal} onCheckedChange={(v) => setDontAskReveal(v === true)} />
          <Label htmlFor="dont-ask-reveal" className="text-sm font-normal text-muted-foreground">
            Don&apos;t ask again in this game
          </Label>
        </div>
      </ConfirmationDialog>
      <ScreenDialog view={view} open={screenOpen} onOpenChange={setScreenOpen} actions={actions} />
    </div>
  );
};

type AnswerKeyEntries = NonNullable<HostedGameView["answerKey"]>;

/**
 * The solutions, for the Teacher: enough to judge an answer that is close, and then type the right
 * one so the Team gets its points. Always here, but each pill keeps its solution shut until it's
 * tapped: with no Display connected this may be the screen the class is watching, and the app can't
 * tell. A Column already solved is on the board anyway, so its pill is simply open and quiet.
 */
export const AnswerKey = ({
  entries,
  solved,
  screenConnected,
}: {
  entries: AnswerKeyEntries;
  solved: string[];
  screenConnected: boolean;
}) => {
  const [shown, setShown] = useState<Set<string>>(new Set());
  const toggle = (target: string) =>
    setShown((current) => {
      const next = new Set(current);
      if (next.has(target)) next.delete(target);
      else next.add(target);
      return next;
    });

  return (
    <section aria-label="Answer key" className="rounded-2xl bg-muted p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
        <h2 className="font-semibold">Answers for you</h2>
        <p className="text-muted-foreground">
          {screenConnected ? "Tap to show. Only on this device." : "Tap to show. Careful if the class can see this screen."}
        </p>
      </div>
      {/* Equal cells, not pills as wide as their text: opening one doesn't push the others about. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {entries.map(({ target, solution }) => {
          const known = solved.includes(target);
          const open = known || shown.has(target);
          const Icon = open ? EyeOff : Eye;
          return (
            <button
              key={target}
              type="button"
              onClick={() => toggle(target)}
              disabled={known}
              aria-expanded={open}
              aria-label={`${target === "Final" ? "Final" : `Column ${target}`}: ${open ? solution : "show the solution"}`}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-3xl border-2 bg-background py-1.5 pl-1.5 pr-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                target === "Final" && "col-span-2 sm:col-span-1",
                known ? "border-transparent opacity-60" : open ? "border-primary" : "border-foreground/15 hover:border-primary/60",
              )}
            >
              <span
                className={cn(
                  "flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-2 text-xs font-bold",
                  known ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground",
                )}
              >
                {target}
              </span>
              <span
                key={open ? "open" : "shut"}
                className={cn(
                  "min-w-0 flex-1 break-words font-semibold animate-in fade-in-0 duration-200",
                  !open && "select-none tracking-widest text-muted-foreground",
                )}
              >
                {open ? solution : "••••••"}
              </span>
              {!known && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
};

const ScreenDialog = ({
  view,
  open,
  onOpenChange,
  actions,
}: {
  view: HostedGameView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: ReturnType<typeof useHostedActions>;
}) => {
  const code = view.screenCode;
  const pretty = code ? `${code.slice(0, 4)}-${code.slice(4)}` : "…";
  const url = `${window.location.origin}/screen`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* font-quiz: the user's quiz font (DynaPuff unless they picked another) — the dialog portals
          out of the page, so it doesn't inherit it. */}
      <DialogContent className="sm:max-w-md font-quiz">
        <DialogHeader>
          <DialogTitle>Show the game on a screen</DialogTitle>
          <DialogDescription>
            On the projector or smartboard, open <span className="font-semibold">{url}</span> and type this code. No sign-in needed.
          </DialogDescription>
        </DialogHeader>
        {/* The one thing to read off this dialog from across a room: big, primary, on a tinted
            panel. Tabular figures keep the characters evenly spaced without a monospace face. */}
        <p className="my-2 rounded-xl border-2 border-primary/30 bg-primary/10 px-4 py-5 text-center text-4xl font-bold tabular-nums tracking-[0.15em] text-primary sm:text-5xl">
          {pretty}
        </p>
        <p className="text-center text-sm text-muted-foreground">
          {view.displaysConnected > 0
            ? `${view.displaysConnected} screen${view.displaysConnected === 1 ? "" : "s"} connected — up to 3. The answer key is now on this device.`
            : "No screen connected yet. Up to 3 can join."}
        </p>
        {view.displaysConnected > 0 && (
          <div className="flex justify-center pt-2">
            <Button variant="outline" size="sm" onClick={() => actions.disconnectScreens.mutate()} disabled={actions.disconnectScreens.isPending}>
              Disconnect all screens and make a new code
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
