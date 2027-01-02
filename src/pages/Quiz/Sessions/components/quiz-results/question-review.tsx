import { useState, type ReactNode } from "react";
import { Clock, List, Grid3X3, ChevronLeft, ChevronRight } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Card, CardContent } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  AnswerStatus,
  QuizSession,
} from "../../../../../types/quiz-session-types";
import { QuestionMedia } from "@/common/QuestionMedia";
import { ReviewVideo } from "@/features/what-happens-next/components/review-video";
import { creditFrom } from "@/features/media/api/upload-media";
import { ReportButton } from "@/features/reports/components/report-dialog";
import { ExplanationNote } from "@/common/QuestionExplanation";
import { getQuestionTypeTheme } from "@/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/question-type-theme";
import { formatDuration } from "./quiz-session-utils";
import { cn } from "@/utils/cn";
import { motion } from "framer-motion";
import { useMediaQuery } from "@/hooks/use-media-query";
import { reviewRowEntrance } from "./results-motion";

interface QuestionReviewProps {
  session: QuizSession;
  /** One question at a time, or all of them down the page. The history's panel scrolls, so it opens as a list. */
  defaultView?: ViewMode;
  /** False for someone else's answers in a match, which aren't "Your Answer". */
  isOwn?: boolean;
  /**
   * The results page, where the review has the page to itself: from `sm` its type and rows grow a little
   * with the screen's height, in a column narrow enough to read without moving your head (2027-01-02:
   * at the page's full width and 28px it was tiring to read). The history's side panel and the
   * lobby's dialog are narrow and keep the small size.
   */
  large?: boolean;
}

type ViewMode = "list" | "cards";

const VIEWS = [
  {
    value: "list" as const,
    label: (
      <span className="flex items-center gap-1.5">
        <List className="h-4 w-4" aria-hidden="true" />
        List
      </span>
    ),
  },
  {
    value: "cards" as const,
    label: (
      <span className="flex items-center gap-1.5">
        <Grid3X3 className="h-4 w-4" aria-hidden="true" />
        Cards
      </span>
    ),
  },
];

/** Complete literals, one set per size (CLAUDE.md, Styling). */
const SMALL = {
  meta: "text-xs",
  question: "text-sm sm:text-base",
  option: "p-2 text-sm sm:p-2.5",
  options: "space-y-1.5",
  number: "min-w-[1.9rem] px-2 py-1 text-xs sm:min-w-[2.1rem] sm:text-sm",
  padding: "p-4",
};
const LARGE = {
  meta: "text-xs sm:text-[clamp(0.75rem,1.4dvh,0.875rem)] sm:leading-normal",
  question: "text-base sm:text-[clamp(1.0625rem,2.1dvh,1.3125rem)] sm:leading-snug",
  option: "p-2.5 text-sm sm:px-4 sm:py-[clamp(0.5rem,1.1dvh,0.75rem)] sm:text-[clamp(0.9375rem,1.7dvh,1.0625rem)] sm:leading-snug",
  options: "space-y-2 sm:space-y-[clamp(0.375rem,1dvh,0.75rem)]",
  number: "min-w-9 px-2 py-1.5 text-sm sm:text-[clamp(0.875rem,1.6dvh,1rem)] sm:leading-normal",
  padding: "p-4 sm:p-[clamp(1rem,2.2dvh,1.5rem)]",
};

