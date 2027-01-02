# In-App AI Generation — How It Actually Works

**This is the living document for the feature as built.** The plan
([`ai-quiz-generation-plan.md`](ai-quiz-generation-plan.md)) says what we intend; this says what
the code does today, and §9 keeps an honest register of the gaps we have not closed.

Update this file in the same commit as the behaviour it describes. A gap that gets fixed moves
out of §9; a gap discovered while implementing gets added to it, even if it isn't fixed yet —
especially then.

Status: **slices 2.0, 2.1 and 2.3.** Topic and Source modes, the one-box wizard, quota, spend
caps, kill switch, and a single server-owned prompt shared with copy-paste. Source mode takes
pasted text or an uploaded PDF, Word or text file (§2d) — **built, and closed on the current
model** until a vendor entry allows it. Topic mode can be **grounded** in a Wikipedia article,
or for English technical topics a Microsoft Learn page (§2e) — **built end to end, measured, and
on** since 2026-11-07 with DeepSeek V4.1 Flash through OpenRouter (`openrouter-deepseek`).
**Not yet: streaming progress (2.2).** Last updated: 2026-11-07

---

## 1. Where this sits in the bigger flow

The user's journey is unchanged from Phase 1 except for one step. They configure the quiz, they
get questions, they review them in the quiz overview — the builder's reading view, answers
hidden until revealed ([quiz-overview.md](quiz-overview.md)) — and they save through the existing
atomic import. The only new thing is *how the questions arrive*.

```mermaid
flowchart LR
    S1["Step 1\nTitle, category,\nlanguage, difficulty"] --> S2

    subgraph S2["Step 2 — get questions"]
        direction TB
        A["Copy prompt →\nuser's own LLM →\npaste reply"]
        B["Generate\n(NEW — this document)"]
    end

    S2 --> P["parse-ai-output.ts\nUNCHANGED"]
    P --> R["Step 3 — review in\nthe quiz overview\n(ADR 0026)"]
    R --> I["POST /quiz/ai-import\none transaction\nUNCHANGED"]
```

Both branches of step 2 produce the same thing: a `{ "questions": [...] }` JSON object of
unknown quality. Everything after step 2 cannot tell them apart, and that is deliberate — it
means in-app generation inherits every guarantee the copy-paste flow already had.

---

## 1a. The one-box flow, and the invariant it bends

The wizard's first screen is a topic and a Generate button. Everything else is inferred and
lands **pre-filled in the review step**, where the human confirms or changes it:

| Field | Where it comes from |
|---|---|
| Title | Model suggests it. Free text — nothing to resolve. |
| Category | Model picks from the category **names** we send. Unmatched → blank. |
| Language | Model picks from the language **names** we send, normally matching the language the topic was typed in, and writes the questions in it. |
| Difficulty | **Asked for**, since 2026-11-15: a slider over the instance's ratings, easiest first, starting on the middle one — drawn as a stepped meter, one rising bar per rating, with what it does in an ⓘ beside the label rather than a line under it (`DifficultySlider`). The questions are written for that level and the quiz is rated with it ([ADR 0047](../adr/0047-the-wizard-asks-how-hard.md)). Still changeable in the builder. |
| Count, types, extra instructions, Add pictures | Defaults (Add pictures off), shown in the details form under the topic box. |

**The wizard asks for what the model needs, and nothing the builder already owns.** Title,
description, category, language and difficulty were all fields on this form until 2026-09-16,
and every one of them was a second ask: the builder shows all five, filled in, on the very next
screen — so the wizard was collecting them once with no questions on screen to judge by, and
again with them. What is left is the topic, how many questions, which types, and any extra
steer. See [ADR 0014](../adr/0014-the-wizard-asks-for-the-brief-not-the-quiz.md) for why that
does not reopen the hidden-defaults problem ADR 0001 was written about.

**Difficulty came back, because it is brief and not filing.** With nothing asked, the model had
no level to aim at and the quiz was rated with the middle row of the difficulty table: an easy
general-knowledge quiz was labelled *Hard* (2026-11-15). How hard to make it is something the
model needs before it writes, like the count and the types. The slider's level travels as
`targetDifficulty` — a name, one of `difficultyNames`, which are sent easiest first — and the
prompt aims at it: most questions at the level, a few one step either side, with the two ends
described by who could answer (what most adults know without studying the subject; what only
someone who has studied it would). The rating is therefore what was **asked for**, not something
measured: read the questions before trusting it.

What remains is **visible, not hidden**. The form has been an inline accordion, a centred dialog
and a right-hand drawer, and every version traded one problem for another: the accordion
tripled the height of the wizard's one screen and pushed Generate out of view, and the overlays
fixed that by concealing their own contents — which is why the trigger had to grow a "3 set"
badge, and why a user who never opened it never learned the knobs existed. That is settled by
layout, not disclosure — and with three controls left it is a single column; the
`md:grid-cols-2` split went with the column it was balancing. Only the topic carries a
"Recommended" mark; the section header states once that everything under it is optional, so no
field repeats "(optional)" in its own label. Fields write straight through — no draft state to
apply or cancel, since everything is confirmed again at review.

This changes a rule the original design stated flatly — *"Do NOT output a category or a language"*
— so it is worth being precise about what moved and what did not.

**Unchanged.** A *question* is never classified by the model. Questions inherit the quiz's
category and language, the prompt still forbids per-question classification, and
`AiQuizImportCM` still refuses to accept it. No entity is ever created: a suggested name is
matched case-insensitively against the list we supplied and discarded if it doesn't match.
No id crosses the API in either direction.

**Changed.** The *quiz's* category and language are now **always suggested** by the model. The
original rule existed to stop the AI determining classification; what it accidentally also
enforced was that the human express their choice through a dropdown *before* generating. Those
are different things. Confirming a pre-filled value in a review step the user already passes
through is the same decision, made at a better moment — and once that argument is accepted, the
dropdown before generating has nothing left to do, which is what eventually removed it.

**Why that's still safe.** Three independent gates survive: the model can only name things that
exist, the server re-checks the name against what it sent, and `CreateAiQuizAsync` validates the
resolved id inside the import transaction — including the refusal to accept `Unspecified`. The
worst case is a wrong-but-real category on a Draft quiz that a human is looking at.

---

## 2. The pieces

| Piece | File | What it is responsible for |
|---|---|---|
| Config | `Services/Ai/AiOptions.cs` | Every tunable. Bound from the `"Ai"` section. |
| Contracts | `Services/Ai/AiGenerationContracts.cs` | Modes, statuses, the closed error-code set, request/outcome records. |
| Prompt | `Services/Ai/AiPromptBuilder.cs` | The prompt text, both modes. No IDs, ever. |
| Provider | `Services/Ai/IQuizAiProvider.cs`, `OpenAiCompatibleQuizAiProvider.cs` | Prompt in, raw reply out. Retries transport failures. Knows nothing about quizzes — or about which vendor answers (§2a). |
| Fake provider | `Services/Ai/FakeQuizAiProvider.cs` | Canned replies, no network, no cost. `Ai:Provider="Fake"`. Everything downstream still runs for real. |
| JSON | `Services/Ai/AiJsonExtractor.cs` | "Is there a usable JSON object in this reply?" and nothing more. |
| Quota | `Services/Ai/IAiQuotaService.cs`, `AiQuotaService.cs`, `IAiQuotaPolicy.cs` | Reserve → commit / release. Daily cap. Spend cap. |
| Ledger | `Models/Ai/AiGenerationUsage.cs`, `Repositories/AiGenerationUsageRepository.cs` | One row per attempt: quota, cost, quality. |
| Sweeper | `Services/Ai/AiReservationSweeper.cs` | Frees slots held by requests that died. Hangfire, every 5 min. |
| Orchestration | `Services/Ai/AiGenerationService.cs` | The order of operations in §3. |
| HTTP | `Controllers/Quizzes/AiQuizController.cs` | DTO mapping and code → status. No logic. |
| API client | `Quiz/api/generate-ai-quiz.ts` | The three calls, plus `AiGenerateError` — normalises the server's code out of the axios error. |
| Wizard container | `AI-Quiz/ai-quiz-wizard.tsx` | State, the generate call, resolving suggested names → ids, the builder handoff. |
| Wizard view | `AI-Quiz/ai-quiz-wizard-view.tsx` | **Composition only.** The three screens (§3b) and which component renders in each. |
| Shared draft | `AI-Quiz/use-ai-quiz-draft.tsx` | Everything both AI paths share: lookups, request state, reply → parse → builder handoff. |
| Own-AI path | `AI-Quiz/own-ai-quiz.tsx` + `own-ai-quiz-view.tsx` | Copy the prompt out, paste the reply back. Its own route — [`ai-quiz-two-paths.md`](./ai-quiz-two-paths.md). |
| View pieces | `AI-Quiz/components/*.tsx` | One block each: `generation-input`, `advanced-options`, `quota-note`, `generate-error-panel`, `confirm-details-card`, `review-back-button`, `question-type-options`, `question-count-stepper`. |
| Limits | `AI-Quiz/prompt.ts` | Numbers only. The prompt text lives in C# (slice 2.1). |
| Source files | `Services/Ai/SourceFileReader.cs` | Upload → plain text: PDF, .docx, .txt, .md. Size and character limits, whitespace normalisation, a message per kind of unreadable file. §2d. |
| Grounding | `Services/Ai/Sources/QuizGrounding.cs` | Topic mode: which language, which article, or what to ask the author. §2e. |
| Source tiers | `Services/Ai/Sources/IQuizSourceProvider.cs`, `WikipediaSourceProvider.cs`, `MicrosoftLearnSourceProvider.cs` | Search, title check and article fetch for one source: Wikipedia (English, Albanian), Microsoft Learn (English). |
| Source routing | `Services/Ai/Sources/SourceRouting.cs` | Every source for the language is searched at once; this picks between their answers (§2e, "More than one source"). |
| Article choice | `Services/Ai/Sources/SourceSelection.cs`, `TitleMatch.cs` | Pure: which search hit is the topic's article, or whether to ask. §2e. |
| Topic plan | `Services/Ai/Sources/TopicPlanner.cs` | One small model call before the article: one subject, or a selection across many — and, for that, which articles to read. Its own ledger row, cached, never fatal. §2f. |
| Topic language | `Services/Ai/Sources/TopicLanguage.cs` | English, Albanian or unsure, from a topic's own words. §2e. |
| Source language | `Services/Ai/SourceLanguageDetector.cs` | English, Albanian or neither, from function-word counts. Decides the questions' language and whether Source mode runs at all. §2d. |
| Quality checks | `AI-Quiz/question-checks.ts` | Pure checks the parser runs on every question, both paths: duplicate options, contradictory key, giveaway, repeat, source quote not in the material. Plan: [`ai-question-accuracy-plan.md`](./ai-question-accuracy-plan.md). |

---

## 2a. The vendor is configuration, not code

`OpenAiCompatibleQuizAiProvider` was `DeepSeekQuizAiProvider` until 2026-08-22. The rename is not
cosmetic: the class never contained anything DeepSeek-specific, and the name kept suggesting that
changing vendor meant changing code.

**What "OpenAI-compatible" means here.** It names a wire format, not a company, and nothing in
this feature talks to OpenAI or needs an OpenAI account. When OpenAI published
`POST /chat/completions` — a body of `model`, `messages`, `temperature`, `max_tokens`,
`response_format`, answering with `choices[0].message.content` and a `usage` block — that shape
became the industry default. DeepSeek speaks it. Alibaba's Qwen exposes an endpoint literally
called `compatible-mode` that speaks it. So do Mistral, Groq and most local runners.

**So the vendor lives in five config values**, and swapping vendor touches no C#. Since
2026-08-31 those five live together as one **named catalogue entry** under `Ai:Vendors`, and an
environment selects one with a single value:

| Setting | What it selects |
|---|---|
| `Ai:Provider` | **How**, not who: `"OpenAiCompatible"` (a real HTTP call) or `"Fake"` (the offline stub). |
| `Ai:Vendor` | **Who** — the name of an `Ai:Vendors` entry, and the only thing an environment overrides to swap vendor. Unknown name → AI switches off rather than guessing. |
| `Ai:BaseUrl` | Resolved from the selected entry. Setting it directly still works, with a deprecation warning. |
| `Ai:Model` | Which model there. Recorded on every usage row. **Not** shown in the wizard — the model note was removed (see `quota-note.tsx`); the `ai-quota` endpoint still returns it, nothing renders it. |
| `Ai:InputCostPerMillionUsd` / `Ai:OutputCostPerMillionUsd` | What it costs. **Change these in the same edit** — see §9.14. |
| `Ai:ReasoningEffort` | How long a *reasoning* model may think. Unset for everything else, and unset means the field is never sent. See §2b. |
| `Ai:Vendors:<name>:ThinkingTokens` | Tokens added to every call's `max_tokens` (not to one with effort `none`) for a reasoning model's thinking, so each ceiling stays room for the answer. 0 unless the entry says so; 12,000 on `openrouter-deepseek`. §2b. |
| `Ai:Vendors:<name>:AllowsSourceMode` | Whether this model may write from a user's own material. Off unless the entry says so, and off on `groq`. §2d. |

