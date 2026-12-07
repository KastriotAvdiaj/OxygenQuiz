import type { WhatHappensNextQuestion } from "@/types/question-types";
import { EmptyQuestionList } from "../empty-question-list";
import { useQuestionCategoryData } from "../../Entities/Categories/api/get-question-categories";
import { useQuestionDifficultyData } from "../../Entities/Difficulty/api/get-question-difficulties";
import { useQuestionLanguageData } from "../../Entities/Language/api/get-question-language";
import { CreateWhatHappensNextQuestionForm } from "./create-what-happens-next-question";
import { WhatHappensNextQuestionCard } from "./what-happens-next-question-card";

/** The question bank's What Happens Next? tab. */
export const WhatHappensNextQuestionList = ({ questions }: { questions: WhatHappensNextQuestion[] }) => {
  const categoriesQuery = useQuestionCategoryData({});
  const difficultiesQuery = useQuestionDifficultyData({});
  const languagesQuery = useQuestionLanguageData({});

  if (questions.length === 0) {
    return (
      <EmptyQuestionList typeName="What Happens Next?">
        <CreateWhatHappensNextQuestionForm
          languages={languagesQuery.data || []}
          categories={categoriesQuery.data || []}
          difficulties={difficultiesQuery.data || []}
          emptyState
        />
      </EmptyQuestionList>
    );
  }

  return (
    <div className="space-y-4">
      {questions.map((question) => (
        <WhatHappensNextQuestionCard key={question.id} question={question} />
      ))}
    </div>
  );
};
