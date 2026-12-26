import { motion } from "framer-motion";
import { Trophy } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/utils/cn";
import { initialsFromName } from "@/pages/Quiz/components/quiz-palette";
import type { MatchPlayer } from "../../api/get-quiz-session";
import { matchOutcome, placeOf } from "./match-outcome";
import { entranceMode, scoreCardEntrance, statEntrance } from "./results-motion";

/**
 * The results page's Overview for a match (docs/quiz/multiplayer.md §7.5): where you came, then
 * everyone. A score out of 100 on its own is the single-player answer — in a match the question is
 * who won — and *Time taken* is the match's shared clock, the same for everybody.
 */
export function MatchOverview({
  players,
  ownSessionId,
  totalQuestions,
  entrance,
}: {
  /** Highest score first, as the API sends them. */
  players: MatchPlayer[];
  ownSessionId: string;
  totalQuestions: number;
  entrance: boolean;
}) {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const mode = entranceMode(entrance, reduceMotion);
  const outcome = matchOutcome(players, ownSessionId);
  const top = Math.max(1, ...players.map((p) => p.totalScore));

  return (
    <div className="space-y-3 sm:space-y-4">
      {outcome && (
        <motion.div {...scoreCardEntrance(mode)}>
          <Card className="overflow-hidden bg-primary" variant="lifted">
            <CardContent className="py-6 text-center text-white sm:py-[clamp(1rem,7dvh-2rem,3rem)]">
              <Trophy className="mx-auto mb-2 h-8 w-8 sm:h-[clamp(2rem,5dvh,3.5rem)] sm:w-[clamp(2rem,5dvh,3.5rem)]" aria-hidden="true" />
              <h2 className="text-4xl font-black tracking-tight sm:text-[clamp(2.5rem,9dvh,5rem)] sm:leading-tight">{outcome.headline}</h2>
              {outcome.detail && <p className="mt-1.5 text-sm font-medium sm:text-lg">{outcome.detail}</p>}
            </CardContent>
          </Card>
        </motion.div>
      )}

      <motion.ol {...statEntrance(mode, 0)} aria-label="Final standings" className="space-y-2">
        {players.map((player) => {
          const isYou = player.sessionId === ownSessionId;
          return (
            <li
              key={player.sessionId}
              className={cn(
                "flex items-center gap-3 rounded-xl border p-3",
                isYou ? "border-primary bg-primary/5" : "border-border bg-card",
              )}
            >
              <span className="w-6 shrink-0 text-center text-lg font-bold tabular-nums text-muted-foreground">
                {placeOf(player, players)}
              </span>
              <Avatar>
                {player.profileImageUrl && <AvatarImage src={player.profileImageUrl} alt="" className="object-cover" />}
                <AvatarFallback>{initialsFromName(player.username)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold">{player.username}</span>
                  {isYou && (
                    <span className="rounded bg-muted px-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                      You
                    </span>
                  )}
                  {player.isWinner && <Trophy className="h-4 w-4 shrink-0 text-yellow-500" aria-label="Winner" />}
                </div>
                <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn("h-full rounded-full", isYou ? "bg-primary" : "bg-foreground/25")}
                    style={{ width: `${(player.totalScore / top) * 100}%` }}
                  />
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="font-bold">
                  {player.totalScore.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">pts</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {player.leftEarly ? "Left early" : `${player.correctAnswers}/${totalQuestions} correct`}
                </p>
              </div>
            </li>
          );
        })}
      </motion.ol>
    </div>
  );
}
