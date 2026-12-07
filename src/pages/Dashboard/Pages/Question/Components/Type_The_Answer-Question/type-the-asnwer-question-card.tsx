import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { QuestionMedia } from "@/common/QuestionMedia";
import { creditFrom } from "@/features/media/api/upload-media";
import { Badge } from "@/components/ui/badge";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  ImageIcon,
  CaseSensitive,
  SearchCheck,
  SearchX,
} from "lucide-react";
import { cn } from "@/utils/cn";
import { useIsAdminDashboard } from "@/pages/Dashboard/Pages/Quiz/quiz-paths";
import { DeleteQuestion } from "../Re-Usable-Components/delete-question";
import { QuestionUsage } from "../Re-Usable-Components/question-usage";
import UpdateTypeAnswerQuestionForm from "./update-type_the_asnwer-question";
import { QuestionType, TypeTheAnswerQuestion } from "@/types/question-types";
import { memo } from "react";
import { NEEDS_FIXING_OUTLINE, QuestionNeedsFixing, useQuestionNeedsFixing } from "@/features/reports/components/needs-fixing-notice";
import { TestQuestionButton } from "../Re-Usable-Components/question-test/test-question-button";

interface TypeTheAnswerQuestionCardProps {
  question: TypeTheAnswerQuestion;
  viewMode?: "list" | "grid";
}

