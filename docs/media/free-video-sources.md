# Free video sources — Pexels, Pixabay, NASA and Wikimedia Commons

Where a Video question's clip can come from when the author didn't film it: four libraries that let
anyone use their videos, commercially included, and change them — which a cut is. The author
searches them from the video editor (**Find a free video**), picks one, and the server imports it as
the question's source. From then on the cut, the handles and the question are the same as for an
upload ([`video-cuts.md`](video-cuts.md)). Why it's imported and never played from the library's
own servers: [ADR 0054](../adr/0054-video-questions-are-general-and-free-videos-are-imported.md).

> **Status: implemented (2026-12-15).** Admins, SuperAdmins and Teachers, like the rest of the type.
> Pexels and Pixabay each need an API key (`Media:Stock:PexelsApiKey`, `Media:Stock:PixabayApiKey`);
> without one that library is left out of the switch. NASA and Commons need none. Only NASA was
> exercised against the live API; see [`known-issues.md`](../deployment/known-issues.md), "Free videos".

**We credit every clip, whether its licence asks or not.** Two of the four don't require it. We do it
anyway: it costs one line, it's what the libraries ask of an app in their API terms, it tells
players where the footage is from, and a credit is the first thing a rights holder looks for if a
clip was uploaded to a library by someone who didn't own it (§4).

---

## 1. At a glance

| | Pexels | Pixabay | NASA | Wikimedia Commons |
|---|---|---|---|---|
| Licence | Pexels License | Pixabay Content License | Public domain in the US (works of the US government) | Per file: public domain, CC0, CC BY, CC BY-SA |
| Commercial use | Yes | Yes | Yes, without implying endorsement | Yes |
| Modify (cut) | Yes | Yes | Yes | Yes; CC BY-SA cuts stay CC BY-SA |
| Credit required by licence | No | No | No (NASA asks to be acknowledged) | **Yes** for CC BY / BY-SA: author, licence, link |
| Credit asked by API terms | Link to Pexels; credit the creator "when possible" | Show where results come from | — (no API terms) | — |
| **We credit** | Always | Always | Always | Always |
| Credit line | `Video: Jane Doe / Pexels` | `Video: Coverr / Pixabay` | `Video: NASA` or `Video: NASA/Bill Ingalls` | `Jane Doe · CC BY-SA 4.0 · Wikimedia Commons` |
| Key | `PexelsApiKey` | `PixabayApiKey` | none | none |
| Rate limit | 200/hour, 20,000/month, per key | 100 per 60 s, per key | not published | polite use; 429 when busy |
| Our search cache | `SearchCacheMinutes` (60) | **24 hours** (their terms) | `SearchCacheMinutes` | `SearchCacheMinutes` |
| Downloads from | `videos.pexels.com` | `cdn.pixabay.com` | `images-assets.nasa.gov` | `upload.wikimedia.org` (`/transcoded/`) |
| Code | `PexelsVideoProvider` | `PixabayVideoProvider` | `NasaVideoProvider` | `WikimediaVideoProvider` |

All four are in [`Services/Media/Stock/Video/`](../../OxygenBackend/QuizAPI/Services/Media/Stock/Video/),
behind `IStockVideoProvider`, and are run by `StockVideoService`. The editor lists them in this
order: Pexels and Pixabay (everyday footage), NASA (space and science), Commons (everything else,
often lower quality).

Licence terms change. Re-read each source's terms (linked in §2) before relying on this table for
something new; the date at the top of this doc is when it was last checked.

## 2. Each source

### 2.1 Pexels

