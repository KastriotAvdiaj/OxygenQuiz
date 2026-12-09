# Fact sources — where fact packs may come from, and what each licence allows once the app charges

Every fact pack is built offline from one **source** by an adapter in
[`scripts/facts/sources/`](../../scripts/facts/sources/) and committed (ADR 0040). This doc is the
registry: which sources are in use, which were measured and are ready to use, which are usable
**only while the app is non-commercial**, which need an API key, and which were rejected. A new
source gets a row here before its first pack is committed.

> **Status: written 2026-12-09** with the football packs and fact grounding
> ([`../quiz/fact-grounding.md`](../quiz/fact-grounding.md), [ADR 0051](../adr/0051-fact-packs-ground-generation-and-code-picks-the-facts.md)).
> Licences were read from each provider's own terms on that day and are **not legal advice** — have
> the share-alike and non-commercial rows looked at by a lawyer before paid tiers launch.

## The rule for commercial use

**OxygenQuiz is non-commercial today, and paid tiers are planned.** A licence that forbids
commercial use (NC) is usable now and becomes unusable the day the app charges — and facts
already in a pack don't become clean because they were collected earlier. So:

- **Every pack carries its source's `licence`** (`FactPack.Licence`), and the review credits it.
- **Every pack shipped today is CC0 or public domain** — nothing to drop at launch.
- **An NC source may be added only with its licence in the pack file and a row below**, so the
  launch checklist can find every pack to drop or license. Known-issues has the reminder ("Fact
  sources").
- **Share-alike (SA) is compatible with charging** but gives up exclusivity: the facts and anything
  adapted from them must stay under the same licence and be credited. Bare facts are generally not
  copyrightable, and questions *written from* a fact weaken the SA hook more than copying a ready-made
  question does; EU database rights can still cover systematic extraction. Prefer CC0.

## In use

| Source | Adapter | Packs | Licence | Paid-safe | Key | Notes |
|---|---|---|---|---|---|---|
| **Wikidata** (query service) | `wikidata.mjs` | capitals-of-europe, peaks-of-albania, premier-league-champions, la-liga-champions, serie-a-champions, bundesliga-champions, ligue-1-champions | CC0 | Yes | No | Descriptive User-Agent required (403 without); 60 s per query, 60 s of query time a minute per agent+address, 429 + `Retry-After` past it. See "The endpoint is moving" |
| **openfootball** (github.com/openfootball) | `openfootball.mjs` | world-cup-finals | CC0 1.0 ("dedicated to the public domain … no restrictions whatsoever") | Yes | No | Raw files from raw.githubusercontent.com — the use its README shows. Repos auto-update weekly: set the pack's `dataset.ref` to a commit to make a rebuild byte-identical |

### Why both, for football (measured 2026-12-09)

- **World Cup finals come from openfootball**: every final 1930–2026 with `ft`/`et`/`p` scores and
  the names of the time. Wikidata's final items have the same winners but scores without extra time
  or penalties (2022 reads 3–3), "Germany" for West Germany, and no 2026 final.
- **League champions come from Wikidata** (season items, `P3450` league, `P1346` winner), with the
  build's gates doing the cleaning: a season with two winners is dropped — which catches the women's
  team Wikidata lists beside the 2025–26 Premier League and Ligue 1 champions — and the pack's
  `excludeItems` leaves out Serie A's two revoked titles (1926–27, 2004–05). openfootball results
  agreed with Wikidata's champion on all 23 league-seasons cross-checked.
- **Not built, and why** (known-issues, "Fact sources"):
  - *Champions League / European Cup finals*: Wikidata has all 70 to 2025 but adds shootout goals into
    some scores and not others (1984 reads 5–3), sums the 1974 replay, has one final's English label
    vandalised, and has no 2026 final. It needs a hand-written override table; openfootball has
    2011-12 onwards only, in a text format with no parser here.
  - *Ballon d'Or*: 14 of 61 award statements have no year, a women's win is filed under the men's
    award, and no statement records the club. A hand-curated list, checked against Wikidata, is the
    way.
  - *Kosovo Superliga, Kategoria Superiore*: no champion recorded after ~2018–2021.
  - *Clubs and players*: sitelinks are a poor fame filter (Albert Camus and Niels Bohr are
    "association football players"; Lithuanian clubs rank beside Arsenal), positions are partly wrong,
    `P54` mixes youth and senior teams. Packs need a curated list of ids.

## Ready to use (measured, not built)

| Category | Source | What it adds | Licence | Paid-safe | Key | Limits / access |
|---|---|---|---|---|---|---|
| Music | MusicBrainz **core data** | Discographies with first-release dates | CC0 (core); supplementary data (tags, ratings) CC BY-NC-SA — **keep to core** | Yes (core) | No | 1 request/s per address; full dumps |
| Music | Discogs monthly dumps | Releases, labels | CC0 | Yes | No (the API now wants a token) | Bulk files |
| Film & TV | TVmaze | Shows, seasons, episodes | CC BY-SA | Yes, with credit and SA | No | ≥ 20 calls / 10 s |
| Geography | Natural Earth | Countries, borders, rivers | Public domain | Yes | No | Bulk downloads |
| Geography | GeoNames | Places, populations | CC BY (commercial use allowed) | Yes, with credit | **Free username** | 10,000 credits/day; dumps |
| Science | JPL Small-Body Database | Asteroids, comets | US government work | Yes | No | — |
| Science | NASA Images / api.nasa.gov | Missions, imagery metadata | Mostly not copyrighted; check per item | Check per item | **api.nasa.gov key** (Images: none) | Limits unverified |
| Art | Art Institute of Chicago | Artworks, artists, dates | CC0 (except `description`, CC BY 4.0) | Yes | No | — |
| Art | The Met Open Access | Artworks | CC0 (`isPublicDomain` per object) | Yes | No | — |
| Art | Rijksmuseum (new data API) | Artworks | Mostly CC0/PD, some CC BY 4.0 | Yes, per record | No | — |
| Art | Europeana | Cultural heritage metadata | Metadata CC0 | Yes | **wskey** | — |
| History | Wikimedia feed "On this day" | Events by date, linked to Wikidata ids | Wikipedia text, CC BY-SA | Yes, with credit and SA | No | Rate-limited; use the ids, not the text |
| Books | Open Library | Works, authors, years | No new rights asserted | Effectively yes | No | Dumps |
| Trivia bank | Open Trivia DB | Ready-made questions | CC BY-SA 4.0 | Yes, with credit and SA | No | 1 request / 5 s |

**Wikidata already covers** capitals, populations, borders, the elements, film basics (director,
year, awards), authors and first-publication years, battles and treaties, and Olympic hosts — a second
source there is a cross-check, not new facts.

## Non-commercial only — usable now, dropped or licensed at launch

| Source | What | Licence | At launch |
|---|---|---|---|
| Jolpica F1 (Ergast's successor) | F1 seasons, races, standings | CC BY-NC-SA 4.0; commercial use by permission (admin@jolpi.ca) | Ask, or a thinner Wikidata F1 pack |
| Jeff Sackmann's tennis data | ATP/WTA matches | CC BY-NC-SA 4.0 | Drop, or a Wikidata pack |
| football-data.org (free tier) | Fixtures, tables | Personal/non-commercial on the free tier | Paid plan (from ~€12/month) |
| TMDB | Films, casts | Free for non-commercial; commercial needs a licence | Commercial licence |
| OMDb | Films | CC BY-NC 4.0 | Drop |
| The Trivia API | Ready-made questions | CC BY-NC 4.0; commercial by subscription | Subscription |
| Last.fm | Listening data | Small non-commercial projects; commercial needs consent | Avoid |

## Rejected

- **Scraping TikTok and YouTube** (2026-12-09). Both platforms' terms forbid automated access and
  downloading; YouTube's official API gives captions only to a video's owner; TikTok's Research API
  excludes commercial users. A server fetching from them is the conduct alleged in more than twenty
  2026 US anti-circumvention suits (*Ace Cam v. Runway*, S.D.N.Y. 2026-10-30, let such a claim
  proceed), and a VPS's address is blocked regardless. `changh95/video-scraper`, the repo that
  prompted it, is a 75-line yt-dlp wrapper with no licence. The content worth having — what people
  are curious about — is reachable legitimately through the sources above.
- **football-data.co.uk** — free CSVs, no licence, stated to be "for the purposes of league match
  prediction only".
- **REST Countries** — v3.1 deprecated; v5 needs a key, allows 1,000 requests a month, licence unclear;
  Natural Earth, GeoNames and Wikidata cover the same facts.

## Keys to get, when a pack needs them

None for the packs shipped today. When a pack from the list above is built:

| Key | Where | For |
|---|---|---|
| GeoNames username (enable web services after signing up) | geonames.org/login | Geography packs from GeoNames |
| NASA API key | api.nasa.gov | api.nasa.gov endpoints (NASA Images and JPL need none) |
| Europeana wskey | europeana.eu → "API key" registration | Europeana packs |
| Discogs token | discogs.com/settings/developers | Only the API; the CC0 dumps need nothing |
| TMDB API key | themoviedb.org → account settings → API | Only while non-commercial — see above |

A key is used by the build script on the machine that builds a pack, never by the app: read it from an
environment variable in the adapter, never commit it.

## The endpoint is moving

The Wikidata Query Service is moving from Blazegraph to QLever. The new endpoint,
`query-next.wikidata.org`, opened on 2026-11-23; the old one may degrade from February 2027 and is due
to be retired around 2027-06-30. The build script defaults to the new one
(`FACTS_WDQS_ENDPOINT` overrides it), and every shipped pack's query returned the same rows on both on
2026-12-09. The new backend has no `wikibase:mwapi` — don't use it in a pack's query — and promises
"standardized authentication and rate limiting" without numbers yet: a token may be needed later in
2027.

## Adding a source

1. **Read its terms** and add a row above: licence, paid-safe or not, key, limits.
2. **Write the adapter** `scripts/facts/sources/<name>.mjs` exporting `build(pack, log)`, returning facts
   in the shape `FactPack.cs` reads. Drop what it can't vouch for and say so in the log — never guess.
   Register it in `build.mjs`'s `ADAPTERS` and add the name to `FactSources` in `FactPack.cs`.
3. **Prefer a cross-check**: a second source agreeing (or a gate that fails the build on disagreement)
   is what makes a pack trustworthy. Wrong facts in a model's material do far more harm than missing
   ones.
4. A key, if any, comes from an environment variable, and the adapter says which when it is missing.
