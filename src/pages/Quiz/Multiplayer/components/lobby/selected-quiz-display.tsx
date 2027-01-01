import { EditPencil } from "@/components/icons/edit-pencil";
import { Lightbulb, Search } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import type { SelectedQuiz } from "../../hooks/use-lobby-connection";
import { isDuelPick } from "../../utils/lobby-start";
import { categoryIcon } from "@/pages/Quiz/components/category-icon";
import { difficultyRank, quizSizeLabel } from "@/pages/Quiz/components/quiz-card/card-model";
import { DifficultyMeter } from "@/pages/Quiz/components/quiz-card/card-parts";
import { QuizCoverArt } from "@/pages/Quiz/components/quiz-card/quiz-cover-art";
import { secondsToMinutes } from "@/pages/Quiz/components/quiz-duration";
import { CategoryCover } from "@/pages/Quiz/components/cover-art";
import { cn } from "@/utils/cn";

interface SelectedQuizDisplayProps {
  selectedQuiz: SelectedQuiz | null;
  isHost: boolean;
  /** Opens the picker: *Choose* and *Change* for the host, *Suggest* for everyone else. */
  onBrowse?: () => void;
}

/**
 * The pick, as the catalogue's card (docs/quiz/quiz-card.md §1a): the cover everyone will recognise
 * it by, its category, title, difficulty and size. Not a button — changing it is the button above.
 */
const PickedQuizCard = ({ quiz }: { quiz: SelectedQuiz }) => {
  const isBoard = isDuelPick(quiz);
  const CategoryIcon = categoryIcon(quiz.category ?? "", quiz.categoryIcon);
  const { count, label } = quizSizeLabel({
    format: isBoard ? "Associations" : "Classic",
    questionCount: quiz.questionCount ?? 0,
  });
  const facts = [
    // A Board has no questions — it's played as a Duel (docs/quiz/associations.md §10).
    isBoard ? "Board · duel for 2" : count ? `${count} ${label}` : null,
    quiz.timeLimitInSeconds ? secondsToMinutes(quiz.timeLimitInSeconds) : null,
  ].filter((fact): fact is string => fact !== null);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm dark:border-foreground/15">
      {/* The cover gives way on a short laptop, and goes on the shortest: the title and the size are
          what the players need, and they should fit without scrolling. */}
      <div className="h-40 overflow-hidden bg-muted dark:bg-foreground/[0.06] lg:h-[clamp(4.5rem,34dvh-11rem,12rem)] lg:[@media(max-height:719px)]:hidden">
        <QuizCoverArt
          category={quiz.category ?? ""}
          icon={quiz.categoryIcon}
          imageUrl={quiz.imageUrl}
          isBoard={isBoard}
          fit="meet"
          eager
        />
      </div>
      <div className="space-y-1 p-3 lg:p-3.5">
        {quiz.category && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <CategoryIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{quiz.category}</span>
          </p>
        )}
        <p className="line-clamp-2 font-quiz text-base font-bold leading-snug tracking-wide text-foreground lg:text-lg lg:leading-snug">
          {quiz.title}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-muted-foreground">
          {quiz.difficulty && (
            <DifficultyMeter difficulty={quiz.difficulty} rank={difficultyRank(quiz.difficulty)} />
          )}
          {facts.map((fact, i) => (
            <span key={fact} className="flex items-center gap-2 tabular-nums">
              {(i > 0 || quiz.difficulty) && <span aria-hidden="true">·</span>}
              {fact}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
};

/** Three of the catalogue's covers, fanned like a hand of cards. Hovering the prompt spreads them. */
const FAN = [
  { category: "Geography", className: "-rotate-12 translate-y-1.5 group-hover:-translate-x-1.5 group-hover:-rotate-[16deg]" },
  { category: "Film", className: "z-10 -mx-3 group-hover:-translate-y-1" },
  { category: "Science", className: "rotate-12 translate-y-1.5 group-hover:translate-x-1.5 group-hover:rotate-[16deg]" },
];

const QuizFan = () => (
  <div aria-hidden="true" className="flex items-center justify-center">
    {FAN.map(({ category, className }) => (
      <span
        key={category}
        className={cn(
          "h-20 w-20 overflow-hidden rounded-xl border-2 border-background bg-muted shadow-md",
          "transition-transform duration-300 ease-out motion-reduce:transition-none dark:border-foreground/20",
          className
        )}
      >
        <CategoryCover category={category} className="h-full w-full" />
      </span>
    ))}
  </div>
);

export const SelectedQuizDisplay = ({
  selectedQuiz,
  isHost,
  onBrowse,
}: SelectedQuizDisplayProps) => {
  // Nothing picked: the lobby's next step, so it fills the panel. The host's button is the one way
  // in — LobbyActions stays out of it until there is a quiz.
  if (!selectedQuiz) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center py-4 text-center animate-in fade-in-0 duration-200">
        {/* The covers and the line press the button too: it dips with them (`group`), so they have to
            do what it does. The click is handled here once — the button's own bubbles up, keyboard
            included — and the button stays the control that is named and focused. */}
        <div
          onClick={onBrowse}
          className={cn(
            "group flex w-full max-w-[16rem] flex-col items-center gap-5 lg:gap-4",
            onBrowse && "cursor-pointer"
          )}
        >
          <QuizFan />
          <p className="text-base font-semibold text-foreground">
            {isHost ? "What are we playing?" : "The host is choosing a quiz…"}
          </p>
          {onBrowse && (
            // Muted for a guest: suggesting is on offer, not the step the lobby is waiting for.
            <LiftedButton
              type="button"
              liftColor={isHost ? undefined : "muted"}
              outerClassName="w-full"
              className={cn(
                "flex w-full items-center justify-center gap-2",
                !isHost && "bg-muted text-foreground"
              )}
            >
              {isHost ? (
                <Search className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Lightbulb className="h-4 w-4" aria-hidden="true" />
              )}
              {isHost ? "Choose a quiz" : "Suggest a quiz"}
            </LiftedButton>
          )}
        </div>
      </div>
    );
  }

  return (
    // Keyed by the quiz, so a changed pick fades in rather than swapping under the reader.
    <div key={selectedQuiz.id} className="min-w-0 animate-in fade-in-0 duration-300">
      <div className="mb-2 flex min-h-9 items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Selected quiz</p>
        {onBrowse && (
          <LiftedButton
            type="button"
            size="sm"
            liftColor="muted"
            onClick={onBrowse}
            className="flex items-center gap-2 bg-muted text-foreground"
          >
            {isHost ? (
              <EditPencil className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isHost ? "Change" : "Suggest"}
          </LiftedButton>
        )}
      </div>
      <PickedQuizCard quiz={selectedQuiz} />
    </div>
  );
};
