import { useEffect, useMemo, useState } from "react";
import { useQuiz } from "../../Quiz-questions-context";
import { NewAnswerOption, NewWhatHappensNextQuestion } from "../../types";
import { useDebounce } from "@/hooks/use-debounce";
import { Input, Label } from "@/components/ui/form";
import { Switch } from "@/components/ui";
import { BaseQuestionFormCard } from "./display-base-quiz-question-card";
import { getQuestionTypeStyles } from "../../question-type-theme";
import { getErrorAwareStyles, useFormValidation, ValidationErrorsDisplay } from "@/hooks/use-questionForm";
import { VideoCutEditor } from "@/features/what-happens-next/components/video-cut-editor";
import type { VideoCutSelection } from "@/features/what-happens-next/api/video-cuts";

interface WhatHappensNextFormCardProps {
  question: NewWhatHappensNextQuestion;
}

const LETTERS = ["A", "B", "C", "D"] as const;

/**
 * The builder's editor for a What happens next? question (ADR 0048): the question text, the video
 * — uploaded and cut in place — and four options, exactly one of them what really happens. No
 * image picker: the video is the question's media. Writes back to the builder like the other
 * cards, debounced.
 */
export const WhatHappensNextFormCard: React.FC<WhatHappensNextFormCardProps> = ({ question }) => {
  const [questionText, setQuestionText] = useState(question.text);
  const [explanation, setExplanation] = useState(question.explanation ?? "");
  const [video, setVideo] = useState<VideoCutSelection | null>(question.video);
  const [answerOptions, setAnswerOptions] = useState<NewAnswerOption[]>(question.answerOptions);
  const { updateQuestion, patchDraft, getQuestionErrors, questionErrors } = useQuiz();
  const { hasErrors, getFieldError, getAnswerOptionError, getGeneralErrors } =
    useFormValidation(question.id, questionErrors, getQuestionErrors);

  const current = useMemo(
    () => ({ text: questionText, explanation, video, answerOptions }),
    [questionText, explanation, video, answerOptions],
  );
  const debounced = useDebounce(current, 300);

  // The builder's cards all push their debounced state up this way (see the multiple-choice card).
  useEffect(() => {
    updateQuestion(question.id, {
      id: question.id,
      categoryId: question.categoryId,
      difficultyId: question.difficultyId,
      languageId: question.languageId,
      type: question.type,
      visibility: question.visibility,
      media: null,
      text: debounced.text,
      explanation: debounced.explanation,
      video: debounced.video,
      answerOptions: debounced.answerOptions,
    });
  }, [debounced, question.id, question.type, updateQuestion]);

  // The video goes to the builder at once, not after the debounce: a cut can finish after this
  // card has gone (the author opened another question — video-cut-sessions.ts), and a debounced
  // write from an unmounted card never happens.
  const changeVideo = (next: VideoCutSelection | null) => {
    setVideo(next);
    patchDraft(question.id, { video: next });
  };

  const setText = (index: number, text: string) =>
    setAnswerOptions((options) => options.map((o, i) => (i === index ? { ...o, text } : o)));

  // One answer only: marking an option unmarks the others.
  const markCorrect = (index: number) =>
    setAnswerOptions((options) => options.map((o, i) => ({ ...o, isCorrect: i === index })));

  const styles = getErrorAwareStyles(hasErrors, getQuestionTypeStyles(question.type));
  const videoError = getFieldError("videoCutId")?.message;

  return (
    <BaseQuestionFormCard
      questionText={questionText}
      onQuestionTextChange={setQuestionText}
      borderColor={styles.borderColor}
      backgroundColor={styles.backgroundColor}
      questionType={question.type}
      showMediaPicker={false}
      questionTextError={getFieldError("text")}
      explanation={explanation}
      onExplanationChange={setExplanation}
      explanationError={getFieldError("explanation")}
    >
      <div className="space-y-4">
        <VideoCutEditor sessionKey={question.id} value={video} onChange={changeVideo} error={videoError} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {answerOptions.map((option, index) => {
            const error = getAnswerOptionError(index);
            return (
              <div
                key={option.id ?? index}
                className={`flex items-center gap-3 rounded-lg border p-3 transition-all ${
                  option.isCorrect
                    ? "border-green-500 bg-green-50 dark:bg-green-950/20"
                    : error
                      ? "border-red-500 bg-red-50 dark:bg-red-950/20"
                      : "border-border bg-background"
                }`}
              >
                <span className="w-4 text-center text-sm font-bold text-muted-foreground" aria-hidden="true">
                  {LETTERS[index]}
                </span>
                <div className="flex-1">
                  <Input
                    aria-label={`Option ${LETTERS[index]}`}
                    placeholder={index === 0 ? "e.g. He trips on the top step" : `Option ${LETTERS[index]}…`}
                    variant={error ? "isIncorrect" : option.isCorrect ? "isCorrect" : "minimal"}
                    value={option.text}
                    onChange={(e) => setText(index, e.target.value)}
                    error={error}
                  />
                </div>
                <div className="flex flex-col items-center gap-1">
                  <Switch
                    checked={option.isCorrect}
                    onCheckedChange={() => markCorrect(index)}
                    aria-label={`Option ${LETTERS[index]} is what really happens`}
                  />
                  <Label className="text-xs text-muted-foreground">Happens</Label>
                </div>
              </div>
            );
          })}
        </div>

        <ValidationErrorsDisplay errors={getGeneralErrors(["text", "explanation", "answerOptions", "videoCutId"])} />
      </div>
    </BaseQuestionFormCard>
  );
};
