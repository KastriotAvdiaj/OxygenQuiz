# Video cuts — the video behind a Video question

How a Video question gets its video: the author uploads a **source video** — or picks a free one,
which the server imports as the source ([`free-video-sources.md`](free-video-sources.md)) — chooses
where it starts, stops and ends, and the server cuts it with ffmpeg into three ordinary media
assets — the **lead-up**, the **reveal** and the **stop frame**. The question type itself is
[`../quiz/what-happens-next-questions.md`](../quiz/what-happens-next-questions.md); the rest of the
media pipeline (images, audio, quotas, the sweep) is [`media-pipeline.md`](media-pipeline.md),
which this extends rather than replaces.

> **Status: implemented (2026-11-29).** Admins, SuperAdmins and Teachers only
> (`RoleRules.VideoQuestionRoles`). `POST /api/media` still refuses video: a video is only ever a
> cut's part, never loose question media.

**The author confirms they may use the video** before uploading it: the editor's drop zone stays
disabled until *I filmed this video, or I have the right to use it* is ticked, and both
`POST /media/video-sources` and `POST /media/video-cuts` refuse a request without
`rightsConfirmed: true`. The cut keeps when (`RightsConfirmedAt`) and the source's hash
(`SourceContentHash`), so a takedown can block the file after the source is swept. A moderator's
*Remove media* on any part takes the whole cut. Both: [`copyright.md`](copyright.md),
[ADR 0053](../adr/0053-uploaders-answer-for-their-media-and-notices-are-acted-on.md). A **free
video** needs no confirmation — its licence is on record — and its credit is copied onto every part
and onto the question ([ADR 0054](../adr/0054-video-questions-are-general-and-free-videos-are-imported.md)).

---

## 1. The shape of it

```
 editor                                   API                                      storage
 ──────                                   ───                                      ───────
 tick "I filmed this / may use it"
 choose a file (plays from disk)
   POST /media/video-sources ───────────▶ rights? size ≤ 200 MB? ≤ 3 waiting? ─▶ signed PUT URL (R2)
   PUT the bytes ─────────────────────────────────────────────────────▶ incoming/{user}/{upload}
   POST …/{upload}/complete ────────────▶ ffprobe: a video, ≤ 3 min? → MediaAsset (Kind=Video, no URL)
 set start / stop / end, preview
   POST /media/video-cuts ──────────────▶ rights? times valid? → VideoCut(Processing) → in-process queue
                                          worker: download → ffmpeg ×3 → lead-up, reveal, stop frame
   GET /media/video-cuts/{id} (polled) ◀─ Ready / Failed                    videos/{sha256}.mp4 …
 save the question { videoCutId } ──────▶ MediaAttachmentService.ApplyVideoCutAsync
                                          Ready: attach + charge once · Processing: save it waiting
 (hourly)                                 MediaSweeper: source after 24 h, abandoned cuts, unused parts
```

Code: [`VideoCutService`](../../OxygenBackend/QuizAPI/Services/Media/VideoCutService.cs) (the author's
side), [`VideoCutRunner` / `VideoCutWorker`](../../OxygenBackend/QuizAPI/Services/Media/VideoCutRunner.cs)
(the cutting), [`FfmpegVideoTools`](../../OxygenBackend/QuizAPI/Services/Media/VideoTools.cs) (ffmpeg),
[`VideoCutsController`](../../OxygenBackend/QuizAPI/Controllers/Media/VideoCutsController.cs) (HTTP),
[`VideoCut`](../../OxygenBackend/QuizAPI/Models/Media/VideoCut.cs) (the row).

### Why uploaded, not embedded from YouTube

Embedding was the first option weighed (2026-11-29) and set aside. Many of these videos aren't on
YouTube at all, or aren't findable there — authors have them saved on their own devices. And an
embed can't do what the question needs: it can't hide the video's title (which can give the answer
away), it stops only as precisely as a polling loop (100–250 ms), it can't withhold the reveal (the
whole video is one player the browser already has), and some videos refuse embedding, which would
show up as broken questions. Uploading costs storage and an ffmpeg dependency; the limits below keep
both small.

## 2. Limits

`Media:Video` ([`MediaOptions.cs`](../../OxygenBackend/QuizAPI/Services/Media/MediaOptions.cs),
`VideoOptions`); the editor mirrors them in `src/features/what-happens-next/cut-rules.ts`.

