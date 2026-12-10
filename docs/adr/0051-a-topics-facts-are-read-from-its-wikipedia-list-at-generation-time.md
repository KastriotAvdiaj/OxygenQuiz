# 51. A topic's facts are read from its Wikipedia list at generation time

Date: 2026-12-10
Status: Accepted

## Context

Grounded generation reads articles: one for a subject (§2e), several for a broad topic (§2f,
ADR 0045). That breaks for topics about a *set* of things — "Roman emperors", "Pixar films",
"World Cup finals". No single article holds seventy reigns or twenty-two finals; the facts are
spread over a page each, so an article-first design ends at one lookup per question, and the model
fills the rest from memory, which is where its wrong answers come from (the 2026-10-29 eval: 15%
wrong from memory, 4% from an article).

Three routes were tried or weighed on 2026-12-09/10:

1. **Scraping TikTok and YouTube** — set aside first: both platforms' terms forbid automated access,
   server-side fetching is the conduct alleged in a wave of 2026 US anti-circumvention suits, and a
   VPS address is blocked anyway ([`../data/knowledge-sources.md`](../data/knowledge-sources.md),
   "Rejected").
2. **Curated fact packs** — built and then dropped the same week: football packs (World Cup finals,
   five leagues' champions) committed as reviewed files, matched to topics by hand-written phrases.
   Accurate, but only for topics someone prepared in advance. Authors type anything; no number of
   packs covers "90s cartoons" or "Kosovo's history". The existing fact-quiz page (ADR 0040) is
   unaffected — it is a different feature.
3. **Read the topic's list at generation time.** Wikipedia keeps sets of things as tables in its list
   articles — *List of Roman emperors*, *List of Pixar films* — for most topics people quiz on, under
   the licence the app already credits. Nothing is stored ahead of time.

Measured 2026-12-10 on 18 typed topics: a list article was found for 13 (Roman emperors, Pixar films,
World Cup finals, Nobel Prize in Literature, tallest buildings, Olympic host cities, Marvel films,
chemical elements, Formula One champions, Beatles songs, and in Albanian kings and towns of
Albania); none for "Photosynthesis" or "General knowledge", which is right — they are not sets.
Search took 0.4–2.8 s, the page 0.7–9.9 s (it is 0.1–3.9 MB of HTML).

## Decision

**Route 3.** When grounding runs, the topic's Wikipedia list article is looked for and its data
tables read, and a sample of their rows joins the material — after the article, or as the whole
material when no article fits.

1. **Found by search and title, not by a model.** `intitle:list <topic>` (the language's own word);
   a candidate must begin with the language's list prefix ("List of", "Lista e") and hold most of the
   topic's words — and when one is missing, two neighbouring topic words must stand together in the
   title ("Champions League winners" may become *… UEFA Champions League finals*, never *List of
   winners of J3 League*, which the search also offered). Fewest extra words wins: the world's tallest
   buildings, not Wilmington's.
2. **Started as soon as the language is known**, so the page loads while the article is being looked
   up. Awaited only where used; a question to the author never waits for it. 8-second budget; a miss,
   an error, a 429, a slow or oversized page is "no facts", never a failure.
3. **Tables parsed by code** (AngleSharp): spans laid on a grid, multi-row headers merged, a row
   spanning the table carried as a `Group`, footnotes, sort keys, legend marks, images and fact-less
   columns removed, tables of prose dropped, tables with the same columns (one per dynasty) joined.
4. **Code picks the rows, never the model**: the biggest tables, shared by size, drawn from the
   start, middle and end of each in turn at random — lists are mostly chronological, so a sample spans
   eras and two quizzes on one topic differ. 30 rows, 5,000 characters.
5. **One row per line, "Column: value" pairs**, numbered `[F1]`, under a heading naming the page and
   table. Research on giving models structured facts: compact explicit records keep a model closest
   to the data. Written by code, so the quote check finds a question's quote word for word.
6. **The prompt says what they are**: rows of a table; read a row as a whole; keep every name, number
   and date as written; never combine values from different rows; one question per row.
7. **Facts alone when no article fits**: not found, a stub, "none of these", too few articles for a
   broad topic, or the search down while the list was read — with at least 8 rows. Provider `facts`;
   the review names and links the list.

## Consequences

- **Any topic with a list article works**, in English and Albanian, with nothing to maintain.
  Spanish and French have article grounding but no list prefix configured yet.
- **Accuracy is Wikipedia's, not a reviewer's.** A vandalised cell reaches the model. The review is
  still the check, and the review line says the answers came from a list.
- **Some meaning is lost with the legend**: "2–1†" means after extra time on the World Cup list; the
  mark is stripped (it would confuse the model) and the row still says who won.
- **Up to 8 seconds more** when the list is slow and the article fast; usually hidden behind the
  article lookup. Pages are cached for a day.
- **Wikimedia's 2026 rate limits apply**: 200 requests a minute with a User-Agent that names a contact
  (ours does), 10 without. A generation now makes up to two more calls (search, page).
- **The chosen list can be the wrong one** — "Nobel Prize in Literature" picked the *nominees* list
  (3.9 MB) over the *laureates* list, because only the first holds the word "Prize". Known issue.
- **The pack-era plumbing stays, renamed**: facts beside or instead of an article, their prompt rule,
  the review's attribution. Packs themselves, the football data and the openfootball adapter are gone.
- Rejected: a model choosing the page (a call and a cost for what search plus a title rule does);
  Wikidata SPARQL per topic (needs the right property and class per topic — a planner problem; a later
  addition for topics with no list); web search APIs as a first source (cost, unlicensed pages; see the
  registry — a fallback to evaluate); stored packs (route 2).
