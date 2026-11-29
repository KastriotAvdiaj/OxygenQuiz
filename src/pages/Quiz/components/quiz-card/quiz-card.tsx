import { Clapperboard } from "lucide-react";
import { useCallback, useState } from "react";
import { PickHand } from "@/components/icons/solid-icons";
import { PICK_BADGE_LABEL, showsPickBadge } from "@/features/reports/components/pick-badge";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { cn } from "@/utils/cn";
import { categoryIcon } from "../category-icon";
import { CategoryCover } from "../cover-art";
import { hasCategoryCover } from "../cover-art/rules";
import { CreatorAvatar } from "../creator-avatar";
import { DifficultyMeter, QuizCardFrame } from "./card-parts";
import { useQuizCardModel } from "./card-model";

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
 *  - **At most one badge**, on the cover's top-left: *Oxygen Pick* on a picked community quiz.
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
  const CategoryIcon = categoryIcon(quiz.category);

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

/**
 * The card's cover: the quiz's image, or its stand-in — the category's drawing, or its icon where
 * there is no drawing, on the same muted field. All in one ink with one primary detail, so a grid
 * of quizzes without images reads as one collection rather than a rainbow. An image that fails to
 * load falls back to the stand-in too.
 */
function QuizCover({ quiz, isBoard, eager }: { quiz: QuizSummaryDTO; isBoard: boolean; eager: boolean }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(quiz.imageUrl) && !failed;
  const CategoryIcon = categoryIcon(quiz.category);

  return (
    <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-muted dark:bg-foreground/[0.06]">
      {showImage ? (
        <img
          src={quiz.imageUrl}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
        />
      ) : (
        <span aria-hidden="true" className="flex h-full w-full items-center justify-center text-muted-foreground/60">
          {isBoard ? (
            <BoardGlyph />
          ) : hasCategoryCover(quiz.category) ? (
            <CategoryCover
              category={quiz.category}
              className="h-full w-full transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none"
            />
          ) : (
            <CategoryIcon
              className="h-10 w-10 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none sm:h-12 sm:w-12"
              strokeWidth={1.5}
            />
          )}
        </span>
      )}

      {showsPickBadge(quiz) && (
        <span
          title="Picked by the Oxygen team for the main catalogue"
          className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary shadow-sm backdrop-blur-sm"
        >
          <PickHand size={12} />
          {PICK_BADGE_LABEL}
        </span>
      )}

      {/* A quiz with a What happens next? question: video, and solo-only for now (ADR 0048). */}
      {quiz.hasWhatHappensNext && (
        <span
          title="Has What happens next? questions — played solo for now"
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

/**
 * A board in miniature — four columns of four tiles and the Final as a bar under them — the
 * cover of a board with no image, so a board reads as a different kind of thing before anyone
 * reads a word. In the cover's muted ink, like the category icons.
 */
function BoardGlyph() {
  return (
    <span className="flex flex-col gap-1 transition-transform duration-300 group-hover:-rotate-3 motion-reduce:transition-none">
      <span className="grid grid-cols-4 gap-1">
        {Array.from({ length: 16 }, (_, i) => (
          <span key={i} className="h-2.5 w-2.5 rounded-[2px] bg-current opacity-40 sm:h-3 sm:w-3" />
        ))}
      </span>
      <span className="h-2 w-full rounded-[2px] bg-current" />
    </span>
  );
}