| Setting | Default | |
|---|---|---|
| `MaxSourceBytes` | 200 MB | the upload; checked when asked for and again once it has arrived |
| `MaxSourceSeconds` | 180 | the upload's length, by ffprobe. A free video may be up to `Media:Stock:MaxImportedVideoSeconds` (600) — [`free-video-sources.md`](free-video-sources.md) §3 |
| `MaxCutMs` | 25,000 | start → reveal end — the product rule, and what storage costs |
| `MinPartMs` | 1,000 | the shortest lead-up and the shortest reveal |
| `MaxShortEdge` | 720 | the stored parts' short side; never upscaled |
| `MaxWaitingSources` | 3 | uploaded sources one account holds that no saved question uses yet |
| `MaxWaitingImports` | 10 | the same for free-video imports, counted separately — picking one imports it ([`free-video-sources.md`](free-video-sources.md) §3) |
| `DirectUploadMinutes` | 30 | how long a signed upload URL lasts |
| `MaxConcurrentCuts` | 1 | ffmpeg takes every core it gets; one at a time keeps the small VPS answering play requests |
| `CutTimeoutSeconds` | 180 | a cut that runs longer is killed and fails |
| `FfmpegPath`, `FfprobePath` | `ffmpeg`, `ffprobe` | on PATH in the API image |

**Why three waiting sources, on top of the 50 unsaved uploads every account may hold:** that cap
counts files, not bytes — fifty 200 MB sources would be 10 GB parked by one account, the whole of
R2's free tier. A source stops counting once a saved question uses a cut from it.

## 3. Straight to storage

On R2 the browser PUTs the source to a **presigned URL** (`IMediaStorage.CreateDirectUploadAsync`),
so a 200 MB file meets neither Cloudflare's 100 MB request limit nor the VPS. The content type is
part of the signature; a presigned PUT can't cap the size (R2 has no POST policies), so the
completing request reads the stored size and deletes an oversized object. The bucket needs a CORS
rule allowing `PUT` from the site's origin ([`../deployment/production-topology.md`](../deployment/production-topology.md)).

On disk (development, the unit tests, the E2E stack) there is no signed URL: the same PUT goes to
`PUT /api/media/video-sources/{id}/content`, a raw body streamed through `LimitedReadStream`, which
gives up past the limit rather than after filling the disk. The endpoint 404s where storage signs
URLs. The browser makes the same call either way; `throughApi` only says whether to send credentials.

**The source is never served.** It sits at `incoming/{userId}/{uploadId}` — the caller's own id in
the key, so a completing request can't name someone else's upload — and its `MediaAsset.Url` is
empty. The editor plays the author's own file from their disk. The bucket is public, so the key's
secrecy is what keeps the answer unread for its 24 hours. A production R2 lifecycle rule on
`incoming/` (1 day) removes uploads that were started and never completed: they have no row for the
sweep to find.

## 4. How a cut is made

`VideoCutRunner.RunAsync`, one scope per cut:

1. Fetch the source to a temporary folder (`IMediaStorage.DownloadToFileAsync`).
2. **Two re-encodes** — start → stop and stop → end — H.264 (`veryfast`, CRF 26) and AAC in MP4 with
   `faststart`, the short side ≤ 720 px, all metadata dropped. Never a stream copy: copying can only
   cut on a keyframe, which can be seconds away, and a lead-up that runs past its stop point shows the
   answer. Re-encoding is frame-accurate, and like an image's re-encode it strips what the container
   carried — a phone's GPS included.
3. **The stop frame is the lead-up's own last frame** (`-sseof` from the lead-up, not a seek in the
   source), so it is exactly the picture the player's video froze on. It goes through the image
   pipeline like any upload: WebP, with a thumbnail.
4. Store the three as ordinary assets (`IMediaService.StoreCutPartAsync`: content-addressed,
   deduplicated, not counted against the unsaved pile — the source already was), mark the cut Ready.
5. **Attach it to any question saved while it ran**, each charged to its owner like a save, and tell
   them: *Your video is ready*, or *couldn't be added* with the reason (a quota, say). A failed cut
   tells them too.

ffmpeg runs as a child process with its arguments as a list — no shell, no quoting. A non-zero exit
is a `VideoToolException`; its stderr is logged, and the author is told *That video couldn't be
prepared*.

**In this process, not Hangfire** — as AI generation is (ADR 0046) and for the same reason: a cut
should start the moment the editor asks, while the author is still there. A cut in flight when the
process stops is left Processing and re-queued at start-up (`VideoCutWorker`); its source is still
in storage for 24 hours. A cut whose source has gone fails with *upload it again*.

### Where the files are served from

