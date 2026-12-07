# 49. A fixed quiz comes back without a second review

Date: 2026-12-03
Status: Accepted

## Context

Upholding a report (ADR 0034, docs/media/moderation.md §4) resolved it — and that was the end of
it. The content still had the problem until somebody changed it, but nothing recorded that: the
quiz page said *Under review … you'll get a notification when it's decided* long after it was
decided, it didn't say which question had been upheld, and a held quiz stayed held until a
moderator remembered to release it. The author had no way to say "done".

Two questions decide the shape of the fix:

1. **What clears the flag?** Saving any edit after the uphold would clear it with no extra click,
   but questions don't record when they were edited (it would need an `UpdatedAt` on
   `QuestionBase`), and an edit that fixes a typo elsewhere would clear a flag about the answer.
2. **What happens to the hold?** A moderator could release every fixed quiz by hand — a second
   review — or the quiz could come back by itself.

## Decision

**An upheld report needs fixing until it is marked fixed**, by the content's author or a moderator
(`ContentReport.FixedAt`, `FixedById`; `POST /api/reports/fixed`). Marking it is a deliberate act
after the edit, not a side effect of saving.

**A quiz held for it is released by that act**, when nothing still stands against the quiz: no
upheld report on it or a question in its current version left unfixed, and no open harmful report
(`ReportFixService`). One exception: a hold placed *after* the last uphold is a moderator's own
decision, and only a moderator lifts it.

## Consequences

- The author can get their quiz back without waiting on the queue, and the quiz page and the
  question bank say exactly what to fix (reasons, what reporters said, the moderator's note).
- **Nobody checks the fix.** An author can mark something fixed without changing it. The audit
  log records who did (`moderation.reports.fixed`, `moderation.quiz.release-fixed`), a new report
  starts the process again, and harmful content that is reported again re-holds at the same
  threshold — but a bad-faith "fixed" is visible only in the log. If that happens in practice, the
  release should go to the moderators' queue instead (a *Fixed — check* lane) rather than this
  being undone.
- The rule "a later hold is the moderator's" leans on timestamps (`ModerationHeldAt` against the
  last uphold's `ResolvedAt`), not on a recorded reason for the hold. A hold reason column would
  make it explicit; it isn't worth a migration until a second kind of hold appears.
