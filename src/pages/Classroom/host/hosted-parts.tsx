import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Check, Pause, X } from "lucide-react";
import { cn } from "@/utils/cn";
import { BoardTimer } from "@/pages/Quiz/Associations/board/board-timer";
import { MUTED_SURFACE } from "@/pages/Quiz/Associations/board/association-board";
import { formatClock } from "@/pages/Quiz/Associations/board/board-model";
import type { HostedGameView } from "../api/hosted-games";
import { GUESS_THEME, TEAM_THEME, lastGuess, rankTeams, teamName, turnLines, winnerLine } from "./hosted-model";

/**
 * The pieces the Controller and a Display share (docs/quiz/classroom.md, "Screens"). They only
 * draw the server's view — whose turn, the clocks, the ranking — and decide nothing.
 */

/** The board on a muted card — see `MUTED_SURFACE`. Shared by the Controller and the Displays. */
export const BoardCard = ({ children }: { children: React.ReactNode }) => (
  <div {...MUTED_SURFACE} className={cn(MUTED_SURFACE.className, "rounded-2xl bg-muted p-3 sm:p-5")}>
    {children}
  </div>
);

/**
 * The Teams as the Setup screen draws them: ModeCard-shaped cards filled with each Team's colour
 * (`TEAM_THEME[colour].fill` / `.onFill`). Whose turn it is reads from the fill itself — the
 * Team in play is at full strength and lifted a touch, the others step back to half — so it
 * carries across a classroom, where a thin outline didn't.
 */
export const TeamsStrip = ({ view, large = false }: { view: HostedGameView; large?: boolean }) => (
  // A scoreboard, not the headline — the turn banner under it is. So the cards are slim and the strip
  // is only as wide as its Teams need, centred; two Teams are exactly the banner's width. One column
  // per Team, or three in a four-column grid leave a hole and sit off-centre.
  <div
    className={cn(
      "mx-auto mb-4 grid w-full gap-3",
      view.teams.length === 2 && cn("grid-cols-2", large ? "max-w-xl" : "max-w-md"),
      view.teams.length === 3 && cn("grid-cols-1 sm:grid-cols-3", large ? "max-w-4xl" : "max-w-2xl"),
      view.teams.length === 4 && cn("grid-cols-2 sm:grid-cols-4", large ? "max-w-5xl" : "max-w-4xl"),
    )}
  >
    {view.teams.map((team) => {
      const theme = TEAM_THEME[team.colour];
      const active = !view.isOver && view.currentSeat === team.seat;
      // At the end every Team is shown at full strength — nobody is "in play" any more.
      const dimmed = !view.isOver && !active;
      return (
        <div
          key={team.seat}
          aria-current={active ? "true" : undefined}
          className={cn(
            "flex items-center justify-between gap-2 rounded-xl border-2 px-3 py-1.5 transition-[opacity,transform] duration-200",
            theme.fill,
            theme.onFill,
            dimmed && "opacity-50",
            active && "-translate-y-0.5",
          )}
        >
          <span className={cn("truncate font-semibold", large ? "text-lg" : "text-sm")}>
            {team.name}
          </span>
          <span className={cn("shrink-0 font-bold tabular-nums", large ? "text-xl" : "text-base")}>
            {team.score}
            {team.endgameTurnsLeft != null && (
              <span className="ml-1 text-xs font-medium opacity-80">· {team.endgameTurnsLeft} left</span>
            )}
          </span>
        </div>
      );
    })}
  </div>
);

export const HostedClocks = ({
  view,
  turn,
  game,
}: {
  view: HostedGameView;
  turn: number | null;
  game: number | null;
}) => {
  // Paused or waiting to start, the clocks stay up, frozen: the class sees the time that is left and
  // nothing moves on the page when play goes on. The turn banner says which it is.
  if (view.isOver || !view.timed) return null;
  return (
    <div className="flex flex-col items-center gap-1">
      {turn != null && view.turnSeconds && (
        <BoardTimer remainingMs={turn} totalSeconds={view.turnSeconds} lowAtMs={10_000} label={`${teamName(view, view.currentSeat)}'s turn`} />
      )}
      <p className="text-sm font-medium tabular-nums text-muted-foreground">
        {view.lastRound ? "Last round" : game != null ? `${formatClock(game)} left in the game` : null}
      </p>
    </div>
  );
};

const easeOut = [0.22, 1, 0.36, 1] as const;

/**
 * Whose turn it is, centred under the clocks in the Team's colour, and what they may do. When the
 * turn changes the new banner flies in from its Team's card in the strip above, and a ring in the
 * Team's colour spreads from it once — a change a whole classroom notices without reading. Pressing
 * Start game counts as a change, so the first Team is announced too.
 */
