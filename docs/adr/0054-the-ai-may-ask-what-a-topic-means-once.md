# 54. The AI may ask what an unfinished topic means, once

Date: 2026-12-21
Status: Accepted. Extends [ADR 0045](0045-a-broad-topic-is-planned-by-the-model-and-read-from-several-articles.md).

## Context

A topic cut off half-way ("The causes of the") or naming nothing ("stuff") went through like any
other. The topic plan could only call it one subject or many, and was told to say one when in doubt.
Grounding then either offered whatever articles shared a word with it, or found none and wrote the
quiz from memory without asking. The prompt demands exactly N questions, so the model could not object
either: the author got a quiz about a guess and lost one of the day's generations to it.

[ADR 0045](0045-a-broad-topic-is-planned-by-the-model-and-read-from-several-articles.md) and the
proposal before it kept the model away from judging topics: which meaning of "Mercury" is meant is
settled by Wikipedia's disambiguation page, because a model's opinion on it wasn't reliable.

Options weighed:

1. **Rules in code** (too short, ends on a preposition). Free, but "Rome" is short and complete, and a
   list of dangling words per language misses most cases and can't suggest an ending.
2. **Let the quiz model refuse.** It runs after the quota slot is taken, and a "refuse if unclear" line
   in a prompt that also says "EXACTLY N questions" is two instructions pulling apart.
3. **A third answer from the topic plan**, which already reads every topic before anything is spent.

## Decision

Option 3. The plan may answer `unclear`, with a question and up to four finished topics. The author is
asked before anything is looked up or reserved.

- **Unclear is narrow**: the subject is missing, or nothing is named. Wide, short, misspelt, ambiguous
  and unknown topics are not unclear. ADR 0045's line stands: the model never picks between meanings.
- **It asks once and never refuses.** Any answer, *Use it as it is* included, comes back with
  `topicConfirmed` and isn't questioned again.
- **It has its own switch**, `Ai:Source:Broad:AskWhenUnclear`.

Alongside it, writing from memory because *nothing fitted* is now asked about (`NoSource`), as an outage
already was. The cost is the same one: 15% wrong answers from memory against 4% from an article.

## Consequences

- No extra model call: the plan was already made. Its prompt is longer by two paragraphs.
- The risk is asking about topics that were fine. It is **not measured on the real model**; see
  `known-issues.md`. The eval records a question about any of its topics, all of which are complete.
- A topic whose language can't be told is asked about its language first, so "asdf" gets two questions.
- Without grounding, or when the plan isn't made (a spending cap, no generations left), nothing is asked.
