/**
 * How an answer looks. After submitting, every option is judged (2026-12-26): the right one and the
 * one picked are solid, because they are the result; the other wrong ones are a muted red, so all of
 * them read as wrong without competing with it.
 */
export type AnswerState = "idle" | "selected" | "correct" | "wrongPick" | "wrong";

/** What each option is once the answer is known. `correct` is the key; empty when it wasn't sent. */
export const answerState = <T,>(
  option: T,
  { picked, correct, judged, timedOut }: { picked: T[]; correct: T[]; judged: boolean; timedOut: boolean }
): AnswerState => {
  const isPicked = picked.includes(option);
  if (!judged) return isPicked ? "selected" : "idle";
  if (correct.includes(option)) return "correct";
  // A timed-out pick was never submitted: wrong like the others, not the player's wrong answer.
  if (isPicked && !timedOut) return "wrongPick";
  // Without the key, an option nobody picked can't be called wrong.
  return correct.length > 0 ? "wrong" : "idle";
};
