import { Check, Lightbulb } from "lucide-react";

import { QuizCoverArt } from "@/pages/Quiz/components/quiz-card/quiz-cover-art";
import { quizSizeLabel } from "@/pages/Quiz/components/quiz-card/card-model";
import type { SelectedQuiz } from "@/types/quiz-types";
import { cn } from "@/utils/cn";
import { isDuelPick } from "../../utils/lobby-start";

interface QuizSuggestionCardProps {
  quiz: SelectedQuiz;
  /** This quiz is the lobby's current pick. */
  picked: boolean;
  /** Host only: play this one. Without it the card is something to look at. */
  onPick?: (quiz: SelectedQuiz) => void;
}

/**
 * A suggested quiz in the lobby chat (docs/quiz/multiplayer.md §4.6): the picker's card, small
 * enough for a bubble. For the host the whole card is the button; what pressing it does is written
 * on it, because a card in a chat doesn't look pressable by itself.
 */
export const QuizSuggestionCard = ({ quiz, picked, onPick }: QuizSuggestionCardProps) => {
  const isBoard = isDuelPick(quiz);
  const { count, label } = quizSizeLabel({
    format: isBoard ? "Associations" : "Classic",
    questionCount: quiz.questionCount ?? 0,
  });
  const facts = [quiz.category, quiz.difficulty, isBoard ? "Board" : count ? `${count} ${label}` : null]
    .filter(Boolean)
    .join(" · ");
  const canPick = Boolean(onPick) && !picked;

  const body = (
    <>
      <span className="relative w-16 shrink-0 overflow-hidden">
        <span className="absolute inset-0">
          <QuizCoverArt
            category={quiz.category ?? ""}
            icon={quiz.categoryIcon}
            imageUrl={quiz.imageUrl}
            isBoard={isBoard}
          />
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 p-2.5">
        <span className="line-clamp-2 text-sm font-bold leading-snug text-foreground">{quiz.title}</span>
        <span className="truncate text-xs text-muted-foreground">{facts}</span>
        {picked ? (
          <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary animate-in fade-in-0 duration-200">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Picked
          </span>
        ) : (
          canPick && <span className="mt-1 text-xs font-semibold text-primary group-hover/suggestion:underline">Pick this quiz</span>
        )}
      </span>
    </>
  );
  const className = cn(
    "flex min-h-[4.5rem] w-72 max-w-full overflow-hidden rounded-lg border bg-card text-left transition-colors duration-200",
    picked ? "border-primary" : "border-border dark:border-foreground/15"
  );

  return (
    <span className="flex min-w-0 flex-col gap-1.5 animate-in fade-in-0 duration-200">
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
        Suggested a quiz
      </span>
      {canPick ? (
        <button
          type="button"
          onClick={() => onPick?.(quiz)}
          aria-label={`Pick this quiz: ${quiz.title}`}
          className={cn(
            className,
            "group/suggestion hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          )}
        >
          {body}
        </button>
      ) : (
        <span className={className}>{body}</span>
      )}
    </span>
  );
};
