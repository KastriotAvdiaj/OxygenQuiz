import { MultipleChoiceQuestionList } from "./Multiple_Choice_Question/multiple-choice-question-list";
import { TrueFalseQuestionList } from "../Components/True_Flase-Question/true-false-question-list";
import { TypeTheAnswerQuestionList } from "../Components/Type_The_Answer-Question/type-the-asnwer-list";
import { WhatHappensNextQuestionList } from "./What_Happens_Next-Question/what-happens-next-question-list";
import { PaginationControls } from "@/components/ui/pagination-control";
import { QuestionListSkeleton } from "../../../Components/list-page-skeletons";
import { QuestionListComponent } from "../../Quiz/components/Create-Quiz-Form/components/question-select/select-common-question-list";
import {
  QuestionType,
  type MultipleChoiceQuestion,
  type TrueFalseQuestion,
  type TypeTheAnswerQuestion,
  type WhatHappensNextQuestion,
} from "@/types/question-types";
import { useTypedQuestionSearch, type QuestionSearchScope } from "../api/search-questions-typed";
import { toFilterQuery, type QuestionQueryParams } from "../api/question-filter-query";
import { pagedResponseToPagination } from "@/lib/pagination-query";
import { NeedsFixingProvider } from "@/features/reports/components/needs-fixing-notice";
import { useNeedsFixing } from "@/features/reports/api/reports";

interface QuestionTabContentProps {
  questionType: QuestionType;
  queryParams: QuestionQueryParams;
  onPageChange: (newPage: number) => void;
  page?: string;
  isModalOpen: boolean;
  // "all"    → every question to an admin; own + Public to anyone else (server-side).
  // "mine"   → ownership forced server-side (only the current user's).
  // "public" → Public questions only. Defaults to "all". See search-questions-typed.ts.
  scope?: QuestionSearchScope;
}

export const QuestionTabContent = ({
  questionType,
  queryParams,
  onPageChange,
  page = "admin",
  isModalOpen,
  scope = "all",
}: QuestionTabContentProps) => {
  const query = toFilterQuery(queryParams);

  // One hook per type; only the active tab's query is enabled. (Hooks must be called
  // unconditionally, so all four are declared and gated via `enabled`.)
  const mcq = useTypedQuestionSearch<MultipleChoiceQuestion>({
    type: QuestionType.MultipleChoice,
    scope,
    query,
    enabled: isModalOpen && questionType === QuestionType.MultipleChoice,
  });
  const trueFalse = useTypedQuestionSearch<TrueFalseQuestion>({
    type: QuestionType.TrueFalse,
    scope,
    query,
    enabled: isModalOpen && questionType === QuestionType.TrueFalse,
  });
  const typeAnswer = useTypedQuestionSearch<TypeTheAnswerQuestion>({
    type: QuestionType.TypeTheAnswer,
    scope,
    query,
    enabled: isModalOpen && questionType === QuestionType.TypeTheAnswer,
  });

  const whatHappensNext = useTypedQuestionSearch<WhatHappensNextQuestion>({
    type: QuestionType.WhatHappensNext,
    scope,
    query,
    enabled: isModalOpen && questionType === QuestionType.WhatHappensNext,
  });

  const activeQuery =
    questionType === QuestionType.TrueFalse
      ? trueFalse
      : questionType === QuestionType.TypeTheAnswer
      ? typeAnswer
      : questionType === QuestionType.WhatHappensNext
      ? whatHappensNext
      : mcq;

  const isPickerModal = page === "user"; // reused inside the quiz creator's question picker

  // Which of the questions on this page need fixing — one request for the page, read by each card.
  // Hooks before the early returns.
  const pageIds = (activeQuery.data?.items as { id: number }[] | undefined)?.map((q) => q.id) ?? [];
  const needsFixing = useNeedsFixing({ questionIds: isPickerModal ? undefined : pageIds });

  // The cards' own shape, one per row the page will show, instead of a centred loader.
  if (activeQuery.isLoading) {
    return <QuestionListSkeleton count={queryParams.pageSize} />;
  }

  if (activeQuery.isError) {
    return (
      <p className="text-center text-red-500 py-8">
        Failed to load questions. Please try again later.
      </p>
    );
  }

  const renderQuestionList = () => {
    switch (questionType) {
      case QuestionType.MultipleChoice: {
        const items = mcq.data?.items ?? [];
        return (
          <>
            {isPickerModal ? (
              <QuestionListComponent questions={items} />
            ) : (
              <MultipleChoiceQuestionList questions={items} />
            )}
            <PaginationControls
              pagination={mcq.data ? pagedResponseToPagination(mcq.data) : undefined}
              onPageChange={onPageChange}
            />
          </>
        );
      }
      case QuestionType.TrueFalse: {
        const items = trueFalse.data?.items ?? [];
        return (
          <>
            {isPickerModal ? (
              <QuestionListComponent questions={items} />
            ) : (
              <TrueFalseQuestionList questions={items} />
            )}
            <PaginationControls
              pagination={trueFalse.data ? pagedResponseToPagination(trueFalse.data) : undefined}
              onPageChange={onPageChange}
            />
          </>
        );
      }
      case QuestionType.TypeTheAnswer: {
        const items = typeAnswer.data?.items ?? [];
        return (
          <>
            {isPickerModal ? (
              <QuestionListComponent questions={items} />
            ) : (
              <TypeTheAnswerQuestionList questions={items} />
            )}
            <PaginationControls
              pagination={typeAnswer.data ? pagedResponseToPagination(typeAnswer.data) : undefined}
              onPageChange={onPageChange}
            />
          </>
        );
      }
      case QuestionType.WhatHappensNext: {
        const items = whatHappensNext.data?.items ?? [];
        return (
          <>
            {isPickerModal ? (
              <QuestionListComponent questions={items} />
            ) : (
              <WhatHappensNextQuestionList questions={items} />
            )}
            <PaginationControls
              pagination={whatHappensNext.data ? pagedResponseToPagination(whatHappensNext.data) : undefined}
              onPageChange={onPageChange}
            />
          </>
        );
      }
      default:
        return null;
    }
  };

  return (
    <NeedsFixingProvider items={needsFixing.data}>
      <div>{renderQuestionList()}</div>
    </NeedsFixingProvider>
  );
};
