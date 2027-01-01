# Copyright — what may be uploaded, and taking it down when it shouldn't have been

A film studio finds a scene from one of its films as the clip in a Video question. It
opens oxygenquiz.com/copyright, fills in the form without an account, and gets a reference. A
moderator sees the notice on the reports page, picks the question from the quiz the link names, and
presses **Remove media**. The clip — its lead-up, reveal and stop frame — disappears from every quiz
that used it and can't be uploaded again. The author gets a notification saying why, and the studio
gets an email saying it's done.

That is the takedown half. The other half is the author's: before they can upload a video, they
confirm they filmed it or may use it, and the Terms make them answer for it. Why it's built this way
— and why we can't simply host any clip — is [ADR 0053](../adr/0053-uploaders-answer-for-their-media-and-notices-are-acted-on.md).
Reports from players, and the queue this lives beside, are [`moderation.md`](moderation.md).

> **Status: implemented (2026-12-12).** Not legal advice: the Terms and this policy's text want a
> lawyer's review before paid plans. What is deliberately not built is in
> [`../deployment/known-issues.md`](../deployment/known-issues.md), "Copyright and takedowns".

---

## 1. The pages

| Route | What it is | File |
|---|---|---|
| `/copyright` | The policy (what you can upload, how notices work, repeated notices) and the notice form, at `#notice` | `src/pages/Legal/CopyrightPage.tsx`, `src/features/copyright/components/copyright-notice-form.tsx` |
| `/terms` | Terms of use, **version 2**: your content and your promises about it, the indemnity, messages between friends, removals, AI drafts, the service | `src/pages/Legal/TermsPage.tsx` |

Both are public, in the site's layout, with a shared frame (`legal-page.tsx`: the title, the version
and the date, a readable column).

**Linked from:** sign-up's first screen (*By signing up, you agree to the Terms of use and the
Copyright policy* — before either way of signing up, so both are covered); the video editor's
rights box (*What can I upload?*); and the report dialog when a player picks **Copyright** (*Is it
your work? Send a copyright notice instead*). There is no site footer yet (known issue).

## 2. The author's confirmation

The video editor's drop zone is disabled until the author ticks **I filmed this video, or I have the
right to use it** (`video-cut-editor.tsx`). One box per editor. It covers a *Change video* in the same
editor, and a new question asks again.

The API is the gate ([`video-cuts.md`](video-cuts.md) §1):

| Request | Without `rightsConfirmed: true` |
|---|---|
| `POST /api/media/video-sources` | 400 — nothing reaches storage |
| `POST /api/media/video-cuts` (an uploaded source) | 400 |

The cut records it: `VideoCut.RightsConfirmedAt`, with `RequestedById` as who. The cut, not the
source, because the source is swept after 24 hours and the cut lives as long as a question uses it.
The cut also keeps `SourceContentHash`, so a takedown can block the source file long after its row
is gone (§4). A **free video** — imported from Pexels, Pixabay, NASA or Wikimedia Commons — doesn't
need the box: it carries its licence (`MediaAsset.Source`, credit fields), and `POST /media/video-cuts`
asks for `rightsConfirmed` only when the source is an upload. Its credit is always shown, required
or not ([`free-video-sources.md`](free-video-sources.md), [ADR 0054](../adr/0054-video-questions-are-general-and-free-videos-are-imported.md)).

Images and audio don't ask. They come from the author's device or from Commons and Pexels, which only
offer reusable licences ([`media-pipeline.md`](media-pipeline.md) §7). The Terms' promise covers
every upload.

## 3. Sending a notice

`POST /api/copyright-notices`. Anonymous, limited to **5 an hour per IP** (`copyright-notice`,
[`../development/rate-limiting.md`](../development/rate-limiting.md)).

| Field | Rule |
|---|---|
| `claimantName`, `claimantEmail` | required; the email must look like one (≤ 254) |
| `onBehalfOf` | optional — the owner, when the claimant acts for them |
| `work` | required, ≤ 2000 — the original work and where it can be seen |
| `contentUrl` | required, a full `http(s)` link, ≤ 500 |
| `details` | optional, ≤ 2000 — which question, or what the clip shows |
| `goodFaith`, `accurate` | both must be `true` — the two statements a takedown rests on |
| `signature` | required — the claimant's full name, typed |
| `website` | a field people never see. A notice that fills it is answered with a reference and dropped |

`CopyrightNoticeService.SubmitAsync` is the gate; `copyrightNoticeSchema` mirrors it for fast
feedback. The answer is a **reference** (`CN-` and the first 8 hex digits of the id), shown in place
of the form.