export function QuestionReview({ session, defaultView = "cards", isOwn = true, large = false }: QuestionReviewProps) {
  const size = large ? LARGE : SMALL;
  const answerLabel = isOwn ? "Your Answer" : "Their Answer";
  const [viewMode, setViewMode] = useState<ViewMode>(defaultView);
  // Each time the tab opens, its rows rise in (results-motion.ts); read synchronously.
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  const getStatusColor = (status: string) => {
    switch (status) {
      case AnswerStatus.Correct:
        return "bg-green-500/10 text-green-600 dark:text-green-400 border-transparent";
      case AnswerStatus.Incorrect:
        return "bg-red-500/10 text-red-600 dark:text-red-400 border-transparent";
      case AnswerStatus.TimedOut:
        return "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-transparent";
      default:
        return "bg-muted text-muted-foreground border-transparent";
    }
  };

  // Faint status tint for the inactive question pills in the number bar
  const getStatusTint = (status: string) => {
    switch (status) {
      case AnswerStatus.Correct:
        return "bg-green-500/10 text-green-600 dark:text-green-400 hover:bg-green-500/20";
      case AnswerStatus.Incorrect:
        return "bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20";
      case AnswerStatus.TimedOut:
        return "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 hover:bg-yellow-500/20";
      default:
        return "bg-muted text-muted-foreground hover:bg-muted-foreground/20";
    }
  };

  const getOptionClassName = (isSelected: boolean, isCorrect: boolean) => {
    // Hairline on all four sides + a thicker colored left accent bar; text stays in the
    // normal foreground color so the card reads calmly in both light and dark mode.
    //
    // Every state carries the same geometry (`border border-l-4`) on purpose. The tint
    // alone cannot carry a row in dark mode — `bg-muted/50` over `bg-card` is a ~2%
    // lightness difference there, so an untinted option used to have no visible edge at
    // all — and giving only the status rows a border would shift their text 3px against
    // their neighbours. So the hairline is in the base and only its *color* varies.
    let className = cn(size.option, "rounded-lg text-foreground border border-l-4");

    if (isCorrect) {
      // The correct answer (whether or not the user picked it)
      className += " bg-green-500/10 border-green-500/40 border-l-green-500";
    } else if (isSelected && !isCorrect) {
      // The user's incorrect pick
      className += " bg-red-500/10 border-red-500/40 border-l-red-500";
    } else {
      className +=
        " bg-muted/50 text-muted-foreground border-border border-l-border";
    }

    return className;
  };

  const renderOptionBadges = (isSelected: boolean, isCorrect: boolean) => (
    <div className="flex items-center gap-2">
      {isSelected && (
        <Badge variant="secondary" className={size.meta}>
          {answerLabel}
        </Badge>
      )}
      {isCorrect && (
        <Badge
          variant="secondary"
          className={cn(size.meta, "bg-green-500/15 text-green-600 dark:text-green-400 border-transparent")}
        >
          Correct
        </Badge>
      )}
    </div>
  );

  const renderOption = (
    text: string,
    isSelected: boolean,
    isCorrect: boolean,
  ) => (
    <div className={getOptionClassName(isSelected, isCorrect)}>
      <div className="flex items-center justify-between gap-3">
        <span>{text}</span>
        {renderOptionBadges(isSelected, isCorrect)}
      </div>
    </div>
  );

  const renderQuestionContent = (answer: any, label: string) => {
    const timeSpent = formatDuration(answer.timeSpentInSeconds * 1000);

    // Multi-select MC answers store the chosen option ids as a CSV in submittedAnswer;
    // single-select uses selectedOptionId. Build the set of ids the user picked.
    const selectedOptionIds = new Set<number>(
      answer.questionType === "MultipleChoice" && answer.submittedAnswer
        ? String(answer.submittedAnswer)
            .split(",")
            .map((s: string) => parseInt(s.trim(), 10))
            .filter((n: number) => !Number.isNaN(n))
        : answer.selectedOptionId != null
          ? [answer.selectedOptionId]
          : [],
    );

    return (
      <div className={cn("space-y-3", large && "sm:space-y-[clamp(0.75rem,1.8dvh,1.25rem)]")}>
        {/* Question Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
              <span className={cn(size.meta, "font-medium text-muted-foreground")}>
                {label}
              </span>
              <Badge
                variant="outline"
                className={cn(size.meta, getStatusColor(answer.status))}
              >
                {answer.status === AnswerStatus.TimedOut ? "Timed out" : answer.status}
              </Badge>
              <Badge variant="secondary" className={size.meta}>
                {getQuestionTypeTheme(answer.questionType).label}
              </Badge>
              {/* The results screen is where a wrong answer key is noticed — "I was right!" */}
              {answer.questionId != null && (
                <ReportButton questionId={answer.questionId} className={cn("ml-auto", size.meta)} />
              )}
            </div>
            <h3 className={cn(size.question, "font-medium text-foreground")}>
              {answer.questionText}
            </h3>
          </div>
          <div className={cn(size.meta, "shrink-0 text-right text-muted-foreground")}>
            <div className="flex items-center justify-end gap-1">
              <Clock className="h-3 w-3" />
              {timeSpent}
            </div>
            <div className="font-medium mt-0.5">{answer.score} pts</div>
          </div>
        </div>

        {/* A what-happens-next question replays its whole clip; any other its media. */}
        {answer.questionType === "WhatHappensNext" && !answer.mediaHidden ? (
          <ReviewVideo
            leadUpUrl={answer.mediaUrl}
            revealUrl={answer.revealUrl}
            stopFrameUrl={answer.stopFrameUrl}
            credit={creditFrom(answer.mediaCredit, answer.mediaCreditUrl)}
          />
        ) : (
        <QuestionMedia
          mediaUrl={answer.mediaUrl}
          mediaType={answer.mediaType}
          hidden={answer.mediaHidden}
          questionId={answer.questionId}
          credit={creditFrom(answer.mediaCredit, answer.mediaCreditUrl)}
          alt="Question image"
          className="!max-w-md"
        />
        )}

        {/* Answer Content */}
        <div className="space-y-2">
          {/* Multiple Choice */}
          {(answer.questionType === "MultipleChoice" || answer.questionType === "WhatHappensNext") && answer.answerOptions && (
            <div className={size.options}>
              {answer.answerOptions.map((option: any) => {
                const isSelected = selectedOptionIds.has(option.id);
                const isCorrect = option.isCorrect;

                return (
                  <div key={option.id}>
                    {renderOption(option.text, isSelected, isCorrect)}
                  </div>
                );
              })}
            </div>
          )}

          {/* True/False */}
          {answer.questionType === "TrueFalse" && (
            <div className={size.options}>
              {["True", "False"].map((optionText) => {
                const isSelected = answer.submittedAnswer === optionText;
                const isCorrect =
                  (answer.correctAnswerBoolean ? "True" : "False") ===
                  optionText;

                return (
                  <div key={optionText}>
                    {renderOption(optionText, isSelected, isCorrect)}
                  </div>
                );
              })}
            </div>
          )}

          {/* Type the Answer */}
          {answer.questionType === "TypeTheAnswer" && (
            <div className={size.options}>
              {answer.status === AnswerStatus.Correct ? (
                // If correct, show one green block for the user's answer
                <div className={getOptionClassName(true, true)}>
                  <div className="flex items-center justify-between gap-3">
                    <span>{answer.submittedAnswer}</span>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className={size.meta}>
                        {answerLabel}
                      </Badge>
                      <Badge
                        variant="secondary"
                        className={cn(size.meta, "bg-green-500/15 text-green-600 dark:text-green-400 border-transparent")}
                      >
                        Correct
                      </Badge>
                    </div>
                  </div>
                </div>
              ) : (
                // If incorrect, show user's answer in red
                <div className={getOptionClassName(true, false)}>
                  <div className="flex items-center justify-between gap-3">
                    <span>{answer.submittedAnswer || "No answer"}</span>
                    <Badge variant="secondary" className={size.meta}>
                      {answerLabel}
                    </Badge>
                  </div>
                </div>
              )}

              {/* Always show the correct answer in a green block if the user was incorrect */}
              {answer.status !== AnswerStatus.Correct && (
                <div className={getOptionClassName(false, true)}>
                  <div className="flex items-center justify-between gap-3">
                    <span>{answer.correctAnswerText}</span>
                    <Badge
                      variant="secondary"
                      className={cn(size.meta, "bg-green-500/15 text-green-600 dark:text-green-400 border-transparent")}
                    >
                      Correct Answer
                    </Badge>
                  </div>
                </div>
              )}

              {/* Display other acceptable answers if they exist */}
              {answer.acceptableAnswers &&
                answer.acceptableAnswers.length > 0 && (
                  <div className="p-3 bg-muted rounded-lg">
                    <span className="text-sm text-muted-foreground block mb-1">
                      Other Acceptable Answers:
                    </span>
                    <span className="font-medium">
                      {answer.acceptableAnswers.join(", ")}
                    </span>
                  </div>
                )}
            </div>
          )}
        </div>

        {/* The author's "why", when there is one (docs/quiz/question-explanations.md). */}
        <ExplanationNote explanation={answer.explanation} />
      </div>
    );
  };

  return (
    <div className={cn("space-y-3 sm:space-y-4", large && "mx-auto max-w-3xl")}>
      {/* Which question, and how they are laid out — above the card, so neither moves under the
          pointer as one question runs longer than the last. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {viewMode === "cards" && (
          <div className="flex min-w-0 max-w-full items-center gap-2 animate-in fade-in-0 duration-200">
            <StepButton label="Previous question" disabled={currentQuestionIndex === 0} onClick={() => setCurrentQuestionIndex(currentQuestionIndex - 1)}>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </StepButton>
            <div
              role="tablist"
              aria-label="Question navigation"
              className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1"
            >
              {session.userAnswers.map((answer, index) => {
                const isActive = currentQuestionIndex === index;
                return (
                  <button
                    key={answer.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    title={answer.status}
                    onClick={() => setCurrentQuestionIndex(index)}
                    className={cn(
                      "inline-flex shrink-0 items-center justify-center rounded-lg font-semibold transition-colors duration-200",
                      size.number,
                      isActive ? "bg-primary text-white shadow-sm" : getStatusTint(answer.status),
                    )}
                  >
                    {index + 1}
                  </button>
                );
              })}
            </div>
            <StepButton
              label="Next question"
              disabled={currentQuestionIndex === session.userAnswers.length - 1}
              onClick={() => setCurrentQuestionIndex(currentQuestionIndex + 1)}
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </StepButton>
          </div>
        )}
        <SegmentedControl
          value={viewMode}
          onValueChange={setViewMode}
          options={VIEWS}
          aria-label="Show questions as"
          className="ml-auto"
        />
      </div>

      {/* List View */}
      {viewMode === "list" && (
        <Card>
          <CardContent className="p-0 border border-border rounded-md">
            {session.userAnswers.map((answer, index) => (
              <motion.div key={answer.id} {...reviewRowEntrance(reduceMotion, index)}>
                <div className={cn(size.padding, "sm:p-6")}>
                  {renderQuestionContent(answer, `Question ${index + 1}`)}
                </div>
                {index < session.userAnswers.length - 1 && (
                  <Separator className="bg-border" />
                )}
              </motion.div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Cards View */}
      {viewMode === "cards" && (
        // Keyed by the question, so each one arrives instead of its words changing in place.
        <motion.div key={currentQuestionIndex} {...reviewRowEntrance(reduceMotion, 0)}>
          <Card className="rounded-xl border border-border">
            <CardContent className={size.padding}>
              {renderQuestionContent(
                session.userAnswers[currentQuestionIndex],
                `Question ${currentQuestionIndex + 1} of ${session.userAnswers.length}`,
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}
    </div>
  );
}

/** `LiftedButton` keeps its look when disabled, so the end of the row is said by a faded arrow. */
const StepButton = ({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <LiftedButton
    type="button"
    variant="icon"
    liftColor="muted"
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    outerClassName="shrink-0"
    className={cn("bg-muted", disabled ? "text-foreground/25" : "text-foreground")}
  >
    {children}
  </LiftedButton>
);