A cut's parts are stored by the worker, **outside any request**. On R2 that changes nothing — a
URL is the bucket's public domain plus the key. On disk it did: `DiskMediaStorage.UrlFor` took the
API's origin from the request being served, and with none it wrote a relative
`/uploads/media/…`. The browser resolves that against the SPA's origin (localhost:5173 in
development, oxygenquiz.com in production), which answers with its own page — so the lead-up and
the stop frame never loaded, and the player went straight to the options. Found 2026-11-30.

So **disk storage now needs `Media:Disk:PublicBaseUrl`** for anything stored outside a request, and
refuses (an `InvalidOperationException`, which fails the cut and logs why) rather than write a
relative URL. It is set wherever disk storage runs: `appsettings.Development.json`
(`https://localhost:7153/uploads/media`), the E2E stack (`e2e/support/stack.ts`), the local Docker
compose (port 5000) and production's compose (`https://api.oxygenquiz.com/uploads/media`, for as long
as production is on disk).

**Parts stored before that heal when cut again.** Parts are content-addressed, so cutting the same
source at the same times finds the old record; `StoreCutPartAsync` then gives a relative URL a real
one, and **stores the bytes again when the record outlived its file** (storage moved or cleared). The
source upload does the same: the same file uploaded again, whose stored copy has gone, becomes the
stored copy rather than a source every cut fails on with *expired*. A question already saved with a
relative URL keeps it until its video is cut again — in development, moving a handle does that.

## 5. Attaching

`MediaAttachmentService.ApplyVideoCutAsync` is the only writer of a Video question's
media fields, as `ApplyToQuestionAsync` is of every other question's (ADR 0032):

- **Ready:** the lead-up becomes `MediaAssetId` / `MediaUrl` (`MediaType = Video`), the reveal and the
  stop frame are copied beside it with the lead-up's length. **Charged as one item** against the day,
  with the three files' bytes against storage — an author thinks of it as one video, and three items
  a question would run a Teacher out of their 200 a day three times too fast.
- **Processing:** the question keeps the cut id and nothing else, and is not ready — its quiz can't
  be published or played. The worker attaches it when the cut is done.
- **Failed:** refused, with the cut's error.
- **Whose cut:** one the saver asked for, or one already on a saved question (a copy shares it, as
  it shares an image). Someone else's cut that no question has used is refused.
- `ApplyToQuestionAsync` refuses a video asset on any other question, and any loose media on this one.

## 6. Swept like any upload

ADR 0033 holds — nothing deletes a stored file directly:

| What | When it goes | Why |
|---|---|---|
| The source | 24 h after upload (`NeverAttachedGraceHours`) | never attached to anything; nothing needs it once a cut exists. Re-cutting within the day is free |
| An abandoned cut — no question points at it | the row after 24 h; its parts with the never-saved uploads | an editor's attempts |
| A saved question's lead-up, reveal and stop frame | never, while a question points at the cut | `MediaRepository.SavedCutPartIds` — the reveal and the frame live on the cut, not the question |
| The parts of a cut no question uses any more | 7 days after the sweep notices, like any detached file | |

The cut's foreign keys to its parts null out (`SET NULL`), so the sweep can delete them; a question's
key to its cut restricts, as its key to its media does.

## 7. Moderation and removal

Hiding covers the question's media as for any question (`moderation.md`, "Hiding"). A moderator's
*Remove media* tombstones an asset as before; a removed part makes the cut unusable for new
questions (`AttachPartsAsync` refuses it), and the same source uploaded again is refused by hash.

## 8. Tests

| File | Covers |
|---|---|
| `Media/VideoCutPipelineTests.cs` (`VideoWorld`, fake ffmpeg) | Signed URL vs through-API; 200 MB and the fourth waiting source refused, a used source freeing a slot; not-a-video refused and deleted; 3 minutes; recorded without a URL; dedup, and dedup onto a record whose file went (source and parts); a part's relative URL healed; someone else's upload; every cut rule; the worker's three assets; a question saved while processing attached later and its author notified; failure notified; an expired source; one charge for three files; whose cut; video refused as loose media; the sweep keeps a saved question's parts and drops its source; an abandoned cut gone after a day |
| `Media/StockVideoTests.cs` | Free videos — [`free-video-sources.md`](free-video-sources.md) §7 |
| `Media/DiskMediaStorageTests.cs` | A disk file's URL: the configured base, else the request's origin, else a refusal — never a relative URL |
| `Media/FfmpegVideoToolsTests.cs` (real ffmpeg; skipped where it isn't installed) | ffprobe's length, size and sound; HTML named `.mp4` and audio-only refused; a frame-accurate cut scaled to 720p with the source's title gone; the stop frame's size; portrait keeps its short side at 720; no upscaling |