export const TypeTheAnswerQuestionCard = ({
  question,
  viewMode = "list",
}: TypeTheAnswerQuestionCardProps) => {
  // Database ids are admin tooling; the player's "My Questions" doesn't show them.
  const showId = useIsAdminDashboard();
  // An upheld report nobody has fixed: a red outline, whether or not its notice is hidden.
  const needsFix = useQuestionNeedsFixing(question.id);
  if (viewMode === "grid") {
    // Compact grid view - always expanded, no accordion
    return (
      <Card className={cn("border shadow-sm dark:border-foreground/20 dark:bg-primary/10 overflow-hidden", needsFix && NEEDS_FIXING_OUTLINE)}>
        <CardHeader className="pb-2 pt-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <CardTitle className="text-sm leading-tight flex-1 font-medium">
              {question.text}
              {question.mediaUrl && (
                <Badge
                  variant="outline"
                  className="ml-2 bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800/50">
                  <ImageIcon className="h-3 w-3 mr-1" />
                  <span className="text-blue-600 dark:text-blue-400 text-xs">{question.mediaType === "Audio" ? "Audio" : "Image"}</span>
                </Badge>
              )}
            </CardTitle>
            <Badge
              variant="outline"
              className={cn(
                "text-xs",
                question.difficulty.level === "Easy" &&
                  "text-green-600 dark:text-green-400 border-green-200 dark:border-green-800/50",
                question.difficulty.level === "Medium" &&
                  "text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/50",
                question.difficulty.level === "Hard" &&
                  "text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50"
              )}>
              {question.difficulty.level}
            </Badge>
          </div>

          {/* Compact badges */}
          <div className="flex flex-wrap items-center gap-1 mt-2">
            <Badge variant="secondary" className="text-xs font-normal">
              {question.category.name}
            </Badge>
            <Badge variant="secondary" className="text-xs font-normal">
              Type Answer
            </Badge>
          </div>
          {/* An upheld report nobody has fixed yet (moderation.md §4). */}
        <QuestionNeedsFixing questionId={question.id} className="!mt-3" />
      </CardHeader>

        <CardContent className="pb-2 pt-0">
          <QuestionMedia mediaUrl={question.mediaUrl} mediaType={question.mediaType} hidden={question.mediaHidden} credit={creditFrom(question.mediaCredit, question.mediaCreditUrl)} className="mb-3" />

          {/* Compact correct answer */}
          <div className="space-y-2 mb-3">
            <div className="p-2 rounded-md bg-green-50 dark:bg-green-700/20 border border-green-200 dark:border-green-600/40">
              <p className="font-mono text-xs text-green-700 dark:text-green-300 font-semibold break-all">
                {question.correctAnswer}
              </p>
            </div>

            {/* Compact evaluation rules */}
            <div className="flex items-center gap-2 text-xs">
              {question.isCaseSensitive ? (
                <Badge
                  variant="outline"
                  className="text-xs bg-blue-50 dark:bg-blue-900/20">
                  <CaseSensitive className="h-3 w-3 mr-1" />
                  Case Sensitive
                </Badge>
              ) : (
                <Badge variant="outline" className="text-xs opacity-60">
                  <CaseSensitive className="h-3 w-3 mr-1" />
                  Case Free
                </Badge>
              )}

              {question.allowPartialMatch ? (
                <Badge
                  variant="outline"
                  className="text-xs bg-green-50 dark:bg-green-900/20">
                  <SearchCheck className="h-3 w-3 mr-1" />
                  Partial
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="text-xs bg-red-50 dark:bg-red-900/20">
                  <SearchX className="h-3 w-3 mr-1" />
                  Exact
                </Badge>
              )}
            </div>
          </div>

          {/* Alternative answers if any */}
          {question.acceptableAnswers.length > 0 && (
            <div className="mb-3">
              <p className="text-xs text-muted-foreground mb-1">
                Alternatives ({question.acceptableAnswers.length})
              </p>
              <div className="space-y-1">
                {question.acceptableAnswers.slice(0, 2).map((answer, index) => (
                  <div
                    key={index}
                    className="p-1 px-2 rounded-md bg-muted/50 dark:bg-muted/30 font-mono text-xs">
                    {answer}
                  </div>
                ))}
                {question.acceptableAnswers.length > 2 && (
                  <Badge variant="secondary" className="text-xs">
                    +{question.acceptableAnswers.length - 2} more
                  </Badge>
                )}
              </div>
            </div>
          )}

          <section className="flex items-center justify-between">
            {showId && (
              <Badge variant="outline" className="text-xs">
                ID: {question.id}
              </Badge>
            )}
            <div className="flex items-center gap-1">
              <UpdateTypeAnswerQuestionForm question={question} />
              <DeleteQuestion
                question={question}
                questionType={QuestionType.TypeTheAnswer}
              />
            </div>
          </section>
        </CardContent>
      </Card>
    );
  }

  // Original list view with accordion
  return (
    <Card className={cn("mb-4 border shadow-sm dark:border-foreground/20 dark:bg-primary/10 overflow-hidden", needsFix && NEEDS_FIXING_OUTLINE)}>
      <CardHeader className="pb-2 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg leading-tight flex-1">
            {question.text}
            {question.mediaUrl && (
              <Badge
                variant="outline"
                className="ml-2 bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800/50">
                <ImageIcon className="h-3 w-3 mr-1" />
                <span className="text-blue-600 dark:text-blue-400">{question.mediaType === "Audio" ? "Audio" : "Image"}</span>
              </Badge>
            )}
          </CardTitle>
          <div className="flex items-center gap-2 flex-shrink-0">
            {showId && (
              <Badge variant="outline" className="text-xs">
                ID: {question.id}
              </Badge>
            )}
            <Badge
              variant="outline"
              className={cn(
                "text-xs",
                question.difficulty.level === "Easy" &&
                  "text-green-600 dark:text-green-400 border-green-200 dark:border-green-800/50 bg-green-50 dark:bg-green-900/30",
                question.difficulty.level === "Medium" &&
                  "text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/30",
                question.difficulty.level === "Hard" &&
                  "text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/30"
              )}>
              {question.difficulty.level}
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <Badge variant="secondary" className="text-xs font-normal">
            {question.category.name}
          </Badge>
          <Badge variant="secondary" className="text-xs font-normal">
            {question.language.language}
          </Badge>
          <Badge variant="secondary" className="text-xs font-normal capitalize">
            {question.visibility}
          </Badge>
        </div>
        {/* An upheld report nobody has fixed yet (moderation.md §4). */}
        <QuestionNeedsFixing questionId={question.id} className="!mt-3" />
      </CardHeader>

      <CardContent className="pb-2 pt-0">
        <Accordion type="single" collapsible className="w-full">
          <AccordionItem value="details" className="border-b-0">
            <AccordionTrigger className="py-2 text-sm font-medium flex justify-between hover:no-underline">
              <span className="text-sm font-medium">Answer Details</span>
            </AccordionTrigger>
            <AccordionContent className="px-px pt-1 pb-3">
              <div className="space-y-4">
                <QuestionMedia mediaUrl={question.mediaUrl} mediaType={question.mediaType} hidden={question.mediaHidden} credit={creditFrom(question.mediaCredit, question.mediaCreditUrl)} className="mb-3" />

                {/* Correct Answer Display */}
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Correct Answer
                  </p>
                  <div className="p-2.5 rounded-md bg-green-50 dark:bg-green-700/20 border border-green-200 dark:border-green-600/40 shadow-sm">
                    <p className="font-mono text-sm text-green-700 dark:text-green-300 font-semibold break-all">
                      {question.correctAnswer}
                    </p>
                  </div>
                </div>

                {/* Case Sensitive and Partial Match Display */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Evaluation Rules
                  </p>
                  <div className="p-3 rounded-md border bg-slate-50 dark:bg-slate-800/30 dark:border-slate-700/60 space-y-2.5">
                    <div className="flex items-start sm:items-center text-sm">
                      {question.isCaseSensitive ? (
                        <CaseSensitive className="h-4 w-4 mr-2.5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5 sm:mt-0" />
                      ) : (
                        <CaseSensitive className="h-4 w-4 mr-2.5 text-gray-500 dark:text-gray-400 flex-shrink-0 opacity-60 mt-0.5 sm:mt-0" />
                      )}
                      <span className="text-foreground/90 dark:text-foreground/80">
                        Case Sensitivity:{" "}
                        <span className="font-medium text-foreground dark:text-white">
                          {question.isCaseSensitive
                            ? "Enabled (Strict: 'A' ≠ 'a')"
                            : "Disabled (Flexible: 'A' = 'a')"}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-start sm:items-center text-sm">
                      {question.allowPartialMatch ? (
                        <SearchCheck className="h-4 w-4 mr-2.5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5 sm:mt-0" />
                      ) : (
                        <SearchX className="h-4 w-4 mr-2.5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5 sm:mt-0" />
                      )}
                      <span className="text-foreground/90 dark:text-foreground/80">
                        Match Type:{" "}
                        <span className="font-medium text-foreground dark:text-white">
                          {question.allowPartialMatch
                            ? "Partial Allowed (e.g., 'York' in 'New York')"
                            : "Exact Required (Must match fully)"}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                {question.acceptableAnswers.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">
                      Alternative Acceptable Answers
                    </p>
                    <ul className="space-y-1 text-sm">
                      {question.acceptableAnswers.map((answer, index) => (
                        <li
                          key={index}
                          className="p-1.5 px-2 rounded-md bg-muted/50 dark:bg-muted/30 border border-transparent dark:hover:border-foreground/20 font-mono text-xs">
                          {answer}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="text-xs text-muted-foreground pt-3 border-t dark:border-foreground/20">
                  Created:{" "}
                  <span className="font-medium">
                    {new Date(question.createdAt).toLocaleDateString(
                      undefined,
                      {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      }
                    )}
                  </span>
                </div>
                <QuestionUsage questionId={question.id} className="mt-3" />
              </div>
              <section className="flex items-center justify-end gap-2 mr-2">
                <DeleteQuestion
                  question={question}
                  questionType={QuestionType.TypeTheAnswer}
                />
                <TestQuestionButton
                  question={question}
                  questionType={QuestionType.TypeTheAnswer}
                />
                <UpdateTypeAnswerQuestionForm question={question} />
              </section>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  );
};

export default memo(TypeTheAnswerQuestionCard);
