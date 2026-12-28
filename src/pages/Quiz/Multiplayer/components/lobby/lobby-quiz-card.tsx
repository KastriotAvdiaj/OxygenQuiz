import { Check } from "lucide-react";

import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { QuizStatusBadge } from "@/pages/Dashboard/Pages/Quiz/components/quiz-view/quiz-status-badge";
import { categoryIcon } from "@/pages/Quiz/components/category-icon";
import { CreatorAvatar } from "@/pages/Quiz/components/creator-avatar";
import { useQuizCardModel } from "@/pages/Quiz/components/quiz-card/card-model";
import { DifficultyMeter } from "@/pages/Quiz/components/quiz-card/card-parts";
import { QuizCoverArt } from "@/pages/Quiz/components/quiz-card/quiz-cover-art";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { cn } from "@/utils/cn";

/** The picker's grid; the skeletons use it too, so the cards land where they stood. */
const LOBBY_QUIZ_GRID = "grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2";

interface LobbyQuizCardProps {
  quiz: QuizSummaryDTO;
  /** The lobby's current pick. */
  selected: boolean;
  /** In the host's own list: the author is always them, so the status takes that place. */
  own: boolean;
  onSelect: (quiz: QuizSummaryDTO) => void;
}

/**
 * A quiz in the lobby's picker: the catalogue card (docs/quiz/quiz-card.md) lying down. The same
 * cover, category line, title face and difficulty bars, so a quiz is recognised from
 * `/choose-quiz` — but with the cover beside the text, because a host is choosing from a dialog and
 * needs to compare several at once.
 */
export const LobbyQuizCard = ({ quiz, selected, own, onSelect }: LobbyQuizCardProps) => {
  const { duration, difficultyRank, sizeLabel } = useQuizCardModel(quiz);
  const CategoryIcon = categoryIcon(quiz.category, quiz.categoryIcon);
  const size = sizeLabel.count === null ? sizeLabel.label : `${sizeLabel.count} ${sizeLabel.label}`;
  // A quiz with a Video question is solo-only for now (ADR 0048): shown, so the host isn't left
  // wondering where it went, but not choosable. The hub refuses it too
  // (WhatHappensNextRules.SoloOnlyMessage).
  const soloOnly = Boolean(quiz.hasWhatHappensNext);

  return (
    <button
      type="button"
      disabled={soloOnly}
      aria-pressed={selected}
      aria-label={`${quiz.title} — ${quiz.category || "Uncategorized"}, ${quiz.difficulty}, ${size}, by ${quiz.user}${
        soloOnly ? ". Solo only, it has Video questions" : ""
      }`}
      onClick={() => onSelect(quiz)}
      className={cn(
        "group flex h-full w-full overflow-hidden rounded-xl border bg-card text-left",
        "shadow-[0_1px_2px_hsl(var(--foreground)/0.05),0_2px_8px_-3px_hsl(var(--foreground)/0.10)]",
        "transition-[transform,box-shadow,border-color] duration-200 motion-reduce:transition-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-not-allowed disabled:opacity-60",
        "enabled:hover:-translate-y-0.5 enabled:hover:shadow-[0_6px_20px_-8px_hsl(var(--foreground)/0.18)] enabled:active:translate-y-0",
        selected
          ? "border-primary ring-1 ring-primary"
          : "border-border enabled:hover:border-primary/40 dark:border-foreground/15"
      )}
    >
      <span className="relative w-28 shrink-0 overflow-hidden bg-muted dark:bg-foreground/[0.06] sm:w-36">
        {/* Out of the flow, so the text decides the card's height and a tall photo can't. */}
        <span className="absolute inset-0">
          <QuizCoverArt
            category={quiz.category}
            icon={quiz.categoryIcon}
            imageUrl={quiz.imageUrl}
            isBoard={quiz.format === "Associations"}
          />
        </span>
        {selected && (
          <span className="absolute left-2 top-2 rounded-full bg-primary p-1 text-primary-foreground shadow-sm animate-in fade-in-0 zoom-in-75 duration-200">
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
          </span>
        )}
      </span>

      <span className="flex min-h-[7rem] min-w-0 flex-1 flex-col gap-1 p-3 sm:p-3.5">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CategoryIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{quiz.category || "Uncategorized"}</span>
          {own ? (
            quiz.status !== "Public" && <QuizStatusBadge status={quiz.status} />
          ) : (
            <CreatorAvatar name={quiz.user} imageUrl={quiz.userProfileImageUrl} />
          )}
        </span>

        <span className="line-clamp-2 font-quiz text-base font-bold leading-snug tracking-wide text-foreground">
          {quiz.title}
        </span>

        <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1.5 text-xs text-muted-foreground">
          {soloOnly ? (
            "Solo only — has Video questions"
          ) : (
            <>
              <DifficultyMeter difficulty={quiz.difficulty} rank={difficultyRank} />
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{size}</span>
              {duration && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums" title="Time limit">
                    {duration}
                  </span>
                </>
              )}
            </>
          )}
        </span>
      </span>
    </button>
  );
};

/** The first page on its way, in the shape of what is coming (docs/development/loading-states.md §2.1). */
export const LobbyQuizGridSkeleton = ({ count = 6 }: { count?: number }) => (
  <SkeletonGroup label="Loading quizzes" className={LOBBY_QUIZ_GRID}>
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="flex overflow-hidden rounded-xl border border-border bg-card dark:border-foreground/15">
        <Skeleton className="w-28 shrink-0 rounded-none sm:w-36" />
        <div className="flex min-h-[7rem] flex-1 flex-col gap-2 p-3 sm:p-3.5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="mt-auto h-3 w-3/5" />
        </div>
      </div>
    ))}
  </SkeletonGroup>
);

export const LobbyQuizGrid = ({ children }: { children: React.ReactNode }) => (
  <div className={LOBBY_QUIZ_GRID}>{children}</div>
);