Two things follow from that split, and both were bugs waiting to happen before it:

- **A typo in `Ai:Provider` used to mean "make real paid calls."** Anything that wasn't `"Fake"`
  fell through to the HTTP provider. It now switches the AI features off unless the value is one
  it recognises — it used to throw at startup, until that was reconsidered in
  [`../adr/0004-ai-misconfiguration-disables-the-feature.md`](../adr/0004-ai-misconfiguration-disables-the-feature.md):
  AI is optional and nothing else in the app needs it, so a typo takes the feature down rather than
  the site. The legacy vendor names `"DeepSeek"` and `"Qwen"` still boot, with a warning, so an
  existing `.env` survives the rename; delete that branch once no environment sets one.
- **Nobody could see which model wrote a quiz.** `GET /quiz/ai-quota` returns the active model
  id, null whenever generation is unavailable (naming a model we are not about to call is a
  claim, not information), and the fake provider honestly reports `fake-provider`. ⚠️ **The
  wizard no longer prints it.** The "Questions are written by *model*" line was removed —
  `quota-note.tsx` says so explicitly — so the endpoint field currently has no consumer.

**The boundary of "config only"** is the request body. `ChatRequest` carries the standard fields
and nothing else, so a vendor needing an extra one needs a line of C#. `reasoning_effort` is the
one field that has since crossed that line — added deliberately, and serialised only when
`Ai:ReasoningEffort` is set, so a vendor that does not accept it never receives it. The bar for
the next one is the same: it is not enough that a vendor offers it. Before adding an
`Ai:Vendors` entry for a new endpoint, check three things with a raw curl: that
`response_format: json_object` is accepted, that the reply lands in `choices[0].message.content`,
and that `usage` reports `prompt_tokens`/`completion_tokens` — **the cost ledger silently records
zero if that last block is missing or named differently**, and a ledger of zeroes disables both
budget caps without erroring.

---

## 2b. Vendor quirks the abstraction does not hide

Swapping vendor is a config change (above). Swapping vendor *without surprises* is not — these are
the differences that reached us as bugs rather than as documentation.

**`max_tokens` is reserved against the rate limit, not measured after the fact.** This is the one
that cost an afternoon. Groq's free tier allows 8,000 tokens per minute; `Ai:MaxOutputTokens` was
8,000; the prompt was ~886 tokens. The request was refused **before generation started** — 8,886
requested against an 8,000 ceiling — and it would have been refused every time, forever, because a
single call was over the whole per-minute budget on its own. Waiting does not help; only lowering
the ceiling does. **Rule: `MaxOutputTokens` + prompt must fit under the vendor's TPM limit.** 4,000
covers a 15-question quiz.

**A reasoning model's thinking is spent inside `max_tokens`, before any answer.** Reasoning
tokens are billed as output and counted against the ceiling, and they come first — so a ceiling
that fits the answer but not the thinking produces an *empty* completion rather than a truncated
one. Under `response_format: json_object` the vendor then rejects the empty string, and what
reaches the log is a 400 `json_validate_failed` with `"failed_generation": ""` — a parse error
for a problem that is nothing to do with parsing. Hit on 2026-08-26 with `openai/gpt-oss-120b`
on Groq and a 300-token palette ceiling. Two settings fix it together: enough headroom in the
ceiling, and `Ai:ReasoningEffort` to keep the thinking short (`"low"`/`"medium"`/`"high"` for
gpt-oss, `"none"`/`"default"` for Qwen 3.6 27B). **Rule: before selecting an `Ai:Vendors` entry
whose model is a reasoning model, check every per-call ceiling, not just `Ai:MaxOutputTokens`** —
the tightest one fails first, and here that was the palette proposer at 300.

`ReasoningEffort` lives *inside* the vendor entry for exactly this reason: it is a property of the
model, so selecting a vendor and forgetting its effort setting was a way to get empty completions
with no error worth reading. It cannot be forgotten separately any more. `Ai:MaxOutputTokens`
stays a top-level key — it is our spending decision, not the vendor's.

`Ai:ReasoningEffort` is one value for the whole app, because it describes the configured model
rather than a feature. The trade-off is real and worth stating: `"low"` was chosen for the
palette proposer, which barely needs to think, and quiz generation inherits it. If generated
quizzes get noticeably worse after a reasoning model is configured, suspect this before the
prompt. The fix is a per-call override on `CompleteJsonAsync`, beside the token ceiling that is
already per-call for the same reason.

**Rate limits do not agree on a status code.** OpenAI and DeepSeek answer 429. Groq answers **413
Payload Too Large** with `code: "rate_limit_exceeded"`. Status alone therefore can't classify the
failure, and `IsUpstreamRateLimit` reads the body — which we already had in hand for the log. It is
deliberately *not* retryable: our retry is one attempt two seconds later, and no per-minute budget
refills in two seconds. The user gets a message naming the actual remedy ("wait a minute, or ask
for fewer questions") rather than the generic outage line.

**Free tiers are rate-limited in two dimensions, and the day limit is the tighter one.** Groq's
free tier is ~30 requests/minute but ~250/day. Our own `ai` policy (6/min per user) is stricter on
the minute and says nothing about the day, so a busy afternoon hits *their* ceiling first, and it
arrives as a generation failure rather than as our own 429.

**A router picks the host, per request.** Through OpenRouter (`openrouter-deepseek`) the same
model id was served by different companies on different calls — Baidu for DeepSeek, OpenInference
for GLM — and the reply's top-level `provider` field names which. Hosts of one model can differ in
quality and price, so an eval run is only comparable to another if the hosts were the same; pin
one in OpenRouter's account settings before a measured run (`ChatRequest` has no `provider`
field). The thinking comes back in `message.reasoning`, beside `content`, and is ignored.

**Not every reasoning model honours `reasoning_effort`, and `"low"` is not small.** Checked with
curl on 2026-11-07, one Albanian question each: DeepSeek V4.1 Flash with `"low"` thought for 55
tokens; GLM 5.3 Flash thought for 144 without the field and 382 with it — ignored, so GLM has no
vendor entry. But on the real prompt DeepSeek at `"low"` thought far more (eval, the same day,
ten questions per topic):

| DeepSeek V4.1 Flash, `"low"` | output tokens | of which thinking |
|---|---|---|
| Ungrounded, 12 topics | 3,158–6,270 | 1,842–4,371 |
| Grounded, 12 topics | 3,822–13,790 | 1,809–11,139 |

Thinking is two-thirds or more of the output, and the answer itself is ~1,300–2,800 tokens. **With
`Ai:MaxOutputTokens` at 4,000 most of these replies are cut off** — the first eval run hit the
ceiling on 8 of 12 — and so would the palette call's 1,500. Selecting `openrouter-deepseek` means
**`ThinkingTokens` on the vendor entry** (since 2026-11-07): added to every call's ceiling — except a
call made with effort `none`, which has no thinking to make room for (since 2027-01-02) — so
`Ai:MaxOutputTokens` (4,000) and the palette's 1,500 keep meaning room for the answer, and the
`groq` entry, at 0, still fits its free tier. 12,000 on `openrouter-deepseek` covers the longest
grounded reply measured. The other half is time: production reaches the API through Cloudflare,
which drops a request after 100 s, so `Ai:TimeoutSeconds` stays at 90 and the eval prints each
call's seconds and flags one over 90. Turning the thinking off instead needs OpenRouter's
`reasoning` field — one more line of C# in `ChatRequest`.

**Prices are ours to keep current, and nothing validates them.** See §9.14.

---

## 2c. Albanian costs about a quarter more output tokens than English

Measured on the first eval run, 2026-10-28: twelve topics, ten questions each, the same prompt
structure, `openai/gpt-oss-120b` at temperature 0.

| | output tokens, range | mean |
|---|---|---|
| English (6 topics) | 944–1,073 | 1,004.5 |
| Albanian (6 topics) | 1,122–1,318 | 1,231.8 |

**Albanian is 1.23× English for the same question count.** This is tokenizer economics, not a
quirk of these topics: the vendor's tokenizer is fitted to a corpus that is overwhelmingly
English, so Albanian words — and `ë` and `ç` in particular — fragment into more tokens per word.
Expect the same of any language that is not well represented in the tokenizer's training, which
is every language this app offers except English.

Three consequences, none of them urgent today:

- **Rate limits bite sooner.** The free tier's ceiling is tokens per minute, so a run of Albanian
  generations reaches it faster than the same number of English ones.
- **The output ceiling has less headroom.** At `Ai:MaxQuestionsPerGeneration` of 15, Albanian
  extrapolates to roughly 1,850 output tokens against English's 1,500 — both comfortably under
  `MaxOutputTokens` of 4,000, so nothing to change. Worth re-checking if that ceiling is ever
  raised or the per-question output grows (a longer `explanation`, say).
- **A paid vendor charges about a quarter more for an Albanian quiz.** This matters to
  [`../proposals/paid-plans-and-payments.md`](../proposals/paid-plans-and-payments.md), where a
  plan's AI allowance is counted in *generations*: the same allowance costs more to serve for
  an Albanian-speaking user than an English-speaking one.

The third is the only one worth acting on, and only when prices are set. A per-language allowance
would be the wrong fix — it would charge people for the language they speak. Pricing the
allowance against the more expensive language is the obvious alternative.

## 2d. Source mode

A quiz from the user's own material instead of a topic. Route `…/ai/material`, the same wizard
as Topic mode; the method dialog's "From my material" card leads there.
Decision record: [ADR 0037](../adr/0037-source-mode-writes-in-the-materials-language-and-opens-per-model.md).

**Closed until the model is good enough.** `AllowsSourceMode` on the selected `Ai:Vendors` entry
opens it; nothing else can. `groq` leaves it off: the Phase 0 eval measured that model at 24.6%
wrong in Albanian ([`ai-question-accuracy-plan.md`](./ai-question-accuracy-plan.md)), and a full
40,000-character source does not fit the free tier's per-minute token ceiling (§2b). The flag is
enforced three times, all reading `AiOptions.SourceModeEnabled`:

| Where | What it does when closed |
|---|---|
| `AiGenerationService.GenerateAsync` | `FeatureDisabled`, before the user lookup — no quota touched. |
| `POST /quiz/ai-source` | 503 `FeatureDisabled`; the file is not read. |
| `GET /quiz/ai-quota` → `sourceModeEnabled` | The dialog's card says "Coming soon"; the wizard, reached by URL, disables Generate and the upload and offers the topic wizard. |

The offline stub turns it on, so the flow runs locally with no key.

**Material in, text out.** An upload goes to `POST /quiz/ai-source`, which reads it on the
server (`SourceFileReader`) and returns the text. The wizard puts that text in the material
box, where the user can see and trim what was read — a PDF can come out with a header on every
page — and then generates from it as if it had been pasted. One string, produced once, is what
the model reads, what `parse-ai-output.ts` checks `sourceQuote` against, and what the user saw.

| Limit | Value | When exceeded |
|---|---|---|
| `Ai:MaxSourceFileBytes` | 10 MB | `SourceTooLarge`, file unread. A 12 MB request ceiling sits above it. |
| `Ai:MaxSourceChars` | 40,000 | Uploads are cut at a word and say so; the box stops typing at the limit and counts towards it. The server cuts anything longer either way. |
| Minimum | 40 characters | `EmptySource` for a paste; `UnreadableSource` for a file — a PDF that yields nothing is almost always a scan. |

PDFs are read in content order (`ContentOrderTextExtractor`), not with `page.Text`, which glues
letters together wherever a PDF positions words instead of spacing them — after which no quote
matches and every question is dropped as invented. Encrypted, corrupt and unknown-format files
each get their own message naming the fix.

