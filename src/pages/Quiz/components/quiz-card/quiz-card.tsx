import { Check, Clapperboard } from "lucide-react";
import { useCallback } from "react";
import { PickHand } from "@/components/icons/solid-icons";
import { PICK_BADGE_LABEL, showsPickBadge } from "@/features/reports/components/pick-badge";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { cn } from "@/utils/cn";
import { categoryIcon } from "../category-icon";
import { CreatorAvatar } from "../creator-avatar";
import { DifficultyMeter, QuizCardFrame } from "./card-parts";
import { quizBadge, useQuizCardModel } from "./card-model";
import { QuizCoverArt } from "./quiz-cover-art";

interface QuizCardProps {
  quiz: QuizSummaryDTO;
  onClick?: (quiz: QuizSummaryDTO) => void;
  /** Load the cover eagerly — for the cards in the first viewport. */
  eager?: boolean;
}

/**
 * A single quiz in the catalogue (docs/quiz/quiz-card.md).
 *
 * Redesigned 2026-11-23 after looking at how real catalogues pick (Netflix, Airbnb, Framer,
 * Kahoot): the cover does the persuading, the text confirms, and colour is not decoration. So:
 *
 *  - **A cover on top** (16:10): the quiz's image, or — most quizzes have none — the category's
 *    drawing (cover-art/), or for a category without one its icon, on a muted field. A board with
 *    no image shows its miniature. Never a category colour.
 *  - **One badge a corner**: *Oxygen Pick* top-left, on a picked community quiz; *Played* or *New*
 *    top-right, never both.
 *    The size chip ("12 Qs" / "Board") sits bottom-right, always in the same place.
 *  - **Eyebrow, title, meta.** The category as icon + name in muted text, the title in the quiz
 *    font (`font-quiz`, the face the quiz is played in, so the card previews what it opens),
 *    then difficulty (bars + word), time limit and the creator's avatar.
 *  - **Neutral throughout.** The primary appears on hover (border tint) and focus (ring) only —
 *    it means "act here", so it can't also paint every card.
 *
 * The frame is a `<button>` (card-parts.tsx); nothing inside may be interactive.
 */
export function QuizCard({ quiz, onClick, eager = false }: QuizCardProps) {
  const { duration, difficultyRank } = useQuizCardModel(quiz);
  const isBoard = quiz.format === "Associations";
  const CategoryIcon = categoryIcon(quiz.category, quiz.categoryIcon);

  const handleSelect = useCallback(() => {
    onClick?.(quiz);
  }, [onClick, quiz]);

  return (
    <QuizCardFrame quiz={quiz} onSelect={handleSelect}>
      <QuizCover quiz={quiz} isBoard={isBoard} eager={eager} />

      <div className="flex flex-1 flex-col gap-1.5 p-3.5 sm:p-4">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CategoryIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{quiz.category}</span>
        </span>

        <h3 className="font-quiz text-lg font-bold leading-snug tracking-wide text-foreground line-clamp-2">
          {quiz.title}
        </h3>

        <div className="mt-auto flex items-center gap-2 pt-2 text-xs text-muted-foreground">
          <DifficultyMeter difficulty={quiz.difficulty} rank={difficultyRank} />
          {duration && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums" title="Time limit">
                {duration}
              </span>
            </>
          )}
          <span className="ml-auto">
            <CreatorAvatar name={quiz.user} imageUrl={quiz.userProfileImageUrl} />
          </span>
        </div>
      </div>

    </QuizCardFrame>
  );
}

/** The card's cover: the picture (`QuizCoverArt`), and the badges over it. */
function QuizCover({ quiz, isBoard, eager }: { quiz: QuizSummaryDTO; isBoard: boolean; eager: boolean }) {
  const badge = quizBadge(quiz);
  return (
    <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-muted dark:bg-foreground/[0.06]">
      <QuizCoverArt category={quiz.category} icon={quiz.categoryIcon} imageUrl={quiz.imageUrl} isBoard={isBoard} eager={eager} />

      {showsPickBadge(quiz) && (
        <span
          title="Picked by the Oxygen team for the main catalogue"
          className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary shadow-sm backdrop-blur-sm"
        >
          <PickHand size={12} />
          {PICK_BADGE_LABEL}
        </span>
      )}

      {badge && (
        <span
          title={badge === "Played" ? "You've finished this quiz" : "Added in the last two weeks"}
          className={cn(
            "absolute right-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shadow-sm",
            badge === "Played"
              ? "bg-background/90 text-muted-foreground backdrop-blur-sm"
              : "bg-primary text-primary-foreground"
          )}
        >
          {badge === "Played" && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
          {badge}
        </span>
      )}

      {/* A quiz with a Video question: video, and solo-only for now (ADR 0048). */}
      {quiz.hasWhatHappensNext && (
        <span
          title="Has Video questions — played solo for now"
          className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-background/90 px-1.5 py-0.5 text-[11px] font-semibold text-foreground shadow-sm backdrop-blur-sm"
        >
          <Clapperboard className="h-3 w-3" aria-hidden="true" />
          Video
        </span>
      )}

      <span
        aria-hidden="true"
        className={cn(
          "absolute bottom-2 right-2 rounded-md bg-background/90 px-1.5 py-0.5 text-[11px] font-semibold text-foreground shadow-sm backdrop-blur-sm",
          "tabular-nums"
        )}
      >
        {isBoard ? "Board" : `${quiz.questionCount} Qs`}
      </span>
    </div>
  );
}
