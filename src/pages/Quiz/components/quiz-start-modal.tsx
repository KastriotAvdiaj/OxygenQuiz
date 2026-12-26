import { forwardRef, useRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { ReportButton } from "@/features/reports/components/report-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Play, Presentation, Link2, Flag } from "lucide-react";
import { CreatorAvatar } from "./creator-avatar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/utils/cn";
import { useNavigate } from "react-router-dom";
import { useUser } from "@/lib/Auth";
import { canHost as hasHostRole } from "@/lib/authorization";
import type { QuizSummaryDTO } from "@/types/quiz-types";
import { secondsToMinutes } from "./quiz-duration";
import { categoryIcon } from "./category-icon";
import { difficultyRank } from "./quiz-card/card-model";
import { DifficultyMeter } from "./quiz-card/card-parts";
import { QuizCoverArt } from "./quiz-card/quiz-cover-art";
import { LiftedButton } from "@/common/LiftedButton";
import { useCopyQuizLink } from "@/pages/Dashboard/Pages/Quiz/api/use-copy-quiz-link";

// Single-player only — multiplayer hosting starts inside the lobby, never from
// this modal (the old mode="multiplayer" branch was unreachable).
interface QuizStartModalProps {
  quiz: QuizSummaryDTO;
  isOpen: boolean;
  onClose: () => void;
  onStartQuiz: (quizId: number) => void;
}

export function QuizStartModal({
  quiz,
  isOpen,
  onClose,
  onStartQuiz,
}: QuizStartModalProps) {
  const isBoard = quiz.format === "Associations";
  const CategoryIcon = categoryIcon(quiz.category, quiz.categoryIcon);

  // Teachers and SuperAdmins may host a board for a class (docs/quiz/classroom.md, C16).
  const navigate = useNavigate();
  const { data: user } = useUser();
  const canHost = isBoard && hasHostRole(user?.roles);
  // Public only: its link is the quiz listing (docs/quiz/quiz-listing.md). The modal also opens for
  // an Unlisted quiz reached through a share link, whose only link is the one already in hand.
  const canCopyLink = quiz.status === "Public";
  const quizLink = useCopyQuizLink();

  // The dialog focuses its first focusable element on open — now the copy-link icon, which then
  // shows a focus ring and its tooltip. Start Quiz is what this dialog is for, so it gets focus:
  // Enter starts the quiz.
  const startRef = useRef<HTMLButtonElement>(null);

  const handleStartQuiz = () => {
    onStartQuiz(quiz.id);
    onClose();
  };

  const formatDate = (date: string | Date) => {
    if (!date) return "Unknown";
    const dateObj = typeof date === "string" ? new Date(date) : date;
    return dateObj.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* The catalogue card, opened (2026-12-22): the same cover, category line and difficulty bars,
          so the dialog is recognisably the quiz that was pressed. Neutral, like the card — it wore the
          category's colour until then, on its edge, its badge and Start Quiz, which put a differently
          coloured dialog over a blue page and made the app's main button change colour with the
          subject (docs/entities/category-palettes.md §2). Start Quiz is the one strong colour.

          The ModeCard silhouette stays — 2px border, 2xl radius, a flat `0 4px 0` edge — as the
          surface's depth only: a dialog stays put, so there is no hover transform.

          max-h + inner scroll: long titles/descriptions must not push the CTA off small screens —
          the body scrolls instead (85dvh tracks the visible mobile viewport). */}
      <DialogContent
        className="sm:max-w-lg mx-auto rounded-2xl border-2 border-border dark:border-2 dark:border-border bg-card font-quiz p-0 overflow-hidden gap-0 shadow-[0_4px_0_0_hsl(var(--lift-muted))] max-h-[85vh] supports-[height:1dvh]:max-h-[85dvh] flex flex-col"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          startRef.current?.focus();
        }}
      >
        <div className="overflow-y-auto">
          {/* Hidden on a screen too short for it (a phone on its side): Start comes first. */}
          <div className="h-36 w-full overflow-hidden bg-muted dark:bg-foreground/[0.06] sm:h-48 [@media(max-height:500px)]:hidden">
            <QuizCoverArt category={quiz.category} icon={quiz.categoryIcon} imageUrl={quiz.imageUrl} isBoard={isBoard} eager fit="meet" />
          </div>

          <div className="space-y-5 p-5 sm:p-7">
            <DialogHeader className="space-y-2.5 text-left">
              {/* The card's eyebrow and meter. With no cover above, the padding keeps this clear of
                  the corner icons. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-app text-sm font-medium text-muted-foreground [@media(max-height:500px)]:pr-28">
                <span className="inline-flex items-center gap-1.5">
                  <CategoryIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {quiz.category}
                </span>
                <span aria-hidden="true">·</span>
                <DifficultyMeter difficulty={quiz.difficulty} rank={difficultyRank(quiz.difficulty)} />
              </div>

              <DialogTitle className="text-xl sm:text-3xl font-bold leading-tight text-foreground tracking-wider">
                {quiz.title}
              </DialogTitle>

              {quiz.description && (
                <DialogDescription className="font-app text-sm sm:text-base text-muted-foreground leading-relaxed">
                  {quiz.description}
                </DialogDescription>
              )}
            </DialogHeader>

            {/* The two facts that decide whether to play now — how much, how long — at one size. The
                count alone was huge until 2026-12-22, with the time a small print line under it. */}
            <dl className="grid grid-cols-2 divide-x divide-border rounded-xl border border-border py-3 dark:divide-foreground/15 dark:border-foreground/15 sm:py-4">
              {/* A board has no questions — "0" here would be a wrong answer, not a missing one. */}
              {isBoard ? (
                <Fact label="Format">Board</Fact>
              ) : (
                <Fact label={quiz.questionCount === 1 ? "Question" : "Questions"}>{quiz.questionCount}</Fact>
              )}
              <Fact label="Time limit">
                {quiz.timeLimitInSeconds > 0 ? secondsToMinutes(quiz.timeLimitInSeconds) : "None"}
              </Fact>
            </dl>

            <div className="flex items-center justify-between gap-3 font-app text-xs text-muted-foreground sm:text-sm">
              {quiz.user && (
                <span className="flex min-w-0 items-center gap-2">
                  <CreatorAvatar name={quiz.user} imageUrl={quiz.userProfileImageUrl} tooltip={false} />
                  <span className="truncate">by {quiz.user}</span>
                </span>
              )}
              {quiz.createdAt && <span className="ml-auto shrink-0">{formatDate(quiz.createdAt)}</span>}
            </div>

            {/* Start Quiz is the home page's Play button (hero-actions.tsx): a square face inside a
                frame of its own edge, sized for a dialog — the same button for the same act, in the
                same blue, wherever a quiz is started. */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <LiftedButton
                ref={startRef}
                type="button"
                onClick={handleStartQuiz}
                outerClassName="rounded-none p-1"
                className="gap-2 rounded-none px-8 py-2.5 text-lg sm:px-10 sm:text-xl font-bold font-quiz tracking-wider"
              >
                <Play className="h-4 w-4 sm:h-5 sm:w-5 fill-current" aria-hidden="true" />
                Start Quiz
              </LiftedButton>
              {canHost && (
                // Secondary action beside the CTA: the same square frame a size down, muted so
                // Start Quiz stays the one coloured button (CLAUDE.md, "User-facing buttons").
                <LiftedButton
                  type="button"
                  outerClassName="rounded-none p-1"
                  className="gap-2 rounded-none px-4 py-2.5 bg-muted text-foreground"
                  liftColor="muted"
                  onClick={() => {
                    onClose();
                    navigate(`/my-dashboard/host?quizId=${quiz.id}`);
                  }}
                >
                  <Presentation className="h-4 w-4" aria-hidden="true" /> Host for a class
                </LiftedButton>
              )}
            </div>
          </div>
        </div>

        {/* Copy link and Report, as icons in one pill with the dialog's own ✕ (right-4 top-4, 16px;
            the right padding is its place). They're there when wanted and Start is the one thing to
            press. The pill keeps them readable over any cover. After the body, so it paints over the
            cover and Tab reaches Start first; before the ✕, which DialogContent draws last. */}
        <TooltipProvider>
          <div className="absolute right-2 top-2 flex items-center rounded-lg bg-background/85 pr-8 backdrop-blur-sm">
            {canCopyLink && (
              <CardAction label="Copy link" onClick={() => quizLink.copy(quiz)} disabled={quizLink.isPending}>
                <Link2 className="h-4 w-4" aria-hidden="true" />
              </CardAction>
            )}
            {/* Wrong information, an inappropriate image, spam — docs/media/moderation.md. */}
            <ReportButton
              quizId={quiz.id}
              trigger={(open) => (
                <CardAction label="Report this quiz" onClick={open} className="hover:text-red-600">
                  <Flag className="h-4 w-4" aria-hidden="true" />
                </CardAction>
              )}
            />
          </div>
        </TooltipProvider>
      </DialogContent>
    </Dialog>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  // Value over its name, though a <dt> comes first in the markup.
  <div className="flex flex-col-reverse items-center gap-1 px-3">
    <dt className="font-app text-xs font-medium text-muted-foreground sm:text-sm">{label}</dt>
    <dd className="text-2xl font-bold leading-none tabular-nums text-foreground sm:text-3xl">{children}</dd>
  </div>
);

/**
 * A quiet icon button in the card's corner, with a tooltip naming it. Forwards its ref and props
 * because Radix's `TooltipTrigger asChild` hands it both.
 */
const CardAction = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<"button"> & { label: string }>(
  ({ label, className, children, ...props }, ref) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          ref={ref}
          type="button"
          aria-label={label}
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
            className,
          )}
          {...props}
        >
          {children}
        </button>
      </TooltipTrigger>
      {/* Below and end-aligned: above, it opened past the card's top edge; centred, past its right. */}
      <TooltipContent side="bottom" align="end">{label}</TooltipContent>
    </Tooltip>
  ),
);
CardAction.displayName = "CardAction";
