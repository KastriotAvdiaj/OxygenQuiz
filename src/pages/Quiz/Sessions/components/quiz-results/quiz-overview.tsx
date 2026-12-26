// src/components/quiz/QuizOverview.tsx

import type { ReactNode } from "react";
import { Check, Clock, Target, Trophy, X, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { QuizSession } from "../../../../../types/quiz-session-types";
import {
  calculateQuizStats,
  formatDuration,
} from "./quiz-session-utils";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import { useMediaQuery } from "@/hooks/use-media-query";
import { CountUp } from "./count-up";
import {
  entranceMode,
  type EntranceMode,
  pillEntrance,
  SCORE_COUNT_AT,
  SCORE_COUNT_S,
  scoreCardEntrance,
  scoreLandingPop,
  STAT_COUNT_S,
  statEntrance,
  STATS_AT,
} from "./results-motion";

interface QuizOverviewProps {
  session: QuizSession;
  /** Play the results entrance (results-motion.ts) — once per visit, not on every return to the tab. */
  entrance?: boolean;
}

/** How many went one way, with its mark: "3 Correct". */
const Count = ({
  mode,
  index,
  icon: Icon,
  tone,
  children,
}: {
  mode: EntranceMode;
  index: number;
  icon: LucideIcon;
  /** The icon's colour, in its white circle. */
  tone: string;
  children: ReactNode;
}) => (
  <motion.li {...pillEntrance(mode, index)} className="flex items-center gap-2 tabular-nums">
    <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-full bg-white ${tone}`}>
      <Icon className="h-4 w-4" strokeWidth={3} />
    </span>
    <span>{children}</span>
  </motion.li>
);

const Stat = ({
  mode,
  index,
  icon: Icon,
  label,
  children,
}: {
  mode: EntranceMode;
  index: number;
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) => (
  <motion.div {...statEntrance(mode, index)} className="min-w-0 px-3 py-3 text-center sm:py-[clamp(0.5rem,4dvh-1rem,1.75rem)]">
    <dt className="flex items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground sm:text-base">
      <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
      {label}
    </dt>
    <dd className="mt-0.5 text-xl font-bold tabular-nums sm:text-[clamp(1.375rem,3.6dvh,2.25rem)] sm:leading-tight">{children}</dd>
  </motion.div>
);

/**
 * From `sm` the sizes follow the screen's **height** (`dvh`, clamped): on a laptop or tablet the whole
 * overview is on screen, large where there is room and smaller where there isn't, and never scrolls
 * (docs/quiz/quiz-playing-architecture.md §3c). A phone keeps fixed sizes.
 */
export function QuizOverview({ session, entrance = false }: QuizOverviewProps) {
  // Read synchronously (motion.md, "Page entrances") — the entrance must not change course mid-flight.
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const mode = entranceMode(entrance, reduceMotion);
  const counts = mode === "full";
  const stats = calculateQuizStats(session);
  const timeTaken =
    session.endTime && session.startTime
      ? new Date(session.endTime).getTime() -
        new Date(session.startTime).getTime()
      : 0;

  return (
    <div className="space-y-3 sm:space-y-[clamp(0.75rem,2dvh,1.25rem)]">
      <motion.div {...scoreCardEntrance(mode)}>
      <Card
        className="relative overflow-hidden bg-primary color-white"
        variant="lifted"
      >
        <div className="absolute top-3 right-3">
          <Badge
            variant="outline"
            className="bg-background/50 backdrop-blur-sm text-xs"
          >
            {session.category}
          </Badge>
        </div>

        <CardContent className="px-4 py-5 sm:py-[clamp(0.75rem,7dvh-2rem,3rem)] text-center text-white">
          <div className="inline-flex items-center justify-center mb-2 rounded-full">
            <Trophy className="h-7 w-7 sm:h-[clamp(1.75rem,5dvh,3.5rem)] sm:w-[clamp(1.75rem,5dvh,3.5rem)]" />
          </div>

          <h2 className="text-base sm:text-[clamp(1rem,2.5dvh,1.5rem)] font-medium uppercase tracking-wider mb-0.5">
            Final Score
          </h2>

          <div className="flex items-baseline justify-center gap-1">
            <motion.span
              {...scoreLandingPop(mode)}
              className="inline-block text-6xl sm:text-[clamp(3.5rem,22dvh-4rem,9rem)] font-black tracking-tighter leading-none tabular-nums"
            >
              <CountUp value={stats.normalizedScore} play={counts} delay={SCORE_COUNT_AT} duration={SCORE_COUNT_S} />
            </motion.span>
            <span className="text-xl sm:text-[clamp(1.5rem,5dvh-0.5rem,2.5rem)] font-medium">/ 100</span>
          </div>

          {/* White on the card, each with the answers' own mark (answer-option.tsx). They were pills in
              green, red and yellow until 2026-12-26: coloured text on the blue was under 2:1. */}
          <ul className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-base font-bold sm:gap-x-8 sm:text-[clamp(1.125rem,2.8dvh,1.625rem)]">
            <Count mode={mode} index={0} icon={Check} tone="text-emerald-700">
              {stats.correctAnswers} Correct
            </Count>
            <Count mode={mode} index={1} icon={X} tone="text-red-600">
              {stats.incorrectAnswers} Incorrect
            </Count>
            {/* The score is correct ÷ all questions, so the ones that ran out count too — without
                this, 3 correct and 1 incorrect read as 43 / 100 with no reason given. */}
            {stats.timeoutAnswers > 0 && (
              <Count mode={mode} index={2} icon={Clock} tone="text-amber-700">
                {stats.timeoutAnswers} Timed out
              </Count>
            )}
          </ul>
        </CardContent>
      </Card>
      </motion.div>

      {/* One panel split by a line, with an edge you can see, and flat: the score above is the raised
          thing on this page, and two more would compete with it. */}
      <dl className="grid grid-cols-2 divide-x divide-foreground/15 rounded-xl border-2 border-foreground/15 bg-card dark:divide-foreground/20 dark:border-foreground/20">
        <Stat mode={mode} index={0} icon={Target} label="Raw score">
          <CountUp value={stats.rawTotalScore} play={counts} delay={STATS_AT} duration={STAT_COUNT_S} /> pts
        </Stat>
        <Stat mode={mode} index={1} icon={Clock} label="Time taken">
          {formatDuration(timeTaken)}
        </Stat>
      </dl>
    </div>
  );
}
