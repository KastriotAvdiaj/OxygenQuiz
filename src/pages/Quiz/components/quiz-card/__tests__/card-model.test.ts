import { difficultyRank, quizSizeLabel } from "../card-model";

// Expert had no bars on its cards until 2026-12-23: the meter knew three of the four seeded levels.
describe("difficultyRank", () => {
  test("every seeded level has its bars, easiest first", () => {
    expect(["Easy", "Medium", "Hard", "Expert"].map(difficultyRank)).toEqual([1, 2, 3, 4]);
  });

  test("a level an admin added has none", () => {
    expect(difficultyRank("Fiendish")).toBeNull();
  });
});

// A board has no questions, so the Classic "N questions" line would read "0 questions" on every
// Associations card. See docs/quiz/quiz-card.md.
describe("quizSizeLabel", () => {
  test("a Classic quiz shows its question count", () => {
    expect(quizSizeLabel({ format: "Classic", questionCount: 13 })).toEqual({
      count: 13,
      label: "questions",
    });
  });

  test("one question is singular", () => {
    expect(quizSizeLabel({ format: "Classic", questionCount: 1 })).toEqual({
      count: 1,
      label: "question",
    });
  });

  test("an Associations quiz shows no count — never '0 questions'", () => {
    expect(quizSizeLabel({ format: "Associations", questionCount: 0 })).toEqual({
      count: null,
      label: "Associations board",
    });
  });
});
