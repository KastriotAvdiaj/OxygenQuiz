import type { MediaSelection } from "@/features/media/api/upload-media";
import type { VideoCutSelection } from "@/features/what-happens-next/api/video-cuts";
import { AnyQuestion, QuestionBase, QuestionCategory, QuestionDifficulty, QuestionLanguage, QuestionType } from "@/types/question-types";
import { Control, UseFormRegister, FormState, UseFormSetValue, UseFormWatch, UseFormClearErrors } from "react-hook-form";
import { CreateQuizInput } from "../../api/create-quiz";

export interface FormProps {
  register: UseFormRegister<CreateQuizInput>;
  control: Control<CreateQuizInput>;
  formState: FormState<CreateQuizInput>;
  setValue: UseFormSetValue<CreateQuizInput>;
  watch: UseFormWatch<CreateQuizInput>;
  clearErrors: UseFormClearErrors<CreateQuizInput>;
}

export interface QueryData {
  questions: QuestionBase[];
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  languages: QuestionLanguage[];
  isLoading: boolean;
  error: Error | null;
}

export enum PointSystem {
  Standard = "Standard",
  Double = "Double",
  Quadruple = "Quadruple",
}

export interface QuestionSettings {
  pointSystem: string;
  timeLimitInSeconds: number;
  orderInQuiz: number;
}

export interface QuestionSettingsMap {
  [questionId: number]: Partial<QuestionSettings>;
}

export const DEFAULT_QUESTION_SETTINGS: QuestionSettings = {
  pointSystem: "Standard",
  timeLimitInSeconds: 10,
  orderInQuiz: 0,
};
export interface NewAnswerOption{
  id?:number;
  text:string;
  isCorrect: boolean;
}

export interface NewQuestionBase {
  id: number;
  text: string;
  visibility: string;
  difficultyId: number;
  categoryId: number;
  languageId: number;
  /** The attached image or clip. Only its `assetId` is sent; the rest is for the preview. */
  media?: MediaSelection | null;
  /** Optional "why" shown to players after they answer. Empty means none. */
  explanation?: string;
  type: QuestionType;
}

export interface NewMultipleChoiceQuestion extends NewQuestionBase {
  type: QuestionType.MultipleChoice;
  answerOptions: NewAnswerOption[];
  allowMultipleSelections: boolean;
}

export interface NewTrueFalseQuestion extends NewQuestionBase {
  type: QuestionType.TrueFalse;
  correctAnswer: boolean;
}

export interface NewTypeTheAnswerQuestion extends NewQuestionBase {
  type: QuestionType.TypeTheAnswer;
  correctAnswer: string;
  isCaseSensitive: boolean;
  allowPartialMatch: boolean;
  acceptableAnswers: { value: string }[];
}

/** Four options, one correct, and a video cut (ADR 0048). Its media is the cut, never `media`. */
export interface NewWhatHappensNextQuestion extends NewQuestionBase {
  type: QuestionType.WhatHappensNext;
  answerOptions: NewAnswerOption[];
  video: VideoCutSelection | null;
}

export type NewAnyQuestion =
  | NewMultipleChoiceQuestion
  | NewTrueFalseQuestion
  | NewTypeTheAnswerQuestion
  | NewWhatHappensNextQuestion;

export type QuizQuestion = AnyQuestion | NewAnyQuestion;


