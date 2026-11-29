import React from "react";
import { CardContent } from "@/components/ui/card";
import { MultipleChoiceQuestion, QuestionType, WhatHappensNextQuestion } from "@/types/question-types";
import { ExistingSmallQuestionCardProps } from "../shared/types";
import { SmallQuestionHeader } from "../shared/small-question-header";
import { QuestionBubble } from "../../shared/question-text-bubble";
import { SmallQuestionFooter } from "../shared/small-question-footer";
import { MultipleChoiceOptions } from "../small-multiple-choice-card/small-multiple-choice-question-options";
import { SmallBaseQuestionCard } from "../shared/small-base-question-card";
import { SmallVideoThumb } from "../../new-small-question-card-components/new-small-what-happens-next-card/new-small-what-happens-next-card";

const truncateText = (text: string, length: number) =>
  text?.length > length ? `${text.substring(0, length)}...` : text || "";

/** A saved What happens next? question in the builder's list. */
export const ExistingSmallWhatHappensNextCard: React.FC<ExistingSmallQuestionCardProps> = ({ question }) => {
  const whn = question as WhatHappensNextQuestion;
  return (
    <SmallBaseQuestionCard question={question} type={QuestionType.WhatHappensNext}>
      <SmallQuestionHeader type={QuestionType.WhatHappensNext} questionId={whn.id} />
      <CardContent className="p-3">
        <QuestionBubble text={truncateText(whn.text, 50)} />
        <SmallVideoThumb frameUrl={whn.stopFrameUrl} hasVideo={!!whn.videoCutId} />
        <MultipleChoiceOptions question={whn as unknown as MultipleChoiceQuestion} truncateText={truncateText} />
        <SmallQuestionFooter categoryName={whn.category.name} difficultyLevel={whn.difficulty.level} extraBadges={[]} />
      </CardContent>
    </SmallBaseQuestionCard>
  );
};