export const TurnBanner = ({ view, large = false }: { view: HostedGameView; large?: boolean }) => {
  const team = view.teams.find((t) => t.seat === view.currentSeat);
  if (view.isOver || !team) return null;
  const { title, action } = turnLines(view);
  const theme = TEAM_THEME[team.colour];
  // Which side of the strip the Team's card is on.
  const fromX = (view.teams.indexOf(team) - (view.teams.length - 1) / 2) * 120;

  return (
    <MotionConfig reducedMotion="user">
      {/* One grid cell for both, so the leaving banner and the arriving one overlap and nothing
          under them moves. */}
      <div aria-live="polite" className={cn("mx-auto grid w-full", large ? "max-w-xl" : "max-w-md")}>
        <AnimatePresence initial={false}>
          <motion.div
            key={view.waitingToStart ? "waiting" : team.seat}
            className="relative [grid-area:1/1]"
            initial={{ opacity: 0, x: fromX, y: -48, scale: 0.7 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15, ease: "easeIn" } }}
            transition={{ type: "spring", stiffness: 380, damping: 24, opacity: { duration: 0.15 } }}
          >
            <motion.span
              aria-hidden
              className={cn("absolute inset-0 rounded-xl", theme.dot)}
              initial={{ opacity: 0.6, scaleX: 1, scaleY: 1 }}
              animate={{ opacity: 0, scaleX: 1.15, scaleY: 1.6 }}
              transition={{ delay: 0.15, duration: 0.6, ease: easeOut }}
            />
            {/* The fill is translucent, so the page colour goes under it: the ring stays outside. */}
            <div className="relative rounded-xl bg-background">
              <div className={cn("rounded-xl border-2 px-4 py-2.5 text-center", theme.fill, theme.onFill)}>
                <p className={cn("truncate font-bold", large ? "text-2xl sm:text-3xl" : "text-lg sm:text-xl")}>{title}</p>
                <div className="grid">
                  <AnimatePresence initial={false}>
                    <motion.p
                      key={action}
                      className={cn(
                        "flex items-center justify-center gap-1.5 font-medium [grid-area:1/1]",
                        large ? "text-lg" : "text-sm",
                      )}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                    >
                      {view.isPaused && !view.waitingToStart && <Pause className="h-4 w-4" aria-hidden="true" />}
                      {action}
                    </motion.p>
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};

/**
 * What the last Guess was and what it came to: green with its points, or red. Red and green are Team
 * colours here too, so the mark and the word say it as well. A right one pops, a wrong one shakes. The
 * row keeps its height while empty, so the first Guess doesn't move the page.
 */
export const LastGuess = ({ view, large = false }: { view: HostedGameView; large?: boolean }) => {
  const guess = lastGuess(view);
  const Mark = guess?.isCorrect ? Check : X;
  return (
    <MotionConfig reducedMotion="user">
      <div aria-live="polite" className={cn("grid justify-items-center", large ? "min-h-12" : "min-h-10")}>
        <AnimatePresence initial={false}>
          {guess && (
            <motion.p
              key={guess.seq}
              className={cn(
                "flex max-w-full items-center gap-2 self-start rounded-lg border px-3 py-2 font-medium [grid-area:1/1]",
                large ? "text-lg" : "text-sm",
                guess.isCorrect ? GUESS_THEME.right : GUESS_THEME.wrong,
              )}
              initial={{ opacity: 0, scale: guess.isCorrect ? 0.8 : 1 }}
              animate={{ opacity: 1, scale: 1, x: guess.isCorrect ? 0 : [0, -8, 8, -5, 5, 0] }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.3, ease: "easeOut", opacity: { duration: 0.15 } }}
            >
              <Mark className="h-4 w-4 shrink-0" strokeWidth={3} aria-hidden="true" />
              <span className="min-w-0 break-words">{guess.text}</span>
              <span className="shrink-0 font-bold">{guess.isCorrect ? `+${guess.points}` : "Wrong"}</span>
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};

/** The final ranking — ties shown as ties. */
export const HostedRanking = ({ view, large = false }: { view: HostedGameView; large?: boolean }) => (
  <div className="space-y-3 text-center">
    <p className={cn("font-bold", large ? "text-3xl sm:text-4xl" : "text-2xl")}>{winnerLine(view.teams)}</p>
    <ol className="mx-auto max-w-md space-y-1.5">
      {rankTeams(view.teams).map((team) => (
        <li key={team.seat} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
          <span className="flex items-center gap-2">
            <span className="w-6 text-left font-semibold tabular-nums text-muted-foreground">{team.rank}.</span>
            <span aria-hidden className={cn("h-3 w-3 rounded-full", TEAM_THEME[team.colour].dot)} />
            <span className="font-semibold">{team.name}</span>
            {team.tied && <span className="text-xs text-muted-foreground">tied</span>}
          </span>
          <span className="font-bold tabular-nums">{team.score}</span>
        </li>
      ))}
    </ol>
  </div>
);