**The quiz is read from the link** when it names one: `/q/{id}`, `/quiz/{id}/…`,
`/associations/{id}/…`, the dashboard quiz pages, or a share link `/play/shared/{token}` (looked up).
Any host is accepted, since people paste `www.` or a staging address. A link that names no quiz is
kept as it is; the moderator finds the question.

**No email on receipt.** The form takes any address, and mailing it automatically would let anyone
make us send mail to a stranger. The decision, made by a person, is the first email.

## 4. Deciding

The reports page (`/dashboard/reports`, `moderation:manage`) has a **Copyright** tab beside the
lanes, its count in the tab badge (`GET /api/moderation/reports/counts` → `Copyright`). Notices are
oldest first; *Show decided notices* lists the last 50 decided.

Each notice shows what the claimant sent and **the media in the linked quiz**: its cover and each
question with a file in its current version (a video by its stop frame), with the author and how many
notices have been upheld against them before. The moderator picks one, or types a question's id when
the link named no quiz.

| Action | Effect |
|---|---|
| **Remove media…** (asks first) | `RemoveMediaAsync` on the chosen file (below). Optionally holds every quiz the question is in (or the linked quiz, for a cover). The notice records the question, the author and the file. The author is notified (`report`), with the moderator's note and a link to the policy, never the claimant's name. The claimant is emailed. Audited `moderation.copyright.removed` |
| **Reject…** | Needs a note, which is emailed to the claimant (*incomplete*, *not on Oxygen Quiz*, *not their work*). Nothing changes. Audited `moderation.copyright.rejected` |

A decided notice can't be decided again (409).

**What removal takes.** The same action as *Remove media* on a report ([`moderation.md`](moderation.md)
§4): the file leaves every question and cover using it, is deleted from storage, and stays as a
tombstone (`MediaAsset.RemovedAt`) so the same bytes are refused on upload. **A video part never goes
alone**: removing any part of a cut removes all three. The questions playing it lose their lead-up,
reveal, stop frame and cut, and the cut is marked failed (*removed by moderators*) so no save can put
it back. The cut's source is tombstoned too: its own row if the sweep hasn't taken it, else a new
tombstone carrying `SourceContentHash`. A question left without its video can't be played until its
author gives it another (`IsVideoReady`).

**Emails** use `EmailTemplates.Message` (no button; [`email-design.md`](../auth/email-design.md)). A send that fails is logged and doesn't undo the
decision.

## 5. Repeated notices

Every removal is counted against the author (`CopyrightNotice.AuthorId`, kept after the media is
gone), and the count shows on each piece of their media in later notices. The Terms say an account
that keeps uploading other people's work is closed. Closing is an admin's call: the administrative
delete on the users page (Admin or SuperAdmin). Nothing closes an account on its own.

## 6. API

| Method | Route | Who |
|---|---|---|
| POST | `/api/copyright-notices` | anyone (5 an hour per IP) |
| GET | `/api/moderation/copyright-notices?status=open\|resolved` | `moderation:manage` |
| POST | `/api/moderation/copyright-notices/{id}/resolve` — `{ outcome: Removed\|Rejected, questionId?, cover?, holdQuiz?, note? }` | `moderation:manage` |
| POST | `/api/media/video-sources`, `/api/media/video-cuts` — now with `rightsConfirmed` | Admin, SuperAdmin, Teacher |

## 7. Files

**Backend:** `Models/Moderation/CopyrightNotice.cs`; `Repositories/CopyrightNoticeRepository.cs`;
`Services/Moderation/CopyrightNoticeService.cs`; `ModerationService.RemoveMediaAsync` (the whole-cut
rule); `Services/Email/EmailTemplates.Message`; `CopyrightNoticesController` and the moderation
actions in `Controllers/Moderation/ModerationControllers.cs`; `VideoCutService.RightsRequired`;
migration `AddCopyrightNoticesAndRightsConfirmation`.

**Frontend:** `src/features/copyright/` (API, schema, form); `src/pages/Legal/`;
`src/pages/Dashboard/Pages/Reports/CopyrightNotices.tsx`; the rights box in
`src/features/what-happens-next/components/video-cut-editor.tsx`; the consent line in
`MethodChoice.tsx`; the hint in `report-dialog.tsx`.

**Tests:** `QuizAPI.Tests/Moderation/CopyrightNoticeTests.cs`, `Media/VideoRightsTests.cs`,
`Security/ModerationEndpointTests.cs`; `src/features/copyright/__tests__/copyright.test.tsx`, and
the rights box in `video-cut-editor.test.tsx`.
