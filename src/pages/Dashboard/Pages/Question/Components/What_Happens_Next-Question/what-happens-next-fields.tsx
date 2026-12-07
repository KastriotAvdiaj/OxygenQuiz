import type { UseFormReturn } from "react-hook-form";
import { Input, Label } from "@/components/ui/form";
import { Switch } from "@/components/ui";
import { CategorySelect } from "../../Entities/Categories/Components/select-question-category";
import { DifficultySelect } from "../../Entities/Difficulty/Components/select-question-difficulty";
import { LanguageSelect } from "../../Entities/Language/components/select-question-language";
import { QuestionVisibilityField } from "../../Entities/select-visibility";
import type { WhatHappensNextInput } from "../../api/What_Happens_Next-Question/what-happens-next-question";
import type { QuestionCategory, QuestionDifficulty, QuestionLanguage } from "@/types/question-types";
import { ExplanationField } from "@/common/QuestionExplanation";
import { VideoCutEditor } from "@/features/what-happens-next/components/video-cut-editor";
import type { VideoCutSelection } from "@/features/what-happens-next/api/video-cuts";
import { cn } from "@/utils/cn";

export const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

interface WhatHappensNextFieldsProps {
  methods: UseFormReturn<WhatHappensNextInput>;
  /** The editor's cut. Kept by the form's owner, so a save can reset it with the form. */
  video: VideoCutSelection | null;
  onVideoChange: (next: VideoCutSelection | null) => void;
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  languages: QuestionLanguage[];
  /** Shown in the visibility select until the form has a value. */
  defaultVisibility: string;
  /** Above the question field — the edit form's notices. */
  notice?: React.ReactNode;
}

/**
 * The fields of a What happens next? question in the question bank — one body for the create and
 * the edit drawer (both from the bottom: the video editor needs the room). Two columns on a wide
 * screen, the video and its question on the left and the options and filing on the right; one on a
 * narrow screen. docs/quiz/question-bank.md, "Creating".
 */
export function WhatHappensNextFields({
  methods: { register, formState, setValue, watch, clearErrors },
  video,
  onVideoChange,
  categories,
  difficulties,
  languages,
  defaultVisibility,
  notice,
}: WhatHappensNextFieldsProps) {
  const options = watch("answerOptions") ?? [];
  const errors = formState.errors;
  const optionsError = errors.answerOptions?.message ?? errors.answerOptions?.root?.message;

  // The editor reports the cut; the form carries only its id (never a URL — ADR 0032).
  const changeVideo = (next: VideoCutSelection | null) => {
    onVideoChange(next);
    setValue("videoCutId", next?.cutId as string, { shouldValidate: formState.isSubmitted });
  };

  // One answer only: marking an option unmarks the others.
  const markCorrect = (index: number) => {
    OPTION_LETTERS.forEach((_, i) => setValue(`answerOptions.${i}.isCorrect`, i === index));
    if (formState.isSubmitted) clearErrors("answerOptions");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {/* The video and the question that goes over it. */}
      <div className="min-w-0 space-y-4">
        {notice}
        <Input
          label="Question"
          variant="minimal"
          id="questionText"
          className={cn("w-full py-2", errors.text && "border-red-500")}
          placeholder="He carries the cake up the stairs. What happens next?"
          autoFocus
          error={errors.text}
          registration={register("text")}
        />
        <VideoCutEditor value={video} onChange={changeVideo} error={errors.videoCutId?.message} />
      </div>

      {/* What could happen, and the rest. */}
      <div className="min-w-0 space-y-5">
        <div className="space-y-2">
          <Label className="block text-sm font-medium text-foreground">
            Options{" "}
            <span className="text-xs font-normal text-muted-foreground">— mark the one that really happens</span>
          </Label>
          {OPTION_LETTERS.map((letter, index) => {
            const correct = options[index]?.isCorrect === true;
            const error = errors.answerOptions?.[index]?.text;
            return (
              <div
                key={letter}
                className={cn(
                  "flex items-center gap-3 rounded-lg border p-2.5 transition-colors",
                  correct
                    ? "border-quiz-success bg-quiz-success/10"
                    : error
                      ? "border-destructive bg-destructive/5"
                      : "border-border bg-background dark:border-foreground/30",
                )}
              >
                <span className="w-4 text-center text-sm font-bold text-muted-foreground" aria-hidden="true">
                  {letter}
                </span>
                <div className="flex-1">
                  <Input
                    aria-label={`Option ${letter}`}
                    placeholder={index === 0 ? "e.g. He trips on the top step" : `Option ${letter}…`}
                    variant={error ? "isIncorrect" : correct ? "isCorrect" : "minimal"}
                    error={error}
                    registration={register(`answerOptions.${index}.text`)}
                  />
                </div>
                <div className="flex flex-col items-center gap-1">
                  <Switch
                    checked={correct}
                    onCheckedChange={() => markCorrect(index)}
                    aria-label={`Option ${letter} is what really happens`}
                  />
                  <span className="text-xs text-muted-foreground" aria-hidden="true">
                    Happens
                  </span>
                </div>
              </div>
            );
          })}
          {optionsError && <p className="text-sm font-semibold text-destructive">{optionsError}</p>}
        </div>

        <section className="grid grid-cols-2 gap-4 border-t pt-4 dark:border-foreground/30">
          <CategorySelect
            label="Category"
            categories={categories}
            value={watch("categoryId")?.toString() || ""}
            onChange={(v: string) => setValue("categoryId", parseInt(v, 10))}
            includeAllOption={false}
            error={errors.categoryId?.message}
            clearErrors={() => clearErrors("categoryId")}
          />
          <DifficultySelect
            label="Difficulty"
            difficulties={difficulties}
            value={watch("difficultyId")?.toString() || ""}
            onChange={(v: string) => setValue("difficultyId", parseInt(v, 10))}
            includeAllOption={false}
            error={errors.difficultyId?.message}
            clearErrors={() => clearErrors("difficultyId")}
          />
          <LanguageSelect
            label="Language"
            languages={languages}
            value={watch("languageId")?.toString() || ""}
            includeAllOption={false}
            onChange={(v: string) => setValue("languageId", parseInt(v, 10))}
            error={errors.languageId?.message}
            clearErrors={() => clearErrors("languageId")}
          />
          <QuestionVisibilityField
            label="Visibility"
            value={watch("visibility") ?? defaultVisibility}
            onChange={(value: string) => setValue("visibility", value)}
            error={errors.visibility?.message}
            clearErrors={() => clearErrors("visibility")}
          />
        </section>

        {/* Optional "why", shown with the answer — docs/quiz/question-explanations.md. */}
        <ExplanationField registration={register("explanation")} error={errors.explanation} />
      </div>
    </div>
  );
}
