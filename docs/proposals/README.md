# Proposals

Changes that have been thought through but **not decided and not implemented**.

Everything else under `docs/` describes how the system behaves today. Everything in here describes
something it might do instead. If you're reading a file in this folder to find out what the code
currently does, you're in the wrong folder.

## Why these are separate

Each of these is a decision, not a task — they change scoring, data or a user-visible contract in a
way that can't be quietly reverted once it ships. Writing the reasoning down while it's fresh means
the trade-offs don't have to be rediscovered later, and means a "no" is as recoverable as a "yes".

## Lifecycle

- **Open** — the default. Not scheduled.
- **Accepted** — move the reasoning into the relevant `docs/quiz/` (or other) feature doc as
  current behaviour, and delete the proposal. It has served its purpose.
- **Rejected** — keep the file, mark it rejected at the top with the reason. A recorded "no" stops
  the same idea being re-proposed from scratch.

Each proposal is also summarised as a one-line entry in
[`deployment/known-issues.md`](../deployment/known-issues.md), so nothing is discoverable only from
here.

## Open

| Proposal | Question | Blocked on |
|---|---|---|
| [`partial-credit.md`](./partial-credit.md) | On a multi-select question with 3 correct options, does picking 2 score anything? | A decision. Also a real cost: `IsCorrect` is a `bool` through the whole grading, scoring, persistence and UI chain. |
| [`typed-answer-typo-tolerance.md`](./typed-answer-typo-tolerance.md) | Should `parid` be accepted for `paris`? | A decision — it changes what counts as correct, so it can't default to on. |
| [`quiz-creation-atomicity.md`](./quiz-creation-atomicity.md) | Should manual quiz creation become one transactional request, like the AI import already is? | Effort, and a product call about whether authored questions survive a failed save. |
| [`quiz-view-redesign.md`](./quiz-view-redesign.md) | **Partly shipped** — the one-page layout is built (see [`../quiz/quiz-analytics-page.md`](../quiz/quiz-analytics-page.md)). What remains: should the analytics DTO grow to carry per-option counts, submitted answer strings and drop-off point? | Backend work, plus a date-range parameter before the 7d/30d/All toggle can be honest. |
| [`paid-plans-and-payments.md`](./paid-plans-and-payments.md) | What do Free, Plus and Teacher each get and cost, and how is the money taken? **Provider decided: Paddle.** | Tiers, prices and the free quiz cap; then a registered business, Paddle approval, open signup, a paid AI vendor tier. |
| [`topic-disambiguation-and-source-tiers.md`](./topic-disambiguation-and-source-tiers.md) | **Accepted 2026-10-28; Wikipedia and Microsoft Learn shipped, on since 2026-11-07.** Which source a grounded generation reads, who picks when the topic is ambiguous, and what happens when the source is too thin. English source → non-English questions is rejected. Broad topics read from several articles since 2026-11-12 (ADR 0045). | Open: the other source tiers of §4d. Folds into `quiz/` and is deleted when those land or are rejected. |
| [`quick-play.md`](./quick-play.md) | Should Play ask for a category and a difficulty and start a quiz, instead of opening the catalogue? | **Set aside 2026-11-23.** Built on `quick-play`, not merged — the direction and look were dropped. The selection page redesign comes first. |
| [`legal-and-compliance-for-launch.md`](./legal-and-compliance-for-launch.md) | What terms, privacy, consent and age rules must exist before a public, paid launch? | Writing the documents and a lawyer's review. Code is ~2–3 days. |
| [`media-pipeline.md`](./media-pipeline.md) | **Mostly settled.** One upload pipeline for quiz and question media — storage, quotas, moderation, free image sources, AI-added media. | Being decided in rounds; §4 lists what is still open. |
| [`screenshot-import.md`](./screenshot-import.md) | **Accepted 2026-11-10; all three phases built** (screenshot import switched off). Screenshot import for admins, pasted questions for everyone, and a picker that offers only your own and Public questions. | Open: Wikipedia checking of suggested answers (Q30) and the mixed image search; then folds into `quiz/`. |
| [`what-happens-next-questions.md`](./what-happens-next-questions.md) | **Accepted 2026-11-29, not built.** A question type whose video stops; the player guesses what happens next, then the video plays on. | Building it: ffmpeg in the API image, presigned R2 uploads, the new type through grading, builder and play. |
