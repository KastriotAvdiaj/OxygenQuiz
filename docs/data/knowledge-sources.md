# Knowledge sources — where generation can read facts from, and what each licence allows once the app charges

AI generation is grounded on fetched text ([`../quiz/ai-quiz-generation-flow.md`](../quiz/ai-quiz-generation-flow.md)
§2e–2f, [`../quiz/table-facts.md`](../quiz/table-facts.md)). This is the registry of sources that
were measured for it: **in use**, **usable on demand for any topic**, **usable for one domain**,
**web search** for what encyclopedias miss, **non-commercial only**, and **rejected** — each with
its licence, whether it survives paid tiers, and whether it needs a key. A source gets a row here
before code reads it.

> **Status: written 2026-12-10** from research run that day and on 2026-12-09 (licences read from each
> provider's own terms, requests actually sent). **Not legal advice** — have the share-alike and
> non-commercial rows reviewed before paid tiers launch.

## The rule for commercial use

**The app is non-commercial today; paid tiers are planned.** A non-commercial (NC) licence is usable
now and unusable the day the app charges — and nothing fetched under it becomes clean because it was
fetched earlier. So: prefer CC0 and public domain; CC BY needs a visible credit; CC BY-SA (Wikipedia)
needs credit and keeps derived material share-alike — compatible with charging, but not exclusive.
Questions *written from* facts carry far less of the source than copied text (facts aren't
copyrightable); EU database rights can still cover systematic extraction. No NC source is in use.

## In use

| Source | Used for | Licence | Paid-safe | Key | Limits |
|---|---|---|---|---|---|
| **Wikipedia** (en, sq, es, fr) | Article text (§2e), broad topics (§2f), **list tables** ([`table-facts.md`](../quiz/table-facts.md)) | CC BY-SA 4.0 — credit and link (the review does) | Yes | No | **Per-minute limits since 2026**: 10/min with no identifying User-Agent, **200/min with a contact in it** (ours has one), more when authenticated (OAuth 2); ≤ 3 concurrent; honour `Retry-After`. Wikimedia's stated aim is to cut unidentified automated and "high-volume commercial" traffic |
| **Wikidata** (entity API) | Facts under an article (§2e) | CC0 | Yes | No | Same Wikimedia limits |
| **Wikidata Query Service** | Fact packs, built offline ([`../quiz/fact-quizzes.md`](../quiz/fact-quizzes.md)) | CC0 | Yes | No | 60 s per query; moving to `query-next.wikidata.org` (QLever), old endpoint retired ~2027-06-30, no `wikibase:mwapi` on the new one |
| **Microsoft Learn** (MCP) | Article text for technical topics (ADR 0039) | Learn's terms | As used today | No | — |

**Wikimedia Enterprise** has a free tier (50,000 on-demand requests a month, no card) pitched for AI
grounding, but it fetches articles by title and can't search — worth it only if the public API's limits
bite.

## Usable on demand, for any topic

| Source | What it adds | Licence | Paid-safe | Key | Notes |
|---|---|---|---|---|---|
| **Wikidata SPARQL, per topic** | A complete set in one query (every holder of "Roman emperor", `P39=Q842606`) | CC0 | Yes | No | Needs the right property and class per topic — a planner problem, not a lookup. The next addition for topics with no list article |
| Simple English Wikipedia | Shorter, plainer articles | CC BY-SA | Yes | No | Same API |
| Wiktionary, Wikiquote, Wikivoyage, Wikisource | Words, quotations, places, source texts | CC BY-SA | Yes | No | Narrow; Wikisource for Albanian literature (wanted 2026-11-07) |
| DBpedia (Lookup, SPARQL) | Wikipedia infoboxes as data | CC BY-SA | Yes | No | Alive, weaker than Wikidata (a Pixar studio query came back empty) |
| New World Encyclopedia | Edited Wikipedia-derived articles | CC BY-SA 3.0 | Yes | No | Small |

## Usable for one domain

| Domain | Source | Licence | Paid-safe | Key |
|---|---|---|---|---|
| Football | openfootball (results, finals) | CC0 | Yes | No |
| Music | MusicBrainz **core** (discographies) — supplementary data is CC BY-NC-SA | CC0 | Yes (core) | No; 1 req/s |
| Music | Discogs monthly dumps | CC0 | Yes | No (the API wants a token) |
| TV | TVmaze | CC BY-SA | Yes | No |
| Geography | Natural Earth; GeoNames | PD; CC BY | Yes | GeoNames: free username |
| Statistics | World Bank API; Our World in Data | CC BY 4.0 | Yes | No |
| Science | JPL Small-Body DB; NASA Images; api.nasa.gov | US government | Mostly | api.nasa.gov only |
| Scholarly | OpenAlex (credit budget since 2026: $1/day free with a key) | CC0 | Yes | Free key |
| Art & museums | Art Institute of Chicago, The Met, Smithsonian Open Access (api.data.gov key), Rijksmuseum | CC0 (AIC descriptions CC BY) | Yes | Smithsonian only |
| Cultural heritage | Europeana, Internet Archive | Per item (CC0 to CC BY-NC-SA) | Per item | Europeana: wskey |
| History | Wikimedia "On this day" feed | CC BY-SA | Yes | No |
| Books | Open Library | No new rights asserted | Yes | No |
| Trivia | Open Trivia DB (ready-made questions) | CC BY-SA 4.0 | Yes | No; 1 req / 5 s |

## Web search — for topics no encyclopedia covers

Not built. If it is: call a search API directly (not OpenRouter's `:online`, whose page text comes back
only "when available", so quotes can't be checked), only after Wikipedia fails, 3–5 results, full text
for the top 1–2, cached by topic where the terms allow, capped per user. At ~1,000 searches a month that
is ~$5–8, inside most providers' monthly free credit.

| API | Returns | Price / 1,000 | Free | Storing results | Notes |
|---|---|---|---|---|---|
| **Exa** | Results + page text | $4–7 (+$1 / 1,000 pages of text) | $10 credit a month | Terms unverified | Best fit: text included |
| **Brave Search** | Snippets | $5 | $5 credit a month (no free plan since Feb 2026) | **Forbidden** beyond transient use | AI inference rights included; page still has to be fetched |
| **Mojeek** | Snippets | £2–3 | — | Business tier: indefinitely | AI use on all plans; own index |
| Tavily | Results; extract 1 credit / 5 pages | ~$8 | 1,000 credits a month | Unverified | |
| Kagi | Results, "extra snippets"; Extract $4 / 1,000 | $12 | — | | |
| Serper | Google results and snippets | $1 → $0.30 | 2,500 once | | Scrapes Google; Google sued SerpApi in Dec 2025 |
| Jina Reader | A URL as text | — | 20/min keyless, 500/min with key | | A fetcher, not a search |
| ~~Google Custom Search JSON~~ | | | | | Closed to new customers 2026-01-20, shut down 2027-01-01 |
| ~~Bing Search API~~ | | | | | Retired 2025-08-11; "Grounding with Bing" is $35 / 1,000 inside Azure only, no raw text |

Arbitrary web pages carry **no licence**: writing new questions from their facts is low-risk, but keep
quotes short, link the page, and respect `robots.txt` and "no AI" signals (EU text-and-data-mining
opt-outs, DSM Art. 4). No court has ruled on grounding use yet (CJEU C-250/25 pending). No provider
restricts Kosovo as far as found; some sign-up forms may lack Kosovo (XK) — test with the real card.

## Non-commercial only — usable now, dropped or licensed at launch

| Source | Licence | At launch |
|---|---|---|
| Jolpica F1 | CC BY-NC-SA 4.0; commercial by permission | Ask, or Wikidata |
| Jeff Sackmann's tennis data | CC BY-NC-SA 4.0 | Wikidata |
| football-data.org free tier | Personal / non-commercial | Paid plan |
| TMDB | Free for non-commercial; commercial licence | Licence |
| OMDb; The Trivia API | CC BY-NC 4.0 | Drop / subscription |
| Last.fm | Small non-commercial projects | Avoid |
| Semantic Scholar | Some data CC BY-NC; no resale | Avoid |
| Stack Exchange | Commercial / AI use restricted since 2024 | Avoid |
| LibreTexts | Often non-commercial | Per book |

## Rejected

- **Scraping TikTok and YouTube** (2026-12-09). Both platforms' terms forbid automated access and
  downloading; YouTube's API gives captions only to a video's owner; TikTok's Research API excludes
  commercial users. Server-side fetching is the conduct alleged in 20+ 2026 US anti-circumvention suits
  (*Ace Cam v. Runway*, S.D.N.Y. 2026-10-30, let one proceed), and a VPS address is blocked anyway.
  `changh95/video-scraper`, which prompted it, is a 75-line yt-dlp wrapper with no licence.
- **Stored fact packs as the main route** (2026-12-09/10) — accurate but only for topics prepared in
  advance; replaced by reading lists at generation time (ADR 0051).
- **football-data.co.uk** — no licence, "for the purposes of league match prediction only".
- **REST Countries** — v3.1 deprecated; v5 needs a key, 1,000 requests a month, licence unclear.
- **Khan Academy API** — gone (HTTP 410). **data.gov CKAN search** — 404.

## Keys, when a source needs one

Nothing in use needs a key. Free registrations, for when a source above is built:

| Key | Where |
|---|---|
| Exa (web search) | exa.ai → dashboard → API keys |
| Brave Search (web search) | api-dashboard.search.brave.com |
| Mojeek (web search) | mojeek.com/services/search/web-search-api |
| OpenAlex | openalex.org (free key) |
| Smithsonian / NASA | api.data.gov/signup · api.nasa.gov |
| GeoNames | geonames.org/login (then enable web services) |
| Europeana | europeana.eu → API key registration |
| Wikimedia (only if the 200/min limit bites) | api.wikimedia.org → personal API token (OAuth 2) |

A key goes in configuration (user-secrets / environment), never in the repository.
