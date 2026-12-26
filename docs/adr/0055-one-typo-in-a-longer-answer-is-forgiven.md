# 55. One typo in a longer typed answer is forgiven

Date: 2026-12-26
Status: Accepted. Replaces the proposal *typed-answer typo tolerance* (2026-07-31).

## Context

"mitoxhondria" for *Mitochondria* scored nothing. The player is racing a clock, so this measured typing,
not knowledge. The proposal wanted a per-question switch, off by default, with one edit allowed from 5
letters and two from 9.

Two things in it didn't hold up:

- **Off by default fixes nothing.** Authors don't foresee typos, so almost no question would have it on.
  The reason given, not re-grading existing quizzes, matters little before launch.
- **Two edits is too many.** *Austria* is two edits from *Australia*, and one edit at 5 letters makes
  *Manet* right for *Monet*.

## Decision

On for every typed answer and every board guess, and narrow: **one** slip (a letter wrong, missing, extra,
or two neighbours swapped), in an answer of **6 or more** characters, with the **same first letter**.
Never in an answer with a digit, or in a script written without spaces.

**A case-sensitive question takes no typo.** An author who cares how an answer is written already has that
switch, so there is no new one; its help text says so.

**The player is shown how it is written.** A right typed answer that isn't what the player typed shows the
stored answer under it, so an accepted typo still teaches the spelling.

## Consequences

- Some wrong answers pass: *absorption* for *adsorption*. Nobody reports a point they shouldn't have had,
  so look at real submissions before loosening this. The author's way out is the case-sensitive switch.
- In a match it can decide a round. The same rule applies to everyone in it.
- Past plays keep their grade; only new submissions are judged this way.
- Rejected: phonetic matching (tuned to English), similarity scores (nobody can explain a 0.87), and
  dictionaries (most answers are names).