**The questions are written in the material's language — English or Albanian, nothing else.**
`SourceLanguageDetector` counts the commonest function words of ten languages and accepts the
text only when English or Albanian clearly wins (at least 12% of words, and 1.5× the runner-up).
Lists for languages we refuse are there because overlap is the failure: with only two lists,
Italian passed as Albanian ("e", "i", "per", "se"). Typed-without-diacritics Albanian
("eshte", "nje") counts. Measured against the Phase 0 run, all twelve topics come back right,
and single ~25-word questions 113 of 116.

On a match, `AiGenerationService` drops any language the caller named and shrinks the
`languageNames` vocabulary to the detected one. The prompt still asks for `"language"`, so the
browser reads it back through `extractQuizSuggestions` as in Topic mode — there is just one right
answer. On no match: `UnsupportedLanguage`, before quota. Uploads are checked when read, so the
user hears it at once; pasted text when Generate is pressed, which is equally free.

## 2e. Grounding — Topic mode written from an article

> **Status: on since 2026-11-07** (`Ai:Source:Enabled=true`, with `openrouter-deepseek`). Built
> 2026-10-29 and kept off on the free Groq tier, where a grounded generation was about 6,000 of
> its 8,000 tokens a minute. The first grounded run beat the Groq baseline on the topics it
> grounded — wrong answers 15.2% → 3.6% — and DeepSeek grounded measured 1.7% wrong on the
> whole run ([`ai-question-accuracy-plan.md`](./ai-question-accuracy-plan.md)).

From memory, the model's wrong answers concentrate in subjects it knows badly
([`ai-question-accuracy-plan.md`](./ai-question-accuracy-plan.md), Phase 0). Grounding hands it
an article instead and asks for the same thing Source mode asks for: questions from the material
only, each with the sentence that proves it (`sourceQuote`), which the parser checks. The prompt
names the article and the topic the author asked about, since an article covers more than one
quiz's worth. Design and measurements:
[`../proposals/topic-disambiguation-and-source-tiers.md`](../proposals/topic-disambiguation-and-source-tiers.md).

**The steps, all before the quota reservation** — so asking the author, and a slow or failing
source, cost nothing:

| Step | Decides | When unsure |
|---|---|---|
| 0. Topic | Is it a topic yet? The topic plan says (§2g) | Ask: *what did you mean?*, with finished topics to pick |
| 1. Language | English or Albanian: the author's answer, else the topic's own words (`TopicLanguage`: ë/ç, function words, xh/zh/gj, w/ph…), else which edition has exactly that title | Ask: *English or Albanian?* |
| 2. Article | The search hit whose **title** matches the topic (`SourceSelection`) | Ask: *which article?* — with "none of these" |
| 3. Fallback | A stub, no match, or too few articles for a broad topic | Ask: *change the topic, or write from memory?* (`NoSource`, since 2026-12-21; it used to go ahead by itself). After "none of these" it writes from memory, and either way the review says why (`reason`) |
| — A source down | Retried once, then reported as unavailable — never as "not found" | Ask: *try again, or write from memory?* — naming the source, with what that costs |

A language with no source (an explicitly named German) is ungrounded, never translated — the
proposal rejects English sources for non-English quizzes.

**Why the title and not the search rank.** Authors type phrases, and MediaWiki ranks phrase
searches by body text. On the twelve eval topics the top hit was the wrong article in seven
cases — the Polish national team for "Rregullat e futbollit", a 28-word book stub for "Kuzhina
tradicionale shqiptare". The rule that replaced "first hit, unless a much longer runner-up"
(`TitleMatch`): skip stubs and disambiguation pages, pick the hit whose title shares the most
words with the topic (diacritics ignored, five-letter prefixes so "Kosovës" matches "Kosovë"),
and use it only when the match is clear — at least two shared words (one for a one-word topic),
half the topic's words, and three-quarters of the title's own. Anything weaker is a question.
On the twelve eval topics plus 29 shorter ones it uses the expected article on 31, asks on 10,
and picks no wrong one; the snake article is no longer used for "Bazat e programimit në Python".

