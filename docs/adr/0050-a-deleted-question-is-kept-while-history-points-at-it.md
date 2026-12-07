# 50. A deleted question is kept while history points at it

Date: 2026-12-03
Status: Accepted

## Context

Deleting a question from the bank was refused whenever *any* quiz row pointed at it — including
rows of deleted quizzes (quizzes are only soft-deleted) and rows a quiz retired in an earlier
version (copy-on-write editing keeps them). Authors were told "this question is being used in a
quiz" about quizzes they had deleted, with no way to see which.

Those rows can't simply go. Answers point at a quiz's question row, and the row at the question,
both `Restrict`: they are people's results. Removing the question would mean removing them.

## Decision

- **"Used" means in the current version of a quiz that isn't deleted.** Only that refuses a
  delete, and `GET /api/questions/{id}/usage` says which quizzes (someone else's Draft or Unlisted
  quiz counted, not named).
- **Otherwise the question is deleted from the bank but kept** (`QuestionBase.DeletedAt`) when
  anything still points at it, and removed outright when nothing does.
- A kept question is gone from every bank read — lists, searches, pickers, get-by-id, attaching to
  a quiz — by one `Where` in `QuestionRepository.WithRelations`, not by the `QuestionBase` query
  filter: that filter is read by history too, and a filtered required navigation would drop
  results.

## Consequences

- History is untouched: results, analytics and reports on old sessions still show the question.
- A kept question can't be restored from the UI; it is a row with `DeletedAt` set if it ever needs
  to be.
- A new bank read that bypasses `QuestionRepository` would show kept questions — read through it.
