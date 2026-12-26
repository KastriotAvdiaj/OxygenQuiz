import { UserBasic } from "./user-types";
import { PaginatedResponse } from "./common-types";

export type CategoryDTO = {
  id: number;
  name: string;
  emoji: string;
  /** The category's colours as a JSON array of hex strings (`QuestionCategoryDTO`); read with
   *  `parseQuizPalette`. Sent on a quiz's detail read, so a full `Quiz` can colour its own UI. */
  colorPaletteJson?: string | null;
  gradient?: boolean;
  /** The icon picked for it, a `CATEGORY_ICONS` key; null when it comes from the name. */
  icon?: string | null;
};

export type DifficultyDTO = {
  id: number;
  level: string;
  weight: number;
  /** Admin-only — see the note on `QuestionCategory.username`. */
  username?: string;
  createdAt:string;
};

export type LanguageDTO = {
  id: number;
  language: string;
  /** Admin-only — see the note on `QuestionCategory.username`. */
  username?: string;
  createdAt:string;
};

export type AnswerOption = {
  id: number;
  text: string;
  isCorrect: boolean;
};

export enum QuestionType {
  MultipleChoice = "MultipleChoice",
  TrueFalse = "TrueFalse",
  TypeTheAnswer = "TypeTheAnswer",
  /** A video stops; the player picks what happens next (ADR 0048). A multiple-choice question in
   *  the backend's model, its own type everywhere a type is shown or listed. */
  WhatHappensNext = "WhatHappensNext",
}

/**
 * Kind of media attached to a question. Mirrors the backend `QuestionMediaType` enum
 * (serialized as these strings). A question carries at most one attachment.
 */
export type QuestionMediaType = "None" | "Image" | "Audio" | "Video";

export type QuestionCategory = {
  id: number;
  createdAt: string;
  colorPaletteJson: string;
  gradient: boolean;
  /** The icon an admin picked, a `CATEGORY_ICONS` key; null when it comes from the name. */
  icon?: string | null;
  name: string;
  /**
   * Who created the row. **Only present on the admin search response**
   * (`GET /api/questioncategories/search`, role-gated) — the public list, the single-category
   * read and the categories embedded in question and quiz payloads all omit it, because who
   * created a lookup row is admin metadata and those responses are readable anonymously.
   *
   * Optional for that reason: if you are rendering this outside the dashboard's category
   * table, it is undefined and that is correct, not a bug to work around.
   */
  username?: string;
};

export type QuestionDifficulty = {
  id: number;
  level: string;
  /** Admin-only — see the note on `QuestionCategory.username`. */
  username?: string;
  weight: number;
  createdAt: string;
};

export type QuestionLanguage = {
  id: number;
  language: string;
  /** Admin-only — see the note on `QuestionCategory.username`. */
  username?: string;
  createdAt: string;
};

export interface QuestionBase {
  id: number;
  text: string;
  visibility: string;
  difficulty: DifficultyDTO;
  category: CategoryDTO;
  language: LanguageDTO;
  /** The attached image or clip's asset — what an editor sends back on save. */
  mediaAssetId?: string | null;
  /** Written by the API from the asset; null when there's no media. */
  mediaUrl?: string | null;
  /** Under a moderation cover pending review (docs/media/moderation.md). */
  mediaHidden?: boolean;
  /** Credit for an image from Pexels or Wikimedia Commons, linked to its source page. */
  mediaCredit?: string | null;
  mediaCreditUrl?: string | null;
  mediaType?: QuestionMediaType;
  /** Optional "why", shown to players after they answer. Null when the author wrote none. */
  explanation?: string | null;
  createdAt: string;
  user: UserBasic;
  type: QuestionType;
}

export interface MultipleChoiceQuestion extends QuestionBase {
  type: QuestionType.MultipleChoice;
  answerOptions: AnswerOption[];
  allowMultipleSelections: boolean;
}

export interface TrueFalseQuestion extends QuestionBase {
  type: QuestionType.TrueFalse;
  correctAnswer: boolean;
}

export interface TypeTheAnswerQuestion extends QuestionBase {
  type: QuestionType.TypeTheAnswer;
  correctAnswer: string;
  isCaseSensitive: boolean;
  allowPartialMatch: boolean;
  acceptableAnswers: string[];
}

/** The authoring view (`WhatHappensNextQuestionDTO`): `mediaUrl` is the lead-up, and the reveal is
 *  here as the options' `isCorrect` are — the play payload withholds both. ADR 0048. */
export interface WhatHappensNextQuestion extends QuestionBase {
  type: QuestionType.WhatHappensNext;
  answerOptions: AnswerOption[];
  allowMultipleSelections: false;
  videoCutId?: string | null;
  /** Ready means attached and playable; a quiz with a question not Ready can't be published. */
  videoStatus: "Processing" | "Ready" | "Failed";
  videoError?: string | null;
  startMs: number;
  stopMs: number;
  endMs: number;
  revealUrl?: string | null;
  stopFrameUrl?: string | null;
  leadUpDurationMs?: number | null;
}

export type AnyQuestion =
  | MultipleChoiceQuestion
  | TrueFalseQuestion
  | TypeTheAnswerQuestion
  | WhatHappensNextQuestion;

export type IndividualQuestion = {
  id: number;
  text: string;
  createdAt: string;
  userId: string;
  user: UserBasic;
  difficulty: string;
  language: string;
  languageId: number;
  difficultyId: number;
  category: string;
  visibility: string;
  categoryId: number;
  answerOptions: AnswerOption[];
};

export type PaginatedQuestionResponse = PaginatedResponse<QuestionBase>;
export type PaginatedMultipleChoiceQuestionResponse = PaginatedResponse<MultipleChoiceQuestion>;
export type PaginatedTrueFalseQuestionResponse = PaginatedResponse<TrueFalseQuestion>;
export type PaginatedTypeTheAnswerQuestionResponse = PaginatedResponse<TypeTheAnswerQuestion>;