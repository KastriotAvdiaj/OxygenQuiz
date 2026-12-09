# 51. Fact packs ground generation, and code picks the facts

Date: 2026-12-09
Status: Accepted

## Context

Grounded generation reads articles: one for a subject (§2e), several for a broad topic (§2f,
ADR 0045). That works for "Photosynthesis" and "General knowledge" and breaks for the specialised
topics people actually ask for — "World Cup finals", "Premier League champions". No article holds
twenty finals with their winners, scores and venues; the knowledge is spread over a page per final,
so an article-first design ends at one lookup per question, and the model fills the rest from
memory, which is where its wrong answers come from (the 2026-10-29 eval: 15% wrong from memory, 4%
from an article).

The app already has the other shape of knowledge: **fact packs** — reviewed facts built offline
from Wikidata and committed (ADR 0040) — but used only for fact quizzes, with no model, behind a
page that offers two packs. The owner's stated want (2026-11-08) was that extra sources become
*material for the model's questions*, not standalone fact quizzes.

Earlier the same day the owner asked for a crawler of TikTok and YouTube to supply questions. That
was set aside: both platforms' terms forbid automated access and downloading, server-side fetching
is the conduct alleged in a wave of 2026 US anti-circumvention suits, and a VPS's address is blocked
anyway (researched 2026-12-09, summarised in
[`../data/fact-sources.md`](../data/fact-sources.md), "Rejected sources"). Licensed structured data is the legitimate
route to the same goal.

The questions this ADR settles:

1. Do packs feed generation at all, and as what?
2. Which packs does a typed topic reach — and who decides?
3. Which facts does one generation see?
4. How does a fact read in the prompt?
5. What happens when there is no article but there is a pack?
6. Football needs facts with several fields (a final has a winner, a runner-up, a score and a venue);
   the pack format has a subject and one value.

## Decision

1. **Packs are source material, added after the article(s) in the same text.** Like Wikidata's facts
   under an article (§2e), so the prompt reads them as material and the parser's quote check finds a
   question's quote in them with no second path. The model still writes the questions; the facts bound
   what it may claim.

2. **A pack names the phrases that reach it, by language** (`topics`), and code matches them. A phrase
   matches when every one of its words is in the topic (or, for a broad topic, one of the planned
   subtopics), compared as article titles are — no diacritics, five-letter prefixes, function words
   ignored. The longest phrase ranks a pack ("Premier League" beats "football"); equal matches come in
   a random order so no pack is starved; at most three are used. *Not* the model choosing from a list,
   and *not* embeddings: with a handful of packs a person-written list is exact, free, testable and
   reviewable in the pack's own diff. Research on tool routing puts embeddings' value at hundreds of
   options; that is the point to revisit.

3. **Code picks the facts, never the model, and differently each time.** Each pack's facts that can be
   said in the language are ranked by popularity (sitelinks), cut into thirds, and drawn from the thirds
   in turn at random — the famous, the middling, the obscure — up to 30 facts, split between the packs,
   under a 4,000-character cap. A pack with no popularity signal (a final) is in chronological order,
   so its thirds are eras. Research behind it: N to 1.5N facts for N questions; stratified sampling;
   padding hurts.

4. **One line per fact, the pack's own sentence filled by code**: `[F3] The 2010 World Cup final, at
   Soccer City, Johannesburg, was won by Spain, who beat Netherlands 1–0 after extra time.` under a
   heading naming the pack. Explicit qualifiers ("after extra time") because a bare "1–0" invites the
   model to say "in normal time". Written by code so the quote check matches word for word and the
   names and numbers are exactly the reviewed ones; a fact that can't be said in full in the language
   (a missing name) is left out, never written with a gap. Research behind it: compact, explicit
   records keep a model closest to the data, and a *wrong* fact in the material does far more harm
   than a missing one — which is why only reviewed packs are rendered.

5. **No usable article, enough facts: the facts are the material.** "Not found", a stub, "none of
   these", no article source for the language, a broad topic with too few articles — and the article
   sources being *down*: the packs are files beside the app, so a topic that reaches them is grounded
   (provider `factpacks`) instead of asking whether to write from memory. "Enough" is 8 facts
   (`MinFactsAlone`); below it the outcome is what it was. A question to the author (which language,
   which article) is still asked first — the facts are added after the answer.

6. **A third kind, `record`: named fields and a statement template**, fetched by a per-source adapter
   in the build script (`scripts/facts/sources/`). Record packs ground generation only; the fact-quiz
   builder has no styles for them, so the page doesn't offer them (`uses` says what a pack is for).
   The first non-Wikidata adapter is **openfootball** (CC0), because Wikidata's World Cup finals lack
   extra-time and penalty markers, relabel West Germany as Germany, and have no 2026 final.

ADR 0040 stands unchanged and is the reason this is safe: every fact a generation sees was in a
reviewed diff.

## Consequences

- **The football packs are the first of their kind**: World Cup finals (record, openfootball, English
  and Albanian) and the champions of the Premier League, La Liga, Serie A, the Bundesliga and Ligue 1
  (entity, Wikidata, English) — 22 + 400 facts. The league packs are also fact quizzes. Champions
  League finals and the Ballon d'Or were measured and deferred: both need hand-curated corrections
  (known-issues, "Fact sources").
- **A topic that reaches no pack is exactly as before**, byte for byte; `Ai:Source:FactPacks:Enabled`
  switches the whole thing off.
- **Grounding can no longer fail for a football topic when Wikipedia is down** — and the review says it
  was written from facts, naming and linking each pack (its query or dataset is the attribution).
- **The prompt grows by up to 4,000 characters** when a topic reaches packs. Fine on the current
  vendor; on a small per-minute token allowance, switch it off as `Broad` is.
- **No memory of which facts an author already drew.** Random tiers make repeats unlikely at 30 of 100+
  facts; a pack of 22 will repeat within a few quizzes. Same remedy as the broad-topic pool if it
  matters (known-issues).
- **Licences become a per-pack property** (`licence`, and the source registry in
  `docs/data/fact-sources.md`). Every pack today is CC0. A non-commercial source must not be added
  without its pack saying so, because the day the app charges it has to be dropped or licensed.
- **Topic phrases are a new thing to get wrong.** Too broad ("capitals") sends Europe's capitals to a
  quiz on South America; too narrow and the pack is never reached. The shipped packs' phrases are
  tested to reach their own pack; their *breadth* is a review judgement.
- Rejected: the model choosing packs (a call, a cost and a judgement for something a list does exactly
  at this size); embeddings (no scale to justify them); the model choosing facts (it gravitates to the
  famous ones); facts as JSON records in the prompt (no sentence for the quote check to match);
  querying sources at generation time (ADR 0040's reasons, unchanged); scraping video platforms
  (terms, lawsuits, blocking — see Context).
