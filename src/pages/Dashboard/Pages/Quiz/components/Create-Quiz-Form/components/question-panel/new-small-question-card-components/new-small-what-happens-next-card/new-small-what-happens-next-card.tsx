import { Clapperboard } from "lucide-react";
import { CardContent } from "@/components/ui";
import { QuestionType } from "@/types/question-types";
import { NewMultipleChoiceQuestion, NewWhatHappensNextQuestion } from "../../../../types";
import { SmallBaseQuestionCard } from "../../existing-small-question-card-components/shared/small-base-question-card";
import { NewSmallQuestionCardProps } from "../../existing-small-question-card-components/shared/types";
import { truncateText } from "../../existing-small-question-card-components/small-true-false-card/small-true-false-question-card";
import { QuestionBubble } from "../../shared/question-text-bubble";
import { NewSmallQuestionHeader } from "../shared/new-small-question-header";
import { useQuiz } from "../../../../Quiz-questions-context";
import { NewMultipleChoiceOptions } from "../new-small-multiple-choice-card/new-small-multiple-choice-question-options";
import { ErrorIndicator } from "../new-small-multiple-choice-card/new-small-multiple-choice-question-card";

/** The builder list's card for a What happens next? question being written: its stop frame once
 *  cut, and its four options like multiple choice's. */
export const NewSmallWhatHappensNextCard: React.FC<NewSmallQuestionCardProps> = ({ question }) => {
  const { getQuestionErrors } = useQuiz();
  const whn = question as NewWhatHappensNextQuestion;
  const hasErrors = getQuestionErrors(whn.id).length > 0;

  return (
    <div className="relative">
      <SmallBaseQuestionCard question={question} type={QuestionType.WhatHappensNext} hasErrors={hasErrors}>
        <NewSmallQuestionHeader type={QuestionType.WhatHappensNext} questionId={whn.id} hasErrors={hasErrors} />
        <CardContent>
          <QuestionBubble text={truncateText(whn.text, 50)} />
          <SmallVideoThumb frameUrl={whn.video?.stopFrameUrl} hasVideo={!!whn.video} />
          <NewMultipleChoiceOptions question={whn as unknown as NewMultipleChoiceQuestion} truncateText={truncateText} />
        </CardContent>
      </SmallBaseQuestionCard>
      <ErrorIndicator questionId={whn.id} />
    </div>
  );
};

/** The stop frame, small — or a placeholder saying whether a video is there yet. */
export const SmallVideoThumb = ({ frameUrl, hasVideo }: { frameUrl?: string | null; hasVideo: boolean }) => (
  <div className="mb-2 flex h-14 items-center justify-center overflow-hidden rounded-md bg-muted">
    {frameUrl ? (
      <img src={frameUrl} alt="" className="h-full w-full object-cover" />
    ) : (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
        {hasVideo ? "Preparing the video…" : "No video yet"}
      </span>
    )}
  </div>
);
