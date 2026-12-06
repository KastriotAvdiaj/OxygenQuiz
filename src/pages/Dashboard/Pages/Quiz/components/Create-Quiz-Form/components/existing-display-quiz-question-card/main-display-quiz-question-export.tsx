import React from "react";
import { QuestionType } from "@/types/question-types";
import { MultipleChoiceCard } from "./display-multiple-choice-question-card/display-muiltiple-choice-question-card";
import { TrueFalseCard } from "./display-true-false-question-card/display-true-false-question-card";
import { TypeTheAnswerCard } from "./display-type-the-answer-question-card/display-type-the-asnwer-question-card";
import { ExistingQuestionCardProps } from "./display-base-quiz-question-card";

export const ExistingQuestionCard: React.FC<ExistingQuestionCardProps> = (
  props
) => {
  switch (props.question.type) {
    // A What happens next? question is shown like the multiple-choice question it is in the
    // model: its options and its media (the lead-up). Edited in its own card once made a draft.
    case QuestionType.MultipleChoice:
    case QuestionType.WhatHappensNext:
      return <MultipleChoiceCard {...props} />;
    case QuestionType.TrueFalse:
      return <TrueFalseCard {...props} />;
    case QuestionType.TypeTheAnswer:
      return <TypeTheAnswerCard {...props} />;
    default:
      return null;
  }
};