**More than one source (2026-10-30).** Wikipedia is asked first. Microsoft Learn — English only;
it has no Albanian, and translating is rejected — is asked **only when Wikipedia isn't sure**:
no clear title match, a stub, nothing, or Wikipedia unreachable. A clear match or a disambiguation
page settles it without Learn ([ADR 39](../adr/0039-microsoft-learn-is-asked-only-when-wikipedia-isnt-sure.md);
the topic is never classified — Wikipedia's own uncertainty is the signal). Each source applies
the title rule above on its own, and `SourceRouting` combines what came back
([ADR 38](../adr/0038-every-source-is-searched-and-the-titles-decide.md)):

1. A Wikipedia **disambiguation page** asks, even if Learn was sure — "Azure" is a colour too.
2. **One** source sure → that page. **Two** sure → the better title; equally good → ask.
3. Otherwise everything both offered is offered together, best title first, each row naming its
   source.
4. Then a stub, then "unreachable" (naming which source), then not found.

Learn is read through its MCP server (`learn.microsoft.com/api/mcp` — keyless, free) as plain
JSON-RPC: a semantic search, then the best few pages fetched as Markdown and judged by their own
heading and length, since the search gives neither reliably. Its search answers *every* query, so
a Learn page is only offered when it shares as many topic words as a confident match needs — with
one shared word "World War II in the Balkans" offered *Gears of War: Reloaded*. A page's address
counts as a second title, like a Wikipedia redirect ("Entity Framework Core migrations" is a page
called *Migrations Overview* under `/ef/core/`). Only documentation pages pass — no Q&A, training
modules, API reference or other hosts; why is in the proposal's §4d.

**Time.** A topic Wikipedia settles costs one source. One that reaches Learn costs Wikipedia then
Learn, one after the other: measured 2026-10-30, a Learn lookup is 1–2.5 s (a search, then up to
four page reads in parallel) — against 10–40 s in the model. What the router chose on fifteen
English topics, and which reached Learn:

| Topic | Learn asked | Chosen / asked |
|---|---|---|
| Photosynthesis, The human respiratory system, World War II in the Balkans, PowerShell, Kubernetes, TypeScript, Visual Studio Code | no | Wikipedia, its article |
| Mercury | no | asks — Wikipedia's disambiguation page |
| Entity Framework Core migrations | no | Wikipedia's *Entity Framework* — too general; see known issues |
| Azure Functions | yes | Learn, *What is Azure Functions?* |
| SQL Server indexes | yes | Learn, *Creating SQL Server Indexes* — an OLE DB page; *Indexes* scores lower on title |
| New features in C# 12 and .NET 8 | yes | asks: Learn's *What's new in C# 12* and *…the .NET 8 runtime* first, Wikipedia's *.NET* after |
| Git branching | yes | asks: two Learn pages, three Wikipedia articles |
| Python, Azure | yes | asks — Wikipedia's meanings first |

**Facts from Wikidata (2026-11-05).** A Wikipedia article goes to the model with the facts Wikidata
holds about its subject added underneath — the names and numbers a model gets wrong most, and
which an article's opening may not state:

```text
Facts from Wikidata about "Shqipëria":
- kryeqytet: Tirana
- gjuha zyrtare: shqip
- kufizohet me: Greqia, Maqedonia e Veriut, Mali i Zi, Bashkimi Evropian, Kosovë
- popullsia: 2811655 (2023)
- sipërfaqja: 28748 kilometër katror
- fillimi: 1912-11-28
```

`WikidataFacts` finds the item from the article itself (`wbgetentities` takes `sites=sqwiki` and
the title — no extra Wikipedia call), keeps a fixed list of quiz-worthy properties (capital,
population, dates of birth and death, notable work…; no office holders, which change, and no
occupation or citizenship, which are noisy — [`fact-quizzes.md`](./fact-quizzes.md)), takes the
best-ranked value and the latest dated figure, and names everything in the quiz's language,
leaving out a value with no name in it rather than showing another language. The facts sit in
the same source text as the article, so the prompt calls them source material ("followed by facts
about the same subject from Wikidata") and the quote check accepts a question that quotes one.
At most 800 characters (`Ai:Source:WikidataFacts:MaxChars`, about 200 tokens), in whole lines.

**It never holds grounding up.** Two entity-API calls, 0.7–1.5 s measured; a 3-second timeout, a
429 or any error sends the article alone, logged, and the author sees no difference except the
review not mentioning facts. Learn pages get none — they have no Wikidata item. Off with
`Ai:Source:WikidataFacts:Enabled=false`.

**Rows from the topic's Wikipedia list (2026-12-10).** While the article is looked up, the topic's
list article is looked for (`intitle:list <topic>`, a title beginning "List of" / "Lista e" that holds
the topic's words) and its data tables read; a sample of their rows follows the article, one numbered
"Column: value" line per row (`[F1] Year: 2010 · Winners: Spain · …`). With no usable article, the rows
are the whole material (provider `facts`). The prompt names them in its opening and adds one rule: read
a row as a whole, keep names, numbers and dates as written, one question per row. Finding the list,
parsing the tables, sampling, the review's line and settings: [`table-facts.md`](./table-facts.md);
the decision: [ADR 0051](../adr/0051-a-topics-facts-are-read-from-its-wikipedia-list-at-generation-time.md).

**One article per single subject.** A topic that names two things ("C# 12 *and* .NET 8",
"comparing programming languages") is asked about and grounded in the one picked — unless the
planner calls it a selection across subjects, in which case §2f reads several Wikipedia articles.
Mixing sources in one prompt — some questions from Learn, some from Wikipedia — is still not
built: §2f reads the language's first source only.

**Why ask about language at all.** Ungrounded, the model infers it while writing, and never got it
wrong in Phase 0 (0 of 116) — which is why there is no language picker. Grounding needs it first,
to know which edition to search. The topic's words settle most topics; the title check settles
17 of the 22 they leave open ("Chemistry" exists only on English Wikipedia, "Futbolli" only on
Albanian); "Python", on both, is asked — correctly.

**The article budget is the vendor's, not Wikipedia's.** `Ai:Source:MaxSourceChars` is 6,000 —
the article's opening, cut at a paragraph — because Groq's free tier allows ~8,000 tokens a
minute and reserves 4,000 of them for the reply. A vendor with more room can take more.

**Why an outage is a question.** From memory, the same topics were four times as likely to carry a
wrong answer (15.2% against 3.6%). A source is usually back within a minute, so the author is
told which one is down and decides; going ahead is recorded (`reason: "unavailable"`) and the review says so
in amber.

**In the wizard.** A question takes the topic box's place as `SourceChoiceCard` — the frame of
`ConfirmDetailsCard`, the rows of the question-type picker — with "Change the topic" as the way
back, since nothing has been spent. The answers accumulate in the container (a language, then an
article) and go out with each retry; a picked article goes back as its `key` and `provider`. In
the review, `SourceNote` — boxed like the import and picture notices — gives the provenance: the
article or page, its source named and linked (the attribution: CC BY-SA on Wikipedia, CC BY on
Learn), or why the questions came from memory. The grounding result is stored in the draft with
the payload, so a refresh keeps both the notice and the quote check, which runs on the article's
text exactly as it runs on Source-mode material. Every state has a story:
`Dashboard/Quiz/AI/SourceChoiceCard`, `…/SourceNote`, and the `Grounding*` / `Review*` stories of
`AiQuizWizardView`.

**Explanations state the fact.** The first grounded run had about ten explanations saying
"according to the material" — players never see the article — so the prompt now forbids
referring to it in any language.

**The contract.** A request carries the author's answers as `sourceLanguage`, `sourceTitle` with
`sourceProvider` (the picked candidate's `key` and `provider` — on Learn the key is the page's
URL, and anything but a Learn documentation URL is refused unfetched), `sourceDeclined`,
`sourceAcceptFromMemory` or `topicConfirmed` (§2g). A question comes back as **409 `SourceNeedsChoice`** with `grounding`
holding the options — candidates carry `provider` and `key`; an outage carries `unreachable`; every grounded or ungrounded response carries `grounding` with the article (title,
URL, text — the text is what the quote check needs; for a broad topic also `parts`, §2f; with a list's rows also `factCount` and `factSources`, each page's title, link, licence and count) or the reason there is none. `ai-prompt`
grounds only when the request says `ground: true` — the eval does; the own-AI page doesn't yet.

## 2f. Broad topics — planned by the model, written from several articles

> **Status: built 2026-11-12, on with grounding (`Ai:Source:Broad:Enabled`). Not yet measured
> against the real model** — the planner's judgement and the questions' spread are untested
> outside unit tests; the eval set has three broad topics for that (`en-07`, `en-08`, `sq-07`).
> Decision: [ADR 0045](../adr/0045-a-broad-topic-is-planned-by-the-model-and-read-from-several-articles.md).

§2e assumes a topic *is* a subject: it matches the topic's words against article titles and reads
the one that fits. Two real topics broke that on 2026-11-12. **"General Knowledge"** matches the
article *General knowledge* perfectly, so the quiz was about the concept of general knowledge.
**"History's most significant events"** matches no title, so the author was asked to pick a
Wikipedia page for a topic no single page answers. Neither is a search problem. Both are topics
that ask for a *selection across* subjects, and title matching has no way to know that.

**One more step, between the language and the article:**

| Step | Decides | When unsure |
|---|---|---|
| 1. Language | as §2e | Ask, as §2e |
| 1b. Plan (`TopicPlanner`) | One small model call: is this **one subject** or a **selection across many**? For the second, a pool of thirty article titles, of which each quiz draws ten | No plan — treated as one subject |
| 2. Article(s) | **Single:** §2e, unchanged. **Broad:** every subtopic looked up in the language's first source; the clear, long-enough matches are read together | Single: ask, as §2e. Broad: **drop it, never ask** |

**The model proposes, the code decides** ([ADR 0003](../adr/0003-the-model-proposes-the-code-decides.md)).
The plan is a list of names. Each goes through the same `LookupAsync` and the same title rule as
a topic an author typed, and only `Selected` — a clear title match over the stub floor — is read.
An invented title, a misspelt one, a disambiguation page or a stub is left out. Nothing the model
says reaches the prompt as fact.

**A broad topic never asks "which article?".** That question is the picker this exists to
remove, and the author never typed these names. So an unsure subtopic is dropped, and the quiz is
written from the rest.

**Too few is not grounded.** Under `MinSources` (3) resolved articles, the generation runs from
memory with reason `too-few-articles`, and the review says so. Two articles under "General
knowledge" would be a quiz about those two things under a wider title. Albanian is where this
will happen most: sq.wikipedia has far fewer long articles (the proposal's §1).

**An outage is the same question as for one article.** When more than half the lookups could not
reach the source, the author gets `SourceUnavailable` and chooses to wait or to go from memory.

### A pool, and a different draw for each quiz

The first version asked for ten titles and cached the answer for twelve hours. Two General
Knowledge quizzes made a day apart were written from the same eight articles (2026-11-14): a
model asked for "ten subjects for general knowledge" names the same ten, and the cache replayed
them even when it didn't.

- **The model is asked for a pool** — `SubtopicsToAsk`, 60 — and told it is a pool, so it goes past
  the first subjects everyone thinks of.
- **The pool is what is cached**, per language and topic. A quiz is a **random draw** of
  `SubtopicsPerQuiz` (14) from it, made by code. A model asked to "be random" isn't.
- **An author's earlier draws are skipped.** What their quizzes on a topic drew is remembered for
  `UsedMemoryDays` (14, in memory), so four quizzes use the whole pool before anything repeats.
  In memory only: restarting the API forgets both the pool and what was drawn.
- **When the pool runs low, a new one is asked for**, with what the author has had listed as
  titles to leave out. If that call can't be made or returns nothing new, the old pool starts over.

So a model call is made about once every four quizzes on a topic, not once per quiz.

### Wide subjects, and a different stretch of each

The pool was 30 until 2026-11-15, and it was asked for as "one concrete subject" each. That gave
*Mount Everest*, *Photosynthesis*, *Marie Curie*, *Hamlet* — and a quiz that drew one read its
opening, which holds the same few facts on every read. A second quiz on the subject asked what
the first had. Three changes, together:

- **The subjects are asked for wide** — "the kind of thing rather than one famous example":
  *Mountain* rather than *Mount Everest*, *Plant* rather than *Photosynthesis*. A single person,
  place or work is named only when the topic itself asks for those (*Famous scientists*) — or,
  since 2026-12-10, when the topic names a set of them (below). And
  general knowledge is spread over a longer list of fields, with none taking more than a few.
- **More articles, less of each** — `MaxSources` 12 (was 8) at `MaxCharsPerSource` 1,800 (was
  2,500), so the prompt is the size it was and a ten-question quiz takes about one question from
  each article.
- **A different stretch each time** — `QuizGrounding.Excerpt`: the article's first paragraph, which
  says what the subject is, then whole paragraphs from a **random place** in the rest. Never a
  heading line and never part of a paragraph, because a `sourceQuote` has to be a whole sentence
  of what the model was shown. The stretch is taken from what the source provider returns, which
  is the first `MaxSourceChars` (6,000) of the article — not from the whole article.

### A set's members, and articles that are on the topic

> **Status: implemented (2026-12-10).**

"Pixar films" (2026-12-10) showed two ways the plan goes wrong on a topic that names a *set* of
things. The wide-subjects rule above sent it past the films to the people around them — Randy
Newman, Brad Bird, Lee Unkrich, Disney's history — and two of the titles it named, *Ratatouille*
and *Soul*, are on Wikipedia the dish and the idea in religion: exact titles, so the title rule
read them, and the quiz asked which religion uses *rūḥ* and *nafs*. Three changes:

- **A set is asked for by its members.** When the topic names things of one kind — a studio's
  films, a band's songs, a country's cities, a league's clubs — every subtopic is one of them, not
  a person or idea around them. The wide rule still holds for everything else.
- **Titles carry Wikipedia's qualifier** when the plain name is something else's: *Ratatouille
  (film)*, *Soul (2020 film)*, *Mercury (planet)*.
- **An anchor, checked in code.** The plan also names one word from the topic that every article
  must mention — *Pixar* for "Pixar films", none for "General knowledge" (`TopicPlan.Anchor`).
  Grounding leaves out a resolved article whose text never says it. The model only proposes it:
  `QuizGrounding.UsableAnchor` refuses one that is not in the topic as typed, or shorter than three
  letters, because a word the author never wrote could drop every article (ADR 0003). A plain
  substring, so Albanian endings (*Pixar-it*) still match; a topic whose articles spell the anchor
  differently loses them to *too few*, and is written from memory, as any thin plan is.

The prompt changes are **not yet measured** against the model; the anchor check is code and is
tested (`QuizGroundingBroadTests`).

### The compound source

A broad topic's articles travel as **one** `GroundedSource` with `Parts`:

- `Text` is an excerpt of every article (`MaxCharsPerSource`, 1,800 — see above)
  under a marker line — `[S1] Solar System`, `[S2] French Revolution`, …
- `Title` is the author's topic and `Url` is null. `Parts` holds each article's provider, title
  and URL, in the order they appear in the text.

One text on purpose. The prompt is the grounded prompt of §2e — "based ONLY on it", a
`sourceQuote` per question — and `parse-ai-output.ts` checks each quote against
`grounding.source.text` exactly as it does for one article. Neither the parser nor the own-AI
path needed a second code path. What the prompt adds for a compound source is the **spread rule**:
use as many articles as possible, at most ⌈questions ÷ articles⌉ + 1 from any one, never mention
the markers. Without it a model writes most of the quiz from the first article it reads.

**The review names every article**, each linked — behind the *N Wikipedia articles* chip
(`ReviewChips`; [`quiz-overview.md`](quiz-overview.md), "Review notices"). Same two jobs as the single link: the author sees what the quiz
covers, and each link is that article's CC BY-SA attribution.

### What the plan costs, and who pays

The plan is a model call made **before** the quota reservation, so it has its own rules:

- **Its own ledger row** — `AiGenerationUsage` with `Mode = TopicPlan`, like a palette proposal.
  The spending caps read it; it never takes a quiz slot (the slot count reads Topic and Source
  rows only).
- **Not made when it couldn't be used** — nobody signed in, no generation left today, a spending
  cap reached, AI off, or `Broad:Enabled` false. Otherwise every topic typed after the last slot
  would be a small unmetered call.
- **Cached** — the pool, by (language, topic), for `PlanCacheMinutes` (12 hours), so answering
  grounding's question and coming back, or trying a topic again, costs no second call.
- **Small** — `PlanMaxOutputTokens` 1,800, and its own reasoning effort (`PlanReasoningEffort`,
  `none`), like screenshot import's read. About 800 tokens in and 600 out.
- **Never fatal** — a provider error, a timeout or a second unreadable reply is "no plan", and the
  topic is grounded as one subject, which is what happened before this existed.

**When the plan's reply can't be read** it is asked for once more, with its own ledger row and budget
check, and the log keeps both ends of the bad reply. "No plan" is not harmless: a broad topic then gets
whichever one article matches its words, and the author isn't told. Measured 2027-01-02 on DeepSeek V4.1
Flash, 50 topics: 17 of 119 replies were unusable. 15 were right but said `"type"` for `"kind"` — both are
read now — and 2 were lists that never stopped, running to 13,800 tokens because the call, which doesn't
think, was still given `ThinkingTokens`. After the fixes: 100 of 100 topics planned, one on the second try.

**Not planned at all:** a request that already carries `sourceTitle` or `sourceDeclined`. Those
answer a question only a single subject is ever asked, so the author is past the fork.

`ai-prompt` with `ground: true` plans too (the eval uses it), so that endpoint is no longer
model-free; it still takes no slot.

### Known limits

- **The planner sees only the topic**, not the author's extra instructions. "General knowledge —
  only about Europe" plans for general knowledge. → `known-issues.md`.
- **A question doesn't say which article it came from.** The quote identifies it, but the review
  lists the articles once, above the questions, not per question.
- **Wikipedia only.** Subtopics go to the language's first source; Microsoft Learn is not asked.
- **No Wikidata facts** under a compound source — they are fetched per article and would crowd
  eight openings.
- **A borderline topic can be planned either way** ("World War II in the Balkans"). The prompt
  says *if in doubt, single*; the eval is what will show how it actually falls.

Settings: `Ai:Source:Broad` (`BroadTopicOptions`), listed in
[`../deployment/configuration.md`](../deployment/configuration.md).

## 2g. Unfinished topics — asked about, once

> **Status: built 2026-12-21, on with §2f (`Ai:Source:Broad:AskWhenUnclear`). Not yet measured on
> the real model.** Why it is the plan's job: [ADR 0054](../adr/0054-the-ai-may-ask-what-a-topic-means-once.md).

The topic plan (§2f) has a third answer, `unclear`: the topic stops before its subject ("The causes
of the"), or names nothing ("stuff"). It comes with a question and up to four finished topics, in the
quiz's language. Grounding returns `NeedsTopic` before looking anything up, so it costs no generation.

**In the wizard** it is `TopicClarifyCard`, in the slot the other questions use. The author picks a
suggestion, finishes their own words in the box (it starts with them), or presses *Use it as it is*.
All three send the topic back with `topicConfirmed: true`, and it isn't asked again.

**Not unclear:** wide, short, misspelt, ambiguous or unfamiliar topics. "Mercury" is still settled by
Wikipedia's disambiguation page (§2e).

The language is settled first, because the question is written in it. So a topic that is also
unreadable as English or Albanian ("asdf") is asked about both, one after the other.

**The topic box** is a textarea that grows, with its 200 characters counted (`TopicField`). Enter still
generates; a pasted line break becomes a space. Until then the limit was only the API's, and a longer
topic came back as a refused request.

**Trying it without a key:** the fake provider calls any topic ending in "of" or "the" unclear.
Grounding has to be on.

## 2h. The title names a theme

Since 2026-12-22 the prompt asks for a title of 2 to 6 words that names what the questions share, never
the items they are about, and never an answer (`AiPromptBuilder.TitleRule`). It used to say "short,
specific… Name the subject", and a vocabulary quiz came back titled with all six words it tested. The
author can still edit the title in the review. It is an instruction, not a check: no code rejects a
title that breaks it.

## 3. One request, end to end

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant Ctl as AiQuizController
    participant Svc as AiGenerationService
    participant Q as AiQuotaService
    participant DB as AiGenerationUsages
    participant P as OpenAiCompatibleQuizAiProvider
    participant DS as Ai:BaseUrl

    C->>Ctl: POST /api/quiz/ai-generate
    Note over Ctl: [Authorize] + "ai" rate-limit policy
    Ctl->>Svc: GenerateAsync(userId, request)

    Svc->>Svc: Ai:Enabled? — else FeatureDisabled
    Svc->>Svc: user.EmailConfirmed? — else EmailNotVerified
    Svc->>Q: IsOverBudgetAsync()
    Q->>DB: SUM(cost) over 30 days
    Svc->>Svc: normalise + validate content

    Svc->>Q: TryReserveAsync()
    Q->>DB: BEGIN; advisory lock(userId)
    Q->>DB: COUNT slots used today
    alt at the cap
        Q-->>Svc: not reserved
        Svc-->>Ctl: QuotaExceeded
        Ctl-->>C: 429 + Retry-After
    else slot free
        Q->>DB: INSERT status=Reserved; COMMIT
    end

    Svc->>P: CompleteJsonAsync(prompt)
    P->>DS: POST /chat/completions (json_object mode)
    DS-->>P: completion + token usage
    P-->>Svc: raw text

    Svc->>Svc: AiJsonExtractor.TryExtract
    alt no usable JSON
        Svc->>P: retry once, stricter suffix
    end

    alt still nothing
        Svc->>Q: ReleaseAsync(ModelOutputInvalid)
        Svc-->>Ctl: ModelOutputInvalid
        Ctl-->>C: 502
    else usable
        Svc->>Q: CommitAsync(model, tokens, count)
        Q->>DB: status=Succeeded, price it
        Svc-->>Ctl: payload JSON
        Ctl->>Ctl: audit AiQuizGenerated
        Ctl-->>C: 200 { payload, quotaRemaining, tokens }
    end
```

**The order is the safety story**, and it is easy to break by accident:

1. **Gates before writes.** A disabled feature or a blown budget costs nothing, not even a row.
2. **Reserve before calling the provider.** Reserving *after* would let N concurrent requests all
   reach the vendor before any of them is counted — the cap would be advisory at best.
3. **Release on every visible failure.** A generation that produced nothing must not cost a slot.
   Every release passes `CancellationToken.None` on purpose: if the caller's token is what killed
   us, a cancelled token would skip the write and strand the reservation.
4. **Commit only with usable JSON in hand.**

---

## 3b. The browser's half

The wizard is a container (`ai-quiz-wizard.tsx`, all state and calls) plus a prop-driven view
(`ai-quiz-wizard-view.tsx`, all markup). Every state below is reachable from a Storybook story
with no server — that split is why, and it's the convention described in
[storybook.md](../development/storybook.md).

**The view is composition, not markup.** It grew to 900 lines during slice 2.1 and was split:
each substantial block is now its own file under `AI-Quiz/components/`, and the view holds the
three-screen branch plus the wiring. Props stay flat rather than grouped into objects — the
container owns all the state and the view owns none, so a story sets up any screen with plain
args, and grouping would trade that for a shorter signature. If you're changing one part of the
wizard, open the component, not the view.

```mermaid
stateDiagram-v2
    [*] --> Idle: topic box, details form in view
    Idle --> Generating: Generate
    Generating --> Failed: error code
    Failed --> Idle: fix / retry / fall back to copy-paste
    Generating --> Confirming: payload OK, category or language unmatched
    Confirming --> Review: user picks the missing field
    Generating --> Review: everything resolved
    Review --> [*]: builder saves via /quiz/ai-import

    Idle --> Pasting: "use your own AI"
    Pasting --> Review: reply parses
    Pasting --> Pasting: reply doesn't parse
```

**Resolving suggestions.** The model returns title, category and language as *names*, inside
the payload. `extractQuizSuggestions` in `parse-ai-output.ts` reads them — **for both paths**,
from the payload itself, not from a server response field. The container then matches the names
case-insensitively against the lists React Query already loaded, and a user's explicit pick
always wins:

```
effectiveCategoryId = userPick ?? resolve(suggestedCategoryName)
effectiveLanguageId = userPick ?? resolve(suggestedLanguageName)
effectiveDifficultyId = sliderPick ?? middle rating (the lower of two middles)
effectiveTitle        = userTitle || suggestedTitle || topic
```

All four are **derived during render**, not stored — mirroring state into more state is how the
two get out of sync, and the copy is always a render behind (see CLAUDE.md, "Effects and state").
The one `useMemo` that matters is the parse: its output seeds `QuizQuestionProvider`'s
`initialQuestions`, so a fresh array each render would invite the provider to reset the user's
edits mid-review. That memo is for correctness, not speed.

**Confirming.** If the model named a category or language we don't have, the questions are still
good — the view shows an "Almost there" card asking only for the missing field, and says what the
AI suggested and why it didn't match. Throwing away a valid generation over an unmatched name
would be the wrong trade.

> **"Only the missing field" means the `effective` id, not the user's pick.** `ConfirmDetailsCard`
> decides what to ask for from `effectiveCategoryId` / `effectiveLanguageId`; the raw `categoryId` /
> `languageId` are null whenever the user left the field to the model — *including* when the
> model's suggestion resolved perfectly. Feeding the card the raw pick made it ask for both fields
> whenever either one failed, and print *"The AI suggested 'English', which isn't one of your
> languages"* over a dropdown with English in it. It looked like a resolution bug and wasn't:
> picking the category alone went straight to review, because the language had resolved all along.
> The raw pick still drives the Advanced form, which must show the user their own choice and
> nothing else — the two values are not interchangeable and the prop names now say which is which.

**Both paths converge — and *where* they converge is load-bearing.** They meet at a single
`payload: string | null`, before any resolution happens. From there suggestions, ids, parsing
and the builder handoff are one code path, so nothing downstream can tell which produced the
questions.

> **This was got wrong once, and the failure is worth remembering.** The suggestions were
> originally extracted **server-side** and returned as separate response fields
> (`suggestedTitle`, `suggestedCategory`, `suggestedLanguage`), specifically so that
> `parse-ai-output.ts` wouldn't have to change. But a pasted reply never goes through the
> server, so it never got enriched — and the wizard demanded a category, language and
> difficulty by hand for a reply that plainly contained all three. Generation and copy-paste
> had stopped producing the same thing.
>
> The lesson isn't "don't put logic on the server". It's that **"don't touch this file" is a
> means, not an end.** Protecting `parse-ai-output.ts` was only ever worth doing because it
> kept the two paths identical; when keeping it untouched is what makes them differ, the rule
> has eaten its own purpose. Reading the envelope in the parser — where both paths already go —
> is the fix, and it deletes the server-side plumbing rather than adding to it.

**Errors.** `AiGenerateError` normalises the server's code out of the axios error, because the
shared interceptor keeps only the message. The view switches on the code to decide what to offer:
retry for the transient ones (and it says the daily allowance wasn't touched, because it wasn't),
a reset time for quota, and a promoted copy-paste path when generation is unavailable at all.

**Every AI request carries its own timeout, and they are all different.** The axios instance
sets none, and a browser XHR with `timeout: 0` waits for a response forever — so a server that
accepts the connection and never answers leaves a spinner with no error and no way to retry.
That shipped: "Copy prompt" on the own-AI page sat at "Preparing…" indefinitely in production.
`AI_TIMEOUTS_MS` in `api/generate-ai-quiz.ts` sets prompt 15s (server-side string building),
generate 120s (must exceed `Ai:TimeoutSeconds`, or we abandon a call the user already paid a
quota slot for) and quota 10s (decoration). A single global default would have to be the
largest of the three, which is the same as having none for the two fast calls. Axios reports a
timeout as `ECONNABORTED`, which `toAiGenerateError` turns into "took too long" rather than
"couldn't reach" — different advice for the user.

**Copying the prompt can fail after it arrives, and that is not the same failure.** The write
happens after an awaited request, and clipboard access needs the click that triggered it to
still be recent (Chrome ~5s of transient activation; Safari stricter; `navigator.clipboard` is
absent entirely outside a secure context). A slow server spends that budget before `writeText`
runs. So the own-AI container splits the two: no prompt → a toast, because there is nothing to
show; prompt but no clipboard → render it in a read-only field that selects itself on focus.
Copying the prompt is the whole point of that page, so "your browser blocked it" cannot be the
end of the road when we are already holding the text.

**The quota lookup may never take the page down.** `GET /quiz/ai-quota` is called on mount
for one line of text. `useAiQuota` therefore sets `throwOnError: false` — without it a failing
quota endpoint replaces the whole wizard with the generic error boundary, and takes the
copy-your-own-prompt path down with it even though that path needs neither the quota nor the
provider. `quota: null` is a supported state everywhere downstream. This shipped wrong once;
see the note in [../development/error-handling.md](../development/error-handling.md).

**When generation is unavailable, the button stays put and goes disabled.** It used to be
hidden, which left the card with no primary action at all — and worse in the one case that
raises no error: the kill switch reports `quota.enabled === false`, `QuotaNote` early-returns
on `!enabled`, so the whole row vanished and the wizard offered no way forward and no reason.
Disabled keeps the shape of the screen, the error panel above still carries the server's
message for the three causes that have one, and a `title` covers the fourth for pointer users.
The way through is the own-AI link, which sits in the same place in every state.

**With no categories, difficulty levels or languages, Generate is blocked too** (2026-12-12), with
a line naming what is missing and a link to the dashboard page that adds them (or, for a Teacher,
who to ask) — `missingCatalogue` in `catalogue-gap.ts`. The server refuses a request with no
difficulty names, and the review can't place a question without a category and a language, so a
request could only fail. Production had none of them for six days (ADR 0052); the slider hid itself
and Generate said *Couldn't reach the quiz generator*.

**A failure says whose it is** (`toAiGenerateError`, 2026-12-12). Every failure without an AI code
used to read *check your connection*, a server that answered 400 at once included. Now a refused
request gives the server's reason (model validation's `errors`, or a domain rule's `title`); a 500
is the server's error; 502–504 is the API restarting; 404 is the site, which deploys itself, and the
API, deployed by hand, being different versions; 429 is too many requests; only no response at all
blames the connection.

The copy-paste
path is a page of its own in the
router now (`own-ai-quiz.tsx`), reached by that link. It was an inline disclosure, then a
drawer, and both were the same mistake: a second flow hidden inside the first. See
[`ai-quiz-two-paths.md`](./ai-quiz-two-paths.md).

The generate request sets **`skipErrorToast`** so the interceptor's generic toast doesn't stack
on top of that panel, and the container stores the error rather than raising a toast of its own.
Getting this wrong is easy and it shipped wrong once — one failure briefly produced two toasts
*and* the panel. See "Mutations: the global toast, and opting out of it" in
[error-handling.md](../development/error-handling.md).

**Validation before the request.** Generate and Copy prompt stay clickable on an incomplete
form; pressing either marks the offending field invalid, focuses it, and says what's missing.
A disabled button with a not-allowed cursor says "no" without saying why. The message is derived
from current state, not stored, so it clears itself as soon as the field is filled.

### 3c. Generation as a background job

> **Status: built 2026-11-14.** The wizard no longer holds a request open while the model
> writes. Decision: [ADR 0046](../adr/0046-a-generation-is-a-job-the-author-may-walk-away-from.md).
> The server side was run end to end on 2026-11-14 — PostgreSQL, the fake provider, a job
> started, polled, notified and collected over HTTP. The wizard's side has unit tests only: it
> has not been tried in a browser.

Everything in the diagram above still happens, in the same order — but inside a job on the
server, not inside the request that asked for it. Until 2026-11-14 the generation *was* the
request: the page had to stay open for 10–40 seconds, a dialog stood in the way of leaving, and
a closed tab spent a quota slot for nothing. The author also watched a typewriter and five lines
of status paced from a clock, because the client had no way to know what the server was doing.

```
POST /quiz/ai-jobs ──► 202 { id, status: Queued }          (the request ends here)
        │
        ▼  in-process queue
   AiGenerationJobWorker ──► AiGenerationService.GenerateAsync(userId, request, onStage)
        │                          │ FindingSources → Writing
        ▼                          ▼
   AiGenerationJobs row:  Stage, then ResultJson + Status
        ▲
GET /quiz/ai-jobs/{id}  every 1.5 s, while the card is on screen
```

**The job stores the body the synchronous endpoint would have returned** — an
`AiGenerateResponse` on success, an `AiGenerateErrorResponse` otherwise. So a result is handled
by the same client code whether it is polled live, picked up an hour later, or opened from a
notification: `runAiJob` resolves and rejects with exactly what `generateAiQuiz` used to, and
the parser, the review, the error panel and grounding's questions did not change.

| Status | Means | Body |
|---|---|---|
| `Queued` / `Running` | Not finished. `stage` says how far: `Queued`, `FindingSources`, `Writing` | — |
| `Succeeded` | Questions ready | `result` |
| `NeedsChoice` | Grounding needs the author (§2e). Nothing spent | `error`, code `SourceNeedsChoice` |
| `Failed` | Any other outcome — quota, kill switch, provider, a restart | `error` |

**Stages are real.** `GenerateAsync` reports `FindingSources` before grounding (when there is
grounding to do) and `Writing` before the model call, and the card shows them as a short list
that ticks (`generationSteps`). Nothing on it is paced from a clock except the hint under the
list, which stops promising "under a minute" after 45 seconds.

**One job at a time per author.** A second `POST` while one is queued or running returns the
first and starts nothing: a double press, or a second tab, spends once.

#### Leaving, and coming back

- **Leaving stops the watching, not the work.** *Keep browsing* on the card just navigates away;
  so does any link. The poll loop is aborted when the wizard unmounts and the job carries on.
- **The server works out that nobody is watching** — from the polls stopping, not from a
  message the browser sends on its way out. A closed tab, a dead battery and a lost connection
  never send one. When a job ends and its last poll is more than 6 seconds old, the author is
  notified straight away. With a recent poll the result is given 25 seconds to be collected, and
  the notification goes if it wasn't.
- **The notification links back** to the page the job was started from (`returnPath`, sent with
  the request and stored only if it is a path inside the app — the wizard lives under two
  dashboards). It also raises a toast when it arrives, since a bell badge is easy to miss.
- **The wizard picks up a job left behind.** On open it asks `GET /quiz/ai-jobs/active` once: a
  running job brings the progress card back; a finished one delivers its outcome as if it had
  just arrived. A finished success is not allowed to replace questions the draft already holds.
- **Collected means done.** When the outcome reaches the page it calls
  `POST /quiz/ai-jobs/{id}/seen`; the job is then neither offered again nor owed a notification.

#### Coming back to one later

> **Status: implemented (2026-12-10).**

The two ways back above both run out. The notification can be deleted, and the pickup offers a job
only until it is collected and only for 24 hours (`CollectWindow`) — after which the questions
lived only in that browser's draft, gone with a *Discard* or cleared storage, although the server
kept the row for a week. So under the wizard's form, **Recent generations** lists the author's
generations that wrote questions, newest first, from the same `Ai:JobRetentionDays` the sweep
deletes by (`GET /quiz/ai-jobs/recent`), each marked *Not opened yet* until a browser has had it.

- **Opening one is joining a job.** The row's id goes to `GET /quiz/ai-jobs/{id}`, which answers
  whether or not the job was collected, and the job goes to the same `run({ attach })` the pickup
  uses — the questions arrive in the review as if just written, and the job is marked seen.
- **Only on the form.** Every other screen of the wizard is already a generation's — the review,
  a question from grounding — so the list never has a draft of questions to overwrite.
- **Successes only.** A failure or an unanswered question from grounding has nothing to open, and
  a running job is the pickup's.
- **The list carries no questions.** The repository projects id, topic, dates; the result and the
  source text are read only for the one opened.
- **A generation, not a quiz.** Opening one gives draft questions to review again; saving them is
  what makes a quiz, and saving twice makes two.

The list lives in `RecentGenerations` (`components/recent-generations.tsx`), placed by the view as
a slot; the container fetches it (`useRecentAiJobs`) and opens an entry. Its states are stories in
Storybook under `Dashboard/Quiz/AI/RecentGenerations`, and in place under the form as
`AiQuizWizardView` → `WithRecentGenerations`.

#### Why the queue is in this process

Hangfire is already here and would survive a restart, but its PostgreSQL storage polls for work
every fifteen seconds — a quarter of a typical generation spent waiting to start. A channel
starts the job at once. What that gives up is a job in flight when the process stops: it is
ended as `Failed` ("the server restarted… nothing was used"), at start-up and again by the
recurring sweep, and the quota slot is released the same way an abandoned request's always was
(§4). `Ai:MaxConcurrentJobs` (3) bounds how many run at once; the rest wait as `Queued`.

**Every touch of the job row is its own scope.** The generation owns its scope's `DbContext` —
it opens a transaction and takes an advisory lock to reserve the slot — so progress is written
through a short scope of its own, never through that one.

**The author is passed, not read from the request.** A job has no `HttpContext`, so
`GenerateAsync`'s `userId` now travels to grounding (`GroundingAnswers.UserId`) and on to the
topic plan, which used to read `ICurrentUserService`.

#### What is kept, and for how long

A job row holds the request, the questions and the source text they were written from. It is
the author's own (it goes with the account), and the sweep deletes it after
`Ai:JobRetentionDays` (7). The browser has its own copy — the draft — as soon as it collects;
the row is what *Recent generations* reopens until then.

#### Known limits

- **A restart loses jobs in flight** (above). Fine on one small server; a second instance would
  need the queue moved out of process.
- **Picking a job up on another device** delivers the questions, but the form there is empty —
  the topic and options live in the first browser's draft. A question from grounding answered
  there would be sent with an empty topic. → `known-issues.md`.
- **No cancel.** Leaving does not stop a generation, and there is no button that does.
- **`ai-generate` still exists** and does the same work inside the request. Nothing in the app
  calls it now; it is kept for tools and for the tests written against it.

---

## 4. Quota: the state machine

Every attempt is a row in `AiGenerationUsages`. A row occupies one of the user's daily slots
unless it is `Released`.

```mermaid
stateDiagram-v2
    [*] --> Reserved: TryReserveAsync (slot free)
    [*] --> Rejected: cap already spent (no row written)

    Reserved --> Succeeded: usable JSON — priced, slot spent
    Reserved --> Released: provider down / timeout / unreadable / cancelled / bug
    Reserved --> Released: sweeper, after Ai:ReservationTimeoutMinutes

    Succeeded --> [*]
    Released --> [*]
```

`Failed` exists in the enum but nothing produces it today. It is there so the first time we
decide some failure *should* cost a slot, that decision isn't blocked behind a migration.

### Why the advisory lock

Counting rows and then inserting one is check-then-act. Two concurrent requests both read
"4 used" against a cap of 5, and both proceed. The window is not microseconds — a generation is
seconds long, and a double-clicked button lands squarely inside it.

`AcquireUserQuotaLockAsync` takes a Postgres transaction-scoped advisory lock keyed on the user
id, so the count-and-insert is serialised per user. Contention is per-user, so it costs nothing
in practice. On non-Postgres providers it is a no-op (see §9).

### 4a. Who may generate, and how often

**Since the public launch (2026-11-07), AI is for Admins, SuperAdmins and Teachers only.**
Generation costs money and paid plans aren't live, so a plain player gets none of it — not the
in-app wizard, not Source mode, and not the copy-paste prompt either (the own-AI path; it costs
nothing, but it was judged not good enough to offer). Fact quizzes call no model but are limited to
the same roles since 2026-11-08 — two packs of 64 facts make every quiz much the same
([`fact-quizzes.md`](./fact-quizzes.md)). `ai-import` stays open: it saves a reviewed quiz with
its questions in one step and calls no model.

| Role | Daily generations | Enforced by |
|---|---|---|
| SuperAdmin | no cap | `ConfigAiQuotaPolicy` → `null` |
| Admin, Teacher | `Ai:DefaultDailyQuota` (2) | `ConfigAiQuotaPolicy` |
| Anyone else | none: every AI endpoint answers 403 | `[Authorize(Roles = RoleRules.AiRoles)]` on `AiQuizController`; `ConfigAiQuotaPolicy` → 0 as a second lock |

Until then every player had the default 2 a day and Admins were uncapped with SuperAdmins. The
frontend mirrors the roles in `ai-access.ts` (`useAiAvailable`; AI routes are wrapped in `RequireAi`, `require-ai.tsx`) only to decide what
to offer: a player's *Create* goes straight to the builder (one way to build is no question), the home page's
"With AI" bubble is hidden, and an AI route typed by hand goes back to the quiz list. Guarded by
`AiAccessTests` and `create-quiz-method-dialog.test.tsx`. Roles are read from the user's stored
roles, not the request principal, so the daily answer doesn't depend on who happens to be calling.

Be precise about what a SuperAdmin's "unlimited" exempts, because getting this wrong is how a
bill happens:

| Still applies to a SuperAdmin | Exempt |
|---|---|
| Rolling daily and monthly **budget caps** | The daily generation count |
| `max_tokens` per call | |
| The 6/min rate limit | |
| A usage row per attempt, priced and audited | |

The budget caps are the thing standing between a runaway loop and the card, so exempting anyone
from *those* would defeat their purpose. A SuperAdmin who scripts a thousand generations trips the
daily budget (`Ai:DailyBudgetUsd`, $0.50 in production) and gets `FeatureDisabled` like everyone
else. Usage rows are still written, so their generations appear in the cost ledger and in
`AuditActions.AiQuizGenerated`.

The UI says "No daily limit on your account — N used today" rather than rendering a counter that
never moves.

### The window

UTC midnight to UTC midnight. Deliberately not the user's local day: a client-supplied timezone
is a client-supplied quota reset. See §9 for the cost of that choice.

---

## 5. Error codes, end to end

The code set is closed. Adding one means touching all four columns of this table together.

| Code | When | HTTP | Quota | What the user should see |
|---|---|---|---|---|
| `FeatureDisabled` | `Ai:Enabled=false`, or **daily** spend over `Ai:DailyBudgetUsd` (checked first), or 30-day spend over `Ai:MonthlyBudgetUsd`, or no API key | 503 | untouched | "AI generation is off right now — you can still copy the prompt into your own AI." |
| `EmailNotVerified` | `user.EmailConfirmed == false` | 403 | untouched | A prompt to verify, with a resend link. |
| `QuotaExceeded` | Daily cap spent | 429 + `Retry-After` | untouched | "All N used for today", the reset time, and the copy-paste fallback. |
| `InvalidRequest` | Unknown mode, no question types, no difficulties, no language | 400 | untouched | Inline field error. Mostly unreachable — the client validates first. |
| `FeatureDisabled` | Source mode while the vendor entry doesn't allow it (§2d) — generate and upload both | 503 | untouched | "Creating a quiz from your own material isn't available yet." |
| `EmptySource` | No topic (topic mode), or under 40 chars of source (source mode), or an upload with no file | 400 | untouched | "Tell the AI what to write about" / "add some material". |
| `SourceTooLarge` | An upload over `Ai:MaxSourceFileBytes`. Long *text* is cut, not refused. | 400 | untouched | The size limit, and "paste the part you want". |
| `UnreadableSource` | Upload: unknown format, encrypted PDF, corrupt file, or no text (a scan) | 400 | untouched | One message per case, each naming the fix. |
| `UnsupportedLanguage` | Source material not in English or Albanian (§2d) — on upload, or at generate for a paste | 400 | untouched | "Your material needs to be in English or Albanian." + "Nothing was used". |
| `SourceNeedsChoice` | Grounding (§2e) needs the author: what an unfinished topic meant, its language, the article, or — a source down, or nothing found — whether to go ahead from memory. Not a failure. | 409 | untouched | `SourceChoiceCard` in place of the topic box. |
| `ProviderUnavailable` | 429/5xx/transport after one retry | 502 | released | "Unavailable right now, try again in a moment." |
| `ProviderUnavailable` | Upstream **rate limit** — 429, or Groq's 413 + `rate_limit_exceeded` | 502 | released | "Over its rate limit. Wait a minute and try again, or ask for fewer questions." Same code, different message: the client's options are identical, the user's remedy is not (§2b). |
| `ProviderTimeout` | Over `Ai:TimeoutSeconds`, twice | 502 | released | "Took too long — try again." |
| `ModelOutputInvalid` | No JSON object after one stricter retry | 502 | released | "Couldn't read the reply" + offer the copy-paste path. |

502 rather than 400 for the three upstream codes is intentional: the caller's request was fine
and no change to it will help, so telling the client "bad request" sends it into a loop.

---

## 6. The contracts

### `POST /api/quiz/ai-generate`

```jsonc
// request — the one-box case: a topic, and the vocabularies the model may choose from
{
  "mode": "Topic",                       // or "Source"
  "topic": "The French Revolution",
  "sourceText": null,                    // Source mode
  "languageName": null,                  // omit to let the model choose
  "languageNames": ["English", "Albanian", "German"],
  "categoryNames": ["History", "Science", "Sport"],
  "difficultyNames": ["Easy", "Medium", "Hard"],   // easiest first
  "targetDifficulty": "Medium",          // the slider; must be one of difficultyNames, else ignored
  "questionCount": 10,
  "allowedTypes": ["MultipleChoice", "TrueFalse"],
  "extraInstructions": null,
  "addImages": false                     // "Add pictures": questions may carry an "imageQuery"
}

// 200 — the model's object, forwarded whole
{
  "payload": "{\"title\":\"...\",\"category\":\"History\",\"language\":\"English\",\"questions\":[...]}",
  "quotaRemaining": 4,
  "inputTokens": 612,
  "outputTokens": 1488
}

// non-200
{ "code": "QuotaExceeded", "message": "...", "retryAfter": "2026-08-10T00:00:00Z", "isCustomMessage": true }
```

**With `addImages` on**, a question written to be answered by looking at a picture carries
`"imageQuery": "Flag of Kosovo"` — a phrase to search for, never a URL, and dropped by the parser
when the question's text already names it. The browser's parser keeps it only as plain text and our own
`POST /api/media/stock/auto` turns it into an image; see
[`../media/media-pipeline.md`](../media/media-pipeline.md) §8. The flag is part of the request hash,
so the same brief with and without pictures is two different requests.

**No entity ids cross this boundary in either direction.** Names go out, names come back, and
the browser resolves them against rows that already exist. That is what makes "the AI flow can
never create a category, language, or difficulty" true by construction rather than by review —
and it is why the suggestions in §1a are safe to accept from a model.

The server does **not** pull the model's `title` / `category` / `language` into response fields
of their own. They stay in `payload`, and the browser reads them with `extractQuizSuggestions` —
the same call a pasted reply goes through. Validation is the resolution itself: a name that
doesn't match a loaded entity yields null and the user picks.

`payload` is a **string**, not an object, and that is on purpose: it is untrusted text that
happens to parse, and the only thing qualified to judge it is `parse-ai-output.ts`. Deserialising
it server-side would invite someone to start trusting it.

### `POST /api/quiz/ai-jobs` and the job it returns

The same request body as `ai-generate`, plus an optional `returnPath`, run in the background
(§3c). `ai` rate-limit policy, like `ai-generate`.

```jsonc
// 202 — a new job. 200 with the same shape when the author already has one running.
{ "id": "5b0c…", "status": "Queued", "stage": "Queued", "result": null, "error": null, "createdAt": "…" }
```

| Call | Answers |
|---|---|
| `GET /api/quiz/ai-jobs/{id}` | The job. `result` is an `ai-generate` 200 body once `Succeeded`; `error` is its error body once `Failed` or `NeedsChoice`. 404 for another user's id, as for one that never existed. Asking is also how the server knows the card is being watched. |
| `GET /api/quiz/ai-jobs/active` | The author's newest job still theirs to collect — running, or finished and not yet seen, from the last 24 hours. 204 when there is none. |
| `POST /api/quiz/ai-jobs/{id}/seen` | 204. The browser has the outcome. |

The three reads and the `seen` call spend nothing and are not under the `ai` policy; a poll
every 1.5 s sits far inside the per-user global limit.

### `POST /api/quiz/ai-prompt`

Same request body, returns `{ "prompt": "..." }`. No quota slot. No provider call either, with one
exception: a request with `ground: true` may make the small topic-plan call of §2f. This is what
copy-paste mode calls — `AiPromptBuilder.cs` is the only prompt (slice 2.1 retired the duplicate
in `prompt.ts`).

### `GET /api/quiz/ai-quota`

`{ "enabled": true, "limit": 2, "used": 1, "remaining": 1, "resetsAt": "...", "model": "openai/gpt-oss-120b", "sourceModeEnabled": false }`
— so the UI can show "1 of 2 left today" (`Ai:DefaultDailyQuota` ships as 2), name what will write the questions, and stop offering
the Generate button when it could only fail.

`enabled` is **not** `Ai:Enabled`. It is "would a generation be attempted at all": the kill switch
*and* the daily/30-day spend caps, i.e. exactly the conditions behind `FeatureDisabled`. One
boolean rather than a reason code, because the client does the same thing either way — disable the
button, point at copy-paste — and that path is the answer to both causes. See §9 item 11.

`model` is the id the provider reports, **null whenever `enabled` is false** — a model named but
not called is a claim, not information, and the fake provider answers `fake-provider` rather than
letting a stub borrow a real model's name. This endpoint carries it because it is already fetched
once on mount, costs nothing, and is the only place that knows whether a generation would happen
at all; a second endpoint for one string would be two round trips to say less. Nothing in the
client branches on the value — it is display-only, and which vendor we use stays a server
decision.

---

`sourceModeEnabled` is `enabled` **and** the vendor entry's `AllowsSourceMode` (§2d). The method
dialog asks for it only on its AI-source step and only for a signed-in user — the landing page
opens that dialog for visitors too, and this endpoint answers them 401.

### `POST /api/quiz/ai-source`

`multipart/form-data` with one `file`. Reads it; creates nothing, spends no quota, calls no
model. On the `ai` rate-limit policy, unlike the other free endpoints — parsing an untrusted PDF
is real CPU, and an upload is a step towards a generation.

```jsonc
// 200
{ "text": "…the extracted text…", "truncated": false, "language": "Albanian" }

// non-200: the same error shape as ai-generate
{ "code": "UnreadableSource", "message": "We couldn't find any text in that PDF. …" }
```

The browser puts `text` in the material box and later sends it back, unchanged unless the user
edits it, as `sourceText`.

---

## 7. Running it locally

The feature is off by default and there is no key in source control.

**Without an API key** — the recommended way to develop. The fake provider returns canned
questions; every other layer runs for real, so quota rows, the budget check, the audit entry and
the error mapping all behave exactly as they will in production.

```bash
cd OxygenBackend/QuizAPI
dotnet user-secrets set "Ai:Enabled" "true"
dotnet user-secrets set "Ai:Provider" "Fake"
```

Then `POST /api/quiz/ai-generate` from Swagger (mapped outside Production) with a bearer token.
Put a trigger word in `topic` to force a specific failure:

| `topic` contains | You get |
|---|---|
| *(anything else)* | A valid quiz after a 2s delay |
| `fail-slow` | The same, after 20s — for the waiting UI |
| `fail-timeout` | `ProviderTimeout` → 502, **quota released** |
| `fail-unavailable` | `ProviderUnavailable` → 502, **quota released** |
| `fail-garbage` | Unreadable first reply, then a successful retry — one slot, two calls' tokens |
| `fail-fenced` | Valid JSON inside a markdown fence — must still succeed |
| `fail-empty` | `{"questions":[]}` → must NOT be treated as a valid empty quiz |
| `fail-short` | 2 questions no matter how many you asked for |

Check the quota actually moved: `GET /api/quiz/ai-quota` before and after. A released failure
must leave `used` unchanged — that is the single most important behaviour to confirm by hand.

**With a real key and no money** — the middle option, and the one to reach for when the fake's
canned questions stop being enough. Several vendors run free tiers with no card, and because the
provider is vendor-neutral (§2a) using one is four settings. Verified working 2026-08-22:

⚠️ **Only `Ai:ApiKey` belongs in user-secrets.** The vendor block lives in the `Ai:Vendors`
catalogue in **`appsettings.json`** — not in `appsettings.Development.json`, which carried a
duplicate copy until 2026-08-31 and is now just `Ai:Enabled`. Development and production therefore
run the same vendor by construction rather than by two files agreeing, which is how a swap used to
leave half the old vendor behind. User-secrets sit in a *higher* configuration layer, so a stale
`Ai:BaseUrl` or `Ai:Model` left there silently wins and you debug a vendor you thought you had
switched away from. Set the key, and edit the catalogue for everything else:

```bash
dotnet user-secrets set "Ai:ApiKey" "gsk_..."
# a new vendor -> a new Ai:Vendors entry in appsettings.json, selected with Ai:Vendor.
# MaxOutputTokens stays a top-level Ai key and MUST fit under the vendor's TPM limit (§2b).
dotnet user-secrets list        # confirm no stale Ai:BaseUrl / Ai:Model is shadowing the catalogue
```

Two things to understand before relying on it. `MaxOutputTokens` **is now 4,000 by default**
precisely so this works on an 8,000 tokens-per-minute free tier — the vendor reserves the ceiling
up front, so the old 8,000 default meant every request was refused before generation started
(§2b). If you override it, keep it plus your prompt under the tier's TPM limit, and put the value
in `appsettings.json` rather than user-secrets: a non-secret hidden in the secrets layer is how
development ran fine on 4,000 for a week while the committed default stayed broken. And pricing the calls at zero is honest
but it disarms `DailyBudgetUsd`/`MonthlyBudgetUsd`, which are enforced against estimated spend: on
a free tier the daily quota and the rate limiter are the only guards left. Never carry those zeros
to a paid vendor.

**With a real key and a balance**, when you're ready to spend:

```bash
dotnet user-secrets set "Ai:Provider" "OpenAiCompatible"
dotnet user-secrets set "Ai:ApiKey" "gsk_..."
# The vendor comes from the Ai:Vendors catalogue in appsettings.json. To use another one, add an
# entry there and select it with Ai:Vendor — not by overriding BaseUrl/Model here, which sets
# half a vendor and leaves the old prices in the ledger.
```

A blank key with `Ai:Enabled` true **switches the AI features off** rather than failing startup —
in Development it quietly falls back to the Fake stub instead, because
`appsettings.Development.json` is committed with `Ai:Enabled: true` and every fresh clone inherits
it with no user-secrets. Elsewhere it disables the feature and logs why.

This used to be a deliberate startup throw, on the reasoning that a half-configured deploy
returning 502s looks exactly like a vendor outage. That reasoning survives; what changed is the
verdict on what to do about it. AI is one optional feature and nothing else in OxygenQuiz depends
on it, so taking the whole site down to make the point traded a small outage for a total one — see
[`../adr/0004-ai-misconfiguration-disables-the-feature.md`](../adr/0004-ai-misconfiguration-disables-the-feature.md).
The mistake is still unmissable, just in the boot log and the UI rather than in a crash. An
unrecognised `Ai:Provider` behaves the same way, so a typo still cannot mean "make real paid
calls" — it means "no calls".

**There is no free tier to lean on.** This document claimed until 2026-08-22 that DeepSeek gives
new accounts 5M free tokens; that ended, and the API is prepaid pay-as-you-go with no standing
allowance. Top up a small balance — see the note on the real backstop below — and set
`Ai:MonthlyBudgetUsd` low (1–2) while developing so a runaway loop trips our cap rather than
eating the credit. (Alibaba's Qwen does still give new Singapore-region accounts 1M free tokens
per model for 90 days, which is ~475 generations on one model. An onboarding trial, not a plan.)

### Spend protection — five layers, and which one you actually trust

Ordered from "cheapest to bypass by a bug in our code" to "cannot be bypassed by our code at all".

| # | Layer | Bounds | Where |
|---|---|---|---|
| 1 | `MaxOutputTokens` = 4000 | One call to ~$0.0024 at Groq's output rate, instead of whatever a repetition loop would run to | `max_tokens` on the request |
| 2 | `MaxSourceChars` = 40,000 | Input to ~10K tokens (~$0.0022) per call | `AiGenerationService.Normalise` |
| 3 | `DefaultDailyQuota` = 2 | An Admin or Teacher to 2 generations/day — stated in the UI. **SuperAdmin exempt; players have no AI** (§4a) | `AiQuotaService` |
| 4 | `DailyBudgetUsd` = 2 | Everyone, to ~$2/day — bounds the *rate* of loss | `IsOverBudgetAsync` |
| 5 | `MonthlyBudgetUsd` = 25 | Everyone, to ~$25/30 days — bounds *total* loss | `IsOverBudgetAsync` |

Layers 4 and 5 are checked **before** each reservation, against *estimated* spend priced at the
cache-miss rate — so our number runs ahead of the real bill, not behind it. Overshoot past a cap
is at most one generation, i.e. fractions of a cent.

**The estimate is only as good as two config numbers, and they go stale in silence.**
`InputCostPerMillionUsd` / `OutputCostPerMillionUsd` are ours to keep current; nothing checks them
against the vendor. Set them too low and every row under-reports, which loosens layers 4 and 5 by
exactly the same factor — the caps still fire, just later and at more money than they say. They
were $0.14 / $0.28 until 2026-08-22, roughly 2× under the DeepSeek rates that took effect on
Aug 16; §9.14 has the detail. Re-check them on any vendor or model change.

**None of these is the real backstop.** They are all our own code, and our own code is exactly
what would be broken in the scenario you're insuring against. The actual guarantee is that
**DeepSeek bills against a prepaid balance with no auto-recharge** — usage is deducted from
credits you topped up, so an account holding $10 cannot produce a $500 bill no matter what this
application does. There is no spend-limit setting in their console to configure; the balance
*is* the limit, which is the stronger version of the same thing. Keep it small and top it up
deliberately: that is the only cap that survives a bug in the software enforcing the other caps.

Running out degrades correctly, and this is worth knowing before it happens at 2am: DeepSeek
answers **HTTP 402**, which `IsRetryable` treats as non-transient, so it becomes
`ProviderUnavailable` → 502, **the quota slot is released**, and the user gets the copy-paste
fallback. The feature stops; nobody is charged; nothing is stranded. The only rough edge is that
the message says "try again in a moment", which won't help — the real signal is the 402 in the
API log. `GET https://api.deepseek.com/user/balance` with the key reports `is_available` and
`total_balance` if you want to watch it.

For scale: at ~$0.0011 per quiz off-peak (~$0.0022 at peak), $10 of credit is roughly
**4,500–9,000 generated quizzes**. Running out is not the failure mode to plan around.

To watch what it costs:

```sql
SELECT date_trunc('day', "CreatedAt") AS day,
       count(*) FILTER (WHERE "Status" = 1) AS succeeded,
       count(*) FILTER (WHERE "Status" = 3) AS released,
       round(sum("EstimatedCostUsd")::numeric, 4) AS usd
FROM "AiGenerationUsages"
GROUP BY 1 ORDER BY 1 DESC;
```

---

## 8. What to test first

Already written (`OxygenBackend/QuizAPI.Tests/Ai/`): `AiJsonExtractorTests` and
`AiPromptBuilderTests` — both pure, no infrastructure. Still owed, in rough order of "most
likely to be wrong":

1. **Concurrent reserve.** Ten parallel requests against a cap of five must commit exactly five.
   This is the test that justifies the advisory lock existing; without it the lock is decoration.
2. **Release on every failure path.** Force each of provider-500, timeout, and garbage output;
   assert the daily count is unchanged afterwards.
3. **`AiJsonExtractor`** against fenced, prose-wrapped, truncated, empty, and `{"questions":[]}`
   replies. The last must be treated as *no* payload, not as a valid empty quiz.
4. **Prompt golden files** for both modes: no entity id anywhere in the output, and every
   difficulty name present came from the caller's list.
5. **Round trip.** Feed a real generated payload through `parse-ai-output.ts` and assert the
   `ParseResult` is identical to the same JSON pasted by hand. If it isn't, the seam leaked.

---

## 9. Open gaps

The honest list, and the authoritative one — each item is indexed in
[`known-issues.md`](../deployment/known-issues.md) under *AI quiz generation — Phase 2* with a
priority, but the reasoning lives here. Keep the two in step: fixing something means striking it
in both places.

**1. ~~The EF migration is not generated.~~ Done (2026-08-09).** `AddAiGenerationUsage` was
generated and applied after the namespace build error in `AiPromptBuilder.cs` was fixed
(`QuestionType` lives in `QuizAPI.Models`, not `QuizAPI.Models.Questions` — the file sits under
`Models/Questions/` but the namespace doesn't follow the folder).

**2. ~~The prompt exists twice.~~ Done (2026-08-09).** Slice 2.1 shipped alongside the frontend:
`buildPrompt` was deleted from `prompt.ts`, and the copy button now fetches from
`POST /api/quiz/ai-prompt`. `AiPromptBuilder.cs` is the only prompt in the codebase, so
generation and copy-paste cannot diverge. `prompt.ts` keeps only the numeric limits the UI needs
for clamping.

**3. `SaveChangesAsync` inside the quota transaction flushes the whole change tracker.** Safe
today: generation runs in its own request scope and touches nothing else. It stops being safe
the moment generation is called from inside a larger unit of work, and it will fail quietly by
committing someone else's half-finished writes. If generation ever moves into another service,
revisit this first.

**4. A committed generation whose response never arrives is charged.** If the connection drops
after `CommitAsync` but before the browser has the payload, the user paid a slot for a quiz they
never saw. Response caching keyed on `RequestHash` (plan §9.5) would make a retry free and close
this; it isn't built. Frequency should be low, but it is not zero on mobile.

**5. ~~Rate limiting partitions by IP, quota by user.~~ Done (2026-08-09).** The `ai` policy now
partitions on the authenticated user id, falling back to IP for anonymous callers. A classroom or
office behind one NAT no longer shares the 6/min burst window. Safe only because the endpoint is
`[Authorize]` — the id comes from a signed token, so a caller can't mint fresh partitions by
lying. `auth` and `guest` stay on IP deliberately: on an anonymous endpoint the IP is the only
thing that can't be forged.

**6. The quota window is the UTC day.** A user in UTC+13 sees their allowance reset in the
middle of the afternoon. The fix, if anyone complains, is a rolling 24-hour window — not a
client-supplied timezone, which is a quota reset the client can ask for.

**7. The retry costs two calls but one slot.** Deliberate — the user shouldn't pay for the
model's inability to follow instructions — but it means a bad-output streak costs roughly double
per successful quiz. `EstimatedCostUsd` sums both attempts, so the budget cap sees the truth.

**8. `QuestionsReturned` counts array elements, not usable questions.** The browser parser may
drop several of them. So the quality metric is optimistic; treat a healthy-looking number with
suspicion until the client reports back what survived.

**9. The advisory lock is Postgres-only, and the test project uses EF InMemory.** InMemory has
no transactions and no advisory locks, so a concurrency test written there would pass while
proving nothing. Test 8.1 must run against a real Postgres — otherwise the lock is decoration
with a green tick next to it.

**10. ~~`ai-prompt` shares the `ai` rate-limit policy.~~ Done (2026-08-09).** It became real the
moment the frontend landed: the wizard calls `ai-quota` on mount and `ai-prompt` on every copy,
so a page load plus two copies would have spent half of generation's 6/min budget — throttling
the fallback along with the thing it's a fallback for. The policy now sits on the `ai-generate`
action alone rather than on the controller.

~~**11. `GET /ai-quota` reports the kill switch but not the spend cap.**~~ **Fixed
(2026-08-13).** `enabled` now answers "would a generation be attempted at all" — the endpoint
calls `IAiGenerationService.IsAvailableAsync`, which is `Ai:Enabled && !IsOverBudgetAsync`. Of the
two options this register offered, the server-side one won: having the client hide the button
after its first `FeatureDisabled` would have meant every user discovering the outage by spending
a click on it, and a page reload forgetting.

The interesting part is the drift it creates. `IsAvailableAsync` has to stay exactly the set of
conditions that make `GenerateAsync` return `FeatureDisabled`, and they can't be one shared helper
— `GenerateAsync` needs them separately, in order, with different messages, and with the free one
before the user lookup. So both gates carry a comment pointing at `IsAvailableAsync`, and a third
condition means touching both. The controller lost its `AiOptions` injection in the process, which
makes its "holds no business logic" claim true for the first time.

**13. ~~AI-generated quizzes are unplayable (`next-question` 500s).~~ Done (2026-08-19) — and it
was never an AI bug.** Filed as the register's only P1 on the reasonable-looking evidence that the
first quiz generated through this feature 500'd while quizzes 25–31 didn't. It was a guest-only
failure in the `QuestionBase` global query filter: rule 4 required a signed-in user before it would
consider "this question is in a Public quiz", and questions authored inside a quiz are `Private`.
Every public quiz built from new questions was affected, manual ones included, and `Ai:Enabled=false`
never protected it. Full account in [quiz-visibility.md](quiz-visibility.md), "Questions inside a
quiz you may play".

The lesson is about diagnosis, not the filter. The bug was attributed to the *newest* thing in the
stack rather than the thing the failing and working cases actually differed by, and the one clue
that would have redirected it immediately — "it works when I'm logged in" — wasn't in the report.
When a bug reproduces on new data, check what's different about the *caller* before concluding it's
the data.

**12. No streaming — but the client no longer waits blind (2026-11-14).** Generation is a
background job (§3c): the wizard's request ends at once, so Cloudflare's 100s proxy timeout no
longer bounds a generation, and the card shows the stages the server reports. What is still
missing is per-question progress — the model's reply arrives whole — so the question cap has no
reason left to be about the proxy; it is about cost and the model's own ceiling.

The overlay does not appear on the click itself. For the first 1.2s (`starting` in
`useGenerationWait`, added 2026-12-02) only the button reacts — a spinner and "Generation
started…" — so the click visibly lands where the user is looking before a full-screen layer
takes over. A refusal that comes back inside that beat never shows the overlay at all.

`GeneratingOverlay` covers the wait — a blurred layer over the wizard with a short list of real
steps and a *Keep browsing* button. Until 2026-11-14 it was a typewriter and status lines paced
off a clock, because there was nothing to read from the server. `fail-slow` above is how to
watch it, and `useGenerationWait` is why a fast *failure* does not sit behind it — it detours
through `aborting`, which fades out on the working copy rather than claiming success
on the way to an error panel. A success instead gets a floor of 3.6s (counted from when the overlay appears), a 1.4s beat on
the questions landing, and a 0.3s fade: at least 5.3s of overlay, which on the normal
10-40s path expires long before the model answers.

The handoff is **sequenced, not crossfaded**, and that took a second pass to get right. `parseResult.ok`
flips the instant the payload parses, so the review screen was mounted and sitting there for the whole
of the success beat — the fade was not a transition to it, it was a curtain coming off something that
had already happened, and whatever the builder did on mount happened under a screen still claiming the
model was writing. `resultsMayShow` in `ai-quiz-wizard-view.tsx` now holds every post-generation screen
(the review step *and* the one-field confirm card) until the overlay reaches `leaving`, which hands the
builder the 300ms of the fade to mount and paint — enough that the reveal is never a blank frame — and
gives it an entrance of its own. A failure is exempt: `aborting` shows results immediately, because
what is behind a failure is the form and its error panel.

**14. The cost model is flat; DeepSeek's pricing is not.** `EstimateCost` multiplies tokens by one
rate per direction, which was true of every vendor when it was written. Since **2026-08-16**
DeepSeek doubles both rates during **01:00–04:00 and 06:00–10:00 UTC**, so a peak-hour generation
is recorded at half what it cost. The constants were also two versions stale — $0.14/$0.28 against
actual off-peak rates of $0.22/$0.66 — and were corrected on 2026-08-22, so the estimate is now
right off-peak and 2× low at peak.

This is not only a reporting error: `DailyBudgetUsd` and `MonthlyBudgetUsd` are enforced against
the estimate, so an under-estimate loosens both caps by the same factor. Seven of twenty-four
hours are peak, so the realistic exposure is well under 2×, but it is not zero. Two ways out when
it matters: branch on the UTC hour in `EstimateCost` (correct, and the only option that keeps the
ledger honest), or halve both caps and accept over-tight limits off-peak. A flat-rate vendor —
Qwen prices the same around the clock — makes the whole question disappear, which is a real
argument for one beyond the sticker price.

**15. Nothing links a saved quiz to the model that wrote it.** (This item used to open "the
wizard shows the model in use *now*" — it no longer shows one at all; the gap below is unchanged.) The usage
row records the model per attempt (`AiGenerationUsage.Model`), but nothing links a saved quiz back
to it: `ai-import` creates a quiz like any other, and the generation that produced it is a
separate row with no id in common. So after a model change, "which one wrote this?" is answerable
for the *ledger* but not for a *quiz*. Closing it means a column on `Quiz` and a migration, which
was deliberately out of scope for the rename; do it if the answer ever matters for a support
question rather than curiosity.

**16. Source mode has never been measured.** The eval harness (`eval/`) has twelve topics and no
source material, so nothing says how often the model gets a question wrong when it has the text
in front of it — the number that should decide whether any vendor entry sets `AllowsSourceMode`.
Add a handful of source topics (one per format, both languages, one long enough to be cut) and
run them against the candidate model before opening the mode.

**18. ~~Grounding has no wizard UI.~~ Done (2026-10-29)** — `SourceChoiceCard` answers the
server's questions, `SourceNote` (once `ImportNote`) names the article, and the parser checks quotes against it (§2e).

**19. Grounding can only help where a source has the article.** On the Phase 0 set the four
topics with no good article (C# 12, football rules, Python programming, Kosovo in the 20th
century) held 11 of the 23 wrong answers, and a grounded run writes them from memory. Microsoft
Learn (2026-10-30) now reaches C# 12; the three Albanian ones need Albanian sources — the Laws of
the Game in Albanian, Albanian Wikisource for literature — see the proposal's §4d.

**17. The own-AI path has no material mode.** `…/ai/own` is topic-only, so the wizard in Source
mode doesn't offer it as the way out — it offers the topic wizard instead. Nothing stops the own
path taking `sourceText`; the prompt already supports it. Worth doing when Source mode opens.
