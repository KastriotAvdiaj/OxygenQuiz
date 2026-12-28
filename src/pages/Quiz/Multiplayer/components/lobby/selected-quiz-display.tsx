import { EditPencil } from "@/components/icons/edit-pencil";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Button } from "@/components/ui/button";
import type { SelectedQuiz } from "../../hooks/use-lobby-connection";
import { isDuelPick } from "../../utils/lobby-start";
import { CategoryCover } from "@/pages/Quiz/components/cover-art";
import { cn } from "@/utils/cn";

interface SelectedQuizDisplayProps {
  selectedQuiz: SelectedQuiz | null;
  isHost: boolean;
  /** Host only — opens the browse dialog, from the empty state's button and "Change". */
  onBrowse?: () => void;
}

/** Category / difficulty / length chips. Difficulties are user-defined here, so no colour map. */
const MetaChip = ({ children }: { children: string }) => (
  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground lg:text-[11px]">
    {children}
  </span>
);

const Label = ({ children }: { children: ReactNode }) => (
  <div className="mb-1 flex min-h-[1.5rem] items-center justify-between gap-2">
    <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
      Selected quiz
    </p>
    {children}
  </div>
);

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
          "h-14 w-14 overflow-hidden rounded-xl border-2 border-background bg-muted shadow-md lg:h-20 lg:w-20",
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
    const canChoose = isHost && onBrowse;
    return (
      <div className="group flex flex-1 flex-col items-center justify-center gap-4 py-4 text-center animate-in fade-in-0 duration-200">
        <QuizFan />
        <p className="text-sm font-semibold text-foreground lg:text-base">
          {canChoose ? "What are we playing?" : "The host is choosing a quiz…"}
        </p>
        {canChoose && (
          <LiftedButton
            type="button"
            onClick={onBrowse}
            outerClassName="w-full max-w-[16rem]"
            className="flex w-full items-center justify-center gap-2"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Choose a quiz
          </LiftedButton>
        )}
      </div>
    );
  }

  const questionCount = selectedQuiz.questionCount ?? 0;
  const chips = [
    selectedQuiz.category,
    selectedQuiz.difficulty,
    // A Board has no questions — it's played as a Duel (docs/quiz/associations.md §10).
    isDuelPick(selectedQuiz)
      ? "Board · duel for 2"
      : questionCount > 0
        ? `${questionCount} ${questionCount === 1 ? "question" : "questions"}`
        : null,
  ].filter((chip): chip is string => Boolean(chip));

  return (
    <div className="min-w-0 animate-in fade-in-0 duration-200">
      {/* The "Selected quiz" caption sits above the card rather than inside it — the card is the
          quiz, and captioning it from outside keeps the card itself to just the real content. */}
      <Label>
        {isHost && onBrowse && (
          <Button
            type="button"
            size="none"
            variant="ghost"
            onClick={onBrowse}
            className="h-6 gap-1 rounded-md px-2 text-[11px] text-muted-foreground hover:text-primary"
          >
            <EditPencil className="h-3 w-3" />
            Change
          </Button>
        )}
      </Label>

      <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5 lg:p-3">
        <p className="truncate font-quiz text-sm font-bold tracking-wide text-foreground lg:text-base">
          {selectedQuiz.title}
        </p>
        {chips.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {chips.map((chip) => (
              <MetaChip key={chip}>{chip}</MetaChip>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
