# 48. A what-happens-next question is a question type, not a format

Date: 2026-11-29
Status: Accepted

## Context

A what-happens-next question plays a short video, freezes it, and asks the player which of four
options happens next; then the video plays on and shows them
([`../proposals/what-happens-next-questions.md`](../proposals/what-happens-next-questions.md)).

[ADR 0018](0018-quiz-formats-are-separate-verticals.md) decided that Associations is a format of its
own — and it rejected, by name, "a new question type inside the classic quiz". A reader who knows
that ADR will expect the same answer here, and the project's own habit has been that a new kind of
game is a format. So the opposite answer needs writing down.

## Decision

**It is a fourth `QuestionType` (`WhatHappensNext`) inside the Classic format**, not a third
`QuizFormat`. It can sit in a quiz beside any other question type.

ADR 0018's reason was that a board breaks the Classic contract: many actions per board, contents
served a tile at a time, a half-solved state, scoring by what wasn't revealed, turns. A
what-happens-next question breaks none of it. It is **served once, answered once, graded to a
`bool` and scored on the usual speed-weighted scale** — exactly what
[`../quiz/quiz-grading.md`](../quiz/quiz-grading.md) promises every Classic question. What is new is
only its prompt (a video that stops) and its feedback (the video plays on), and both live in its
own builder card and play view.

The one part that looks like a board's problem — the answer is readable in devtools if the whole
video is served — is solved the Classic way: the reveal is a separate file whose URL is withheld
until the answer is submitted, like the answer key and the `Explanation` already are.

## Alternatives considered

**A new format.** A vertical (tables, play service, grader, multiplayer orchestrator, UI) that
would duplicate Classic line for line, and a quiz couldn't mix these with ordinary questions.

**Video as ordinary question media plus a stop timestamp.** The stop, the reveal and the split
animation would then belong to any question with a video, and leak onto plain video questions
when video media is added to every type.

## Consequences

- **Multiplayer refuses these quizzes for now.** The Classic match loop serves a round to every
  player at once; videos buffer differently on each device, so a round needs a "wait until every
  player's video is ready" step first. Until then a lobby refuses a quiz containing one, on the
  server — a per-quiz guard alongside `QuizFormatGuard`, not a format.
- **The question's deadline includes its lead-up.** The timer starts after the video stops, so the
  server's deadline is the lead-up's stored duration + the split animation + the time limit.
- **A new type touches every place that switches on `QuestionType`**: grading, the play and review
  DTOs, the builder, the bank's type filter, data import/export, and `question-type-theme.ts`.
- **If the format ever grows rules of its own** — its own scoring, several stops per video — that is
  the moment to revisit this, and the ADR to supersede.