- **Licence** ([pexels.com/license](https://www.pexels.com/license/)): free to use, commercially too,
  and to modify; no attribution required. Not allowed: selling unaltered copies, implying that
  people shown endorse a product, showing identifiable people in an offensive way, and rebuilding
  Pexels itself (a stock-video site) from its content. A quiz question built on a cut does none of
  these.
- **API terms** ([pexels.com/api/documentation](https://www.pexels.com/api/documentation/)): show a
  prominent link to Pexels and credit the creator when possible ("Video by … on Pexels", linked).
  We do both: the dialog's footer links to Pexels while Pexels is chosen, the grid names the
  creator, and the question carries the credit line linked to the video's Pexels page.
- **Limits**: 200 requests an hour and 20,000 a month for the key — the whole site shares it, with
  the image picker. Searches are cached per (source, query, page); the search endpoint has its own
  per-account limit (`media-search`). Pexels raises the limit on request, with a demo.
- **API**: `GET /v1/videos/search`, `GET /v1/videos/videos/{id}`. Each video lists `video_files`
  with width, height and file type; we keep MP4s only. Thumbnails are on `images.pexels.com`.
- **Title**: Pexels returns none — it's read from the page URL's slug (`/video/waves-on-a-beach-857195/`).

### 2.2 Pixabay

- **Licence** ([pixabay.com/service/license-summary](https://pixabay.com/service/license-summary/)):
  free to use, commercially too, and to modify; no attribution required. Not allowed: selling or
  distributing the content on its own (unaltered, or as stock), using identifiable people,
  trademarks or brands in a misleading or offensive way. A cut inside a quiz question is a use, not
  a redistribution.
- **API terms** ([pixabay.com/api/docs](https://pixabay.com/api/docs/)):
  - Show users where the results come from whenever they're shown — the switch says *Pixabay*,
    each result says it, and the footer links to Pixabay.
  - **Cache requests for 24 hours.** Pixabay's search cache is 24 hours whatever
    `SearchCacheMinutes` says (`PixabayVideoProvider.SearchCacheMinutes`).
  - No permanent hotlinking. Videos may be embedded, but Pixabay recommends storing them — we
    store them; only the editor's preview plays from Pixabay (§3).
  - No mass downloads or automated queries: we download one video, when an author chooses it.
- **A User-Agent is required in practice**: without one, Cloudflare in front of the API answers 429
  *Rate limit exceeded* (plain text, no `X-RateLimit-*` headers) from the second request on, whatever
  the key has left. `PixabayVideoProvider.Configure` sends one, for images too (2027-01-02).
- **Limits**: 100 requests per 60 seconds for the key; 429 beyond it. Every answer carries
  `X-RateLimit-Limit`, `-Remaining` and `-Reset` (seconds until the window resets); on a 429 the
  author is told *Pixabay is busy — try again in about 42 seconds*, and any failure is logged with
  Pixabay's own text and those three headers (`PixabayVideoProvider`, since 2026-12-20) — so the
  log tells a spent limit from a refused key.
- **API**: `GET https://pixabay.com/api/videos/?key=…&q=…&safesearch=true`, and `&id=` for one
  video. **`safesearch=true` always** — the site is used in schools. Renditions: `large` (often
  4K, sometimes missing), `medium` (1080p), `small` (720p), `tiny` (540p).
- **Quirk**: an unknown id answers 400, not 404; it's read as "not found".

### 2.3 NASA

- **Status** ([NASA images and media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)):
  NASA's own footage is generally not copyrighted in the US, as a work of the US government. NASA
  asks to be acknowledged as the source, which the credit does.
- **What isn't free**:
  - **Partner and third-party footage.** Some items in the library are credited to someone else (a
    contractor, a launch company, a university, a news agency) and keep their copyright. We accept a
    NASA video only when **every** credit on it is NASA's or empty (`NasaVideoProvider.IsNasaCredit`
    — "NASA", "NASA/Bill Ingalls", "NASA's Goddard Space Flight Center", "NASA/JPL-Caltech"; not
    "Rocket Lab", not "SpaceX"). Search hides the others; import checks again against the file's
    own metadata (`metadata.json`: `XMP:Credit`, `AVAIL:Creator`, …), so an item whose search
    record looks clean but whose file says otherwise is still refused.
  - **Endorsement.** Nothing may imply NASA endorses the site, a quiz or a product. A credit line is
    not an endorsement; a quiz titled as if NASA made it would be — moderation's job, not this code's.
  - **The insignia** (the "meatball", the "worm", the seal) are protected trademarks. Footage that
    shows them in passing is fine; using them as our branding is not.
  - **Identifiable astronauts and employees**: their likeness may not be used to promote a
    product. An educational question about what they are doing is not promotion.
- **Outside the US**: "not copyrighted" is US law. Other countries may treat a government's works
  differently. NASA's media is used worldwide on this basis and NASA doesn't assert copyright
  abroad, so we treat it as free, with the credit; noted as a residual risk in known issues.
- **API**: `https://images-api.nasa.gov/search?q=…&media_type=video` (no key, no published rate
  limit), the item's file list at `/asset/{nasa_id}`, and `metadata.json` for its credit and
  duration. Files are on `images-assets.nasa.gov`.
- **Renditions**: `~orig` (huge), `~large`, `~medium` (usually 720p, ~15 MB for 30 s), `~small`
  (~7 MB), `~mobile`, `~preview`. We download `~medium`, or `~small` when the video is longer than
  five minutes; the editor previews `~small`.
- **Quirks**: ids can contain spaces (`KSC-20230310 Artemis II`); search results carry no duration,
  so the grid shows none and the length check happens at import, before any download.

### 2.4 Wikimedia Commons

- **Licence**: each file has its own. We accept the same four as for images — public domain, CC0,
  CC BY, CC BY-SA (`WikimediaProvider.IsAllowedLicense`) — and leave out non-commercial,
  no-derivatives, fair use and anything unrecognised.
- **Credit is required by law** for CC BY and CC BY-SA: the author, the licence (linked) and the
  source. The credit line has all three and links to the file's Commons page, which names them in
  full.
- **Share-alike**: a cut of a CC BY-SA video is an adaptation and stays CC BY-SA. The credit names
  the licence, so anyone may reuse our cut under it. It doesn't reach the rest of the quiz — a quiz
  is a collection, not an adaptation of the clip.
- **API**: the MediaWiki API (`generator=search` with `filetype:video`, and `prop=videoinfo` with
  `extmetadata` and `derivatives`). We download only Commons' own transcodes
  (`upload.wikimedia.org/…/transcoded/…`), never the original upload, which can be any size and
  codec — and only the transcodes **a browser can play**: WebM (VP9, VP8, AV1) and H.264 MP4
  (`WikimediaVideoProvider.PlaysInBrowsers`). Commons also lists MPEG-4 Part 2 in QuickTime
  (`.mpeg4.mov`, `codecs="mp4v"`), Ogg Theora, audio-only files and HLS/DASH playlists (`.m3u8`,
  `.mpd`). Until 2026-12-17 the editor previewed a `.mov` (sound over a black frame) and could
  download a `.mpd` playlist instead of a video, which failed the import.
- **Rate limit**: none published for reads, but Commons answers 429 to busy clients; our requests
  send a descriptive `User-Agent`, as Wikimedia's policy asks. A 429 reaches the author as "isn't
  answering right now".

## 3. How a free video becomes a question's video

```
 editor                              API (StockVideoService)                        storage
 ──────                              ───────────────────────                        ───────
 Find a free video → search ───────▶ GET /media/video-stock/search?provider=&q=&page=
                                     cached; thumbnails off the library's hosts dropped;
                                     clips over 10 min dropped
 pick one ─────────────────────────▶ POST /media/video-stock/import { provider, id }
                                     ask the library about that id again (licence, credit,
                                     renditions) → pick the rendition → download it from the
                                     library's declared hosts, redirects by hand, ≤ 200 MB
                                     → VideoCutService.ImportSourceAsync ─────────────▶ incoming/…
                                     ffprobe: a video, ≤ 10 min → MediaAsset(Kind=Video,
                                     Source=Pexels|Pixabay|Nasa|Wikimedia, credit)
 ◀── { source, previewUrl, credit }
 preview plays from previewUrl (the library's own server)
 handles → POST /media/video-cuts ─▶ as for an upload, minus the rights box → three parts, each
                                     carrying the source's credit → the question's MediaCredit
```

- **By provider and id, never a URL.** The client can't make the server fetch an address or claim
  a licence; the server asks the library itself. ADR 0035's rule for images, applied to video.
- **The rendition**: the smallest MP4 whose short edge is at least 720 px, else the largest there is
  (`VideoRendition.Pick`). The cut is 720p, so anything bigger is downloaded only to be scaled down.
  The editor's preview is the smallest at least 360 px (`PickPreview`).
- **Waiting limit**: up to **10** imported videos not yet in a saved question
  (`Media:Video:MaxWaitingImports`), counted apart from the 3 uploads (`MaxWaitingSources`).
  Picking a video imports it, so browsing fills this; past it the author is told *You have 10 free
  videos waiting…* Abandoned picks clear after a day, like uploads.
- **Length**: up to **10 minutes** (`Media:Stock:MaxImportedVideoSeconds`, 600), against 3 for an
  upload — a long NASA or Commons video often holds the 25 seconds an author wants. The 200 MB cap
  still applies (`Media:Video:MaxSourceBytes`); the download has its own timeout
  (`Media:Stock:VideoDownloadTimeoutSeconds`, 180).
- **No rights box.** The box (ADR 0053) is the author's word for *their* file. A library video's
  licence is on record instead: `MediaAsset.Source` and its credit fields.
  `VideoCutService.RequestCutAsync` asks for `rightsConfirmed` only when the source is an upload.
- **Shared once.** Sources are deduplicated by content hash, so the second author who picks the same
  video gets the same source, and may cut it — a library source belongs to no one in particular.
  An uploaded source still belongs to its uploader alone.
- **The credit reaches every screen.** The cut runner copies the source's credit onto the lead-up,
  the reveal and the stop frame, and attaching the cut sets the question's `MediaCredit` and
  `MediaCreditUrl` from the lead-up. The player shows it behind an ⓘ in the corner opposite the
  volume; the results review shows it under the clip; the editor shows it under the preview.
- **Swept like an upload.** The source goes after 24 hours whether or not it was cut
  ([`video-cuts.md`](video-cuts.md) §6); the parts live as long as a question uses them.

### Why not play from the library's servers

It's the first thing one would try, and it doesn't work for this type:

1. **It gives the answer away.** The question's whole design is that the browser doesn't have the
   reveal until the answer is in ([`what-happens-next-questions.md`](../quiz/what-happens-next-questions.md)
   §5). The library's file is the whole video, reveal included, at a public URL.
2. **It can't be cut.** Start, stop and end would be seeks in a long file; the stop is only as
   exact as a polling loop, and a slow connection shows the wrong frame.
3. **It can vanish or change.** A library removes a video, renames a file, or rate-limits the
   site — and the quiz breaks in front of a class. Pixabay's terms forbid permanent hotlinking for
   this reason.
4. **Every play would count against our limits** and send each player's address to the library.

The editor's preview is the one exception: the author is choosing a clip and must see it before
it's cut, and our cut doesn't exist yet. Players never load a library URL.

### In the dialog

- **Suggestions first.** Before anything is typed, each library shows one topic from
  `SUGGESTED_TOPICS` (`free-video-topics.ts`) — twelve per library, the type's subjects and that
  library's strengths — drawn at random each time the dialog opens (the editor remounts it with a
  new `key`). *Something else* draws another. They are ordinary searches, so they're cached and
  count against the same limits.
- **Search is never disabled.** Pressed empty, it goes back to the suggestions and says *Type
  what you're looking for — or pick one of these*.
- **A library that doesn't answer** gets the results' place, not a toast: *Pexels isn't available
  right now* (503, our `ServiceUnavailableException`), the server's own sentence, *It's usually
  back within minutes*, **Try again**, and **Search NASA instead** for each other library. A 429
  from our own `media-search` limit says *Too many searches for now*. A failed *More results*
  keeps the results and offers Try again under them. Nothing else in the editor is affected.
- **An import that fails** (the library refused the download, the clip is too long) is said in the
  editor where the video would be, as an upload's failure is.

## 4. If a library video turns out not to be free

Libraries are uploaded to by their users, and a video can be there without its owner's consent. The
takedown channel ([`copyright.md`](copyright.md)) covers it like any other media: a notice names the
question, a moderator removes the cut, the source's hash is tombstoned. The credit is what lets the
author, the moderator and the claimant see at once where it came from, and the library is told too
(Pexels and Pixabay both have report forms). The author shouldn't be blamed for the library's mistake,
but today such a removal still counts towards the repeat-infringer rule like any other (known
issue, "Free videos").

## 5. Not included, and why

| Source | Why not (2026-12-15) |
|---|---|
| **DVIDS** (US military) | Public domain, high quality, but no public search API; an author can download from the site and upload with the rights box. |
| **National Park Service** | Same: public-domain B-roll with no API. |
| **Coverr, Mixkit, Videvo** | Free, but their licences or API access are narrower (attribution-only tiers, "no redistribution in apps", or no API). Pixabay already carries much of Coverr's footage. |
| **YouTube (Creative Commons filter)** | No download through the API, and YouTube's terms forbid it — so it would be embedding, which the type can't use (ADR 0054). |
| **Internet Archive** | Licences are whatever the uploader typed; too many items mislabelled to accept automatically. |

## 6. Configuration

| Setting | Default | |
|---|---|---|
| `Media:Stock:PexelsApiKey` | empty | Pexels images *and* video; empty leaves Pexels out |
| `Media:Stock:PixabayApiKey` | empty | Pixabay video and images; empty leaves Pixabay out of both |
| `Media:Stock:SearchCacheMinutes` | 60 | Pixabay is never below 24 h |
| `Media:Stock:MaxImportedVideoSeconds` | 600 | Longest free video that can be imported |
| `Media:Stock:VideoDownloadTimeoutSeconds` | 180 | One import's download |

Environment form and where to get the keys: [`../deployment/configuration.md`](../deployment/configuration.md).

## 7. Tests

`QuizAPI.Tests/Media/StockVideoTests.cs` (backend: each provider against canned API answers, the
host and redirect rules, the NASA credit rule, the length limits, the credit reaching the question,
shared library sources) and `src/features/what-happens-next/__tests__/free-video.test.tsx`
(frontend: finding, importing and crediting a free video; the suggestions; the unavailable state). Rows in
[`../development/testing.md`](../development/testing.md).
