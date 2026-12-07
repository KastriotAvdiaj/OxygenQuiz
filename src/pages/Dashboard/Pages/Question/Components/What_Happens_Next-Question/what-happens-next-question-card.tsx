import { memo } from "react";
import { NEEDS_FIXING_OUTLINE, QuestionNeedsFixing, useQuestionNeedsFixing } from "@/features/reports/components/needs-fixing-notice";
import { CheckCircle, Clapperboard, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { cn } from "@/utils/cn";
import { useIsAdminDashboard } from "@/pages/Dashboard/Pages/Quiz/quiz-paths";
import { ReviewVideo } from "@/features/what-happens-next/components/review-video";
import { QuestionType, type WhatHappensNextQuestion } from "@/types/question-types";
import { DeleteQuestion } from "../Re-Usable-Components/delete-question";
import { QuestionUsage } from "../Re-Usable-Components/question-usage";
import { OPTION_LETTERS } from "./what-happens-next-fields";
import UpdateWhatHappensNextQuestionForm from "./update-what-happens-next-question";

/** How far the cut has got on the server — a question that isn't Ready can't be published. */
const STATUS: Record<WhatHappensNextQuestion["videoStatus"], { label: string; className: string }> = {
  Ready: { label: "Video ready", className: "text-quiz-success border-quiz-success/40" },
  Processing: { label: "Video processing", className: "text-muted-foreground" },
  Failed: { label: "Video failed", className: "text-destructive border-destructive/40" },
};

/**
 * A What happens next? question in the question bank — the same card as the other types, with the
 * clip in place of an image: the lead-up and the reveal on one timeline (`ReviewVideo`, the
 * results review's player), and the video's status. No Test button: a clip question can only be
 * tried by playing it.
 */
export const WhatHappensNextQuestionCard = ({ question }: { question: WhatHappensNextQuestion }) => {
  const showId = useIsAdminDashboard();
  // An upheld report nobody has fixed: a red outline, whether or not its notice is hidden.
  const needsFix = useQuestionNeedsFixing(question.id);
  const status = STATUS[question.videoStatus] ?? STATUS.Processing;

  return (
    <Card className={cn("mb-4 overflow-hidden border shadow-sm dark:border-foreground/20 dark:bg-primary/10", needsFix && NEEDS_FIXING_OUTLINE)}>
      <CardHeader className="pb-2 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex-1 text-lg leading-tight">{question.text}</CardTitle>
          <div className="flex flex-shrink-0 items-center gap-2">
            {showId && (
              <Badge variant="outline" className="text-xs">
                ID: {question.id}
              </Badge>
            )}
            <Badge variant="outline" className={cn("gap-1 text-xs", status.className)}>
              <Clapperboard className="h-3 w-3" aria-hidden="true" />
              {status.label}
            </Badge>
            <Badge variant="outline">{question.difficulty.level}</Badge>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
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
            <AccordionTrigger className="flex justify-between py-2 text-sm font-medium hover:no-underline">
              <span className="text-sm font-medium">Video and options</span>
            </AccordionTrigger>
            <AccordionContent className="px-px pb-3 pt-1">
              <div className="space-y-3">
                {question.mediaHidden ? (
                  <p className="rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">
                    Video hidden — reported as inappropriate.
                  </p>
                ) : (
                  <ReviewVideo leadUpUrl={question.mediaUrl} revealUrl={question.revealUrl} stopFrameUrl={question.stopFrameUrl} />
                )}
                {question.videoStatus === "Failed" && question.videoError && (
                  <p className="text-sm text-destructive">{question.videoError}</p>
                )}

                <ul className="grid gap-2 sm:grid-cols-2">
                  {question.answerOptions.map((option, i) => (
                    <li
                      key={option.id}
                      className={cn(
                        "flex items-center gap-2 rounded-md border p-2 text-sm",
                        option.isCorrect
                          ? "border-quiz-success/40 bg-quiz-success/10"
                          : "border-border bg-muted/40",
                      )}
                    >
                      <span className="w-4 text-center font-bold text-muted-foreground" aria-hidden="true">
                        {OPTION_LETTERS[i]}
                      </span>
                      {option.isCorrect ? (
                        <CheckCircle className="h-4 w-4 shrink-0 text-quiz-success" aria-label="What really happens" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      )}
                      <span className="flex-1">{option.text}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-2 border-t pt-2 text-xs text-muted-foreground dark:border-foreground/30">
                  Created:{" "}
                  {new Date(question.createdAt).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </div>
                <QuestionUsage questionId={question.id} className="mt-3" />
              </div>
              <section className="mr-2 flex items-center justify-end gap-2">
                <DeleteQuestion question={question} questionType={QuestionType.WhatHappensNext} />
                <UpdateWhatHappensNextQuestionForm question={question} />
              </section>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  );
};

export default memo(WhatHappensNextQuestionCard);
