import { describe, expect, it } from "vitest";
import { QuestionType } from "@/types/question-types";
import { becomesMixed, isMixed } from "../mixed-questions";

const clip = { type: QuestionType.WhatHappensNext };
const text = { type: QuestionType.MultipleChoice };

describe("clips mixed with other questions", () => {
  it("is mixed only with both a clip and another type", () => {
    expect(isMixed([clip, clip])).toBe(false);
    expect(isMixed([text, { type: QuestionType.TrueFalse }])).toBe(false);
    expect(isMixed([clip, text])).toBe(true);
    expect(isMixed([])).toBe(false);
  });

  it("is noticed at the add that mixes it — from either side — and not again after", () => {
    expect(becomesMixed([text], [clip])).toBe(true);
    expect(becomesMixed([clip], [text, text])).toBe(true);
    expect(becomesMixed([clip, text], [text])).toBe(false); // already mixed: said before
    expect(becomesMixed([clip], [clip])).toBe(false);
    expect(becomesMixed([], [clip, text])).toBe(true); // a batch that mixes on its own
    expect(becomesMixed([text], [])).toBe(false);
  });
});
