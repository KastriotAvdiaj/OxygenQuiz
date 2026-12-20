# 53. Uploaders answer for their media, and copyright notices are acted on

Date: 2026-12-12
Status: Accepted

## Context

What happens next? questions (ADR 0048) are built on video, and the clips that suit them best — a
film scene, a moment from a series, a viral video — are almost all someone else's. The question came
up after the type was built: may we host them?

Hosting someone else's clip without permission is infringement here and almost everywhere else.
Kosovo's Law No. 08/L-205 on Copyright and Related Rights (in force 27 October 2023) follows the EU,
which has a closed list of exceptions and no fair use. The nearest exception is quotation, which is
meant for criticism or review. A clip played as the puzzle and its punchline isn't a quotation. Even
US fair use goes against a quiz built on a work's scenes (*Castle Rock v. Carol Publishing*, the
Seinfeld trivia book).

What does protect a site like this is the position of a **host**. Kosovo's law follows the EU's: a
service storing what its users upload isn't liable for an infringement it doesn't know about,
provided it removes the material as soon as it learns of it. The US DMCA's §512 safe harbour has the
same shape for US visitors. The protection covers what *users* upload. What staff upload is the
site's own act.

The options weighed (2026-12-12):

1. **Don't host third-party video at all** — closing the type to the author's own footage, enforced
   somehow. No way to enforce it, and it guts the type.
2. **License the clips.** Studios license clips per use and per territory, for money. Not available
   to a project this size.
3. **Fingerprint uploads** against rights holders' references, as TikTok and YouTube do. That takes
   reference databases and matching infrastructure costing millions, and it's what their licensing
   deals pay for. Not available either.
4. **Embed from YouTube instead of storing.** Already rejected for the type's own reasons (it can't
   hide the title, stop on a frame, or withhold the reveal: [video-cuts.md](../media/video-cuts.md)).
   It also wouldn't help: a clip someone else uploaded to YouTube is still not theirs to give.
5. **Be a host properly.** Make the uploader answer for what they upload, and take material down
   quickly when its owner tells us.

## Decision

**Option 5**, in three pieces that only work together:

- **The uploader's word, recorded.** A video can't be uploaded until the author ticks *I filmed this
  video, or I have the right to use it*. The API refuses both the upload (`video-sources`) and the
  cut (`video-cuts`) without it, and the cut keeps the moment it was given (`VideoCut.RightsConfirmedAt`;
  `RequestedById` is who). It's on the cut and not the source because the source is swept after a
  day and the cut lives as long as a question uses it. A source imported from a licensed library
  will carry its licence instead.
- **Terms that put the content on its author** (`/terms`, version 1). The author keeps their rights
  and grants us a licence to host. They promise they made it or may use it. If a claim reaches us
  because of their upload, they cover its costs. Accounts that keep uploading other people's work
  are closed. Sign-up links the terms and the copyright policy.
- **A takedown channel that needs no account** (`/copyright`). A rights holder sends a notice: who
  they are, the work, the link, two statements, a typed signature. A moderator decides quickly, on
  the reports page. **Removed**: the file leaves every question and cover using it, is deleted from
  storage, and is tombstoned so the same bytes can't come back. The author is told why (never who),
  the claimant is emailed, and the notice counts against the author for the repeat-infringer rule.
  **Rejected**: the claimant is emailed the reason.

Two rules fall out of it:

- **A video part never goes alone.** Removing a lead-up while its reveal (most of the clip) and its
  stop frame stayed online would be a takedown that took nothing down. So `RemoveMediaAsync` takes
  the whole cut: all three parts, the questions' video, and the cut itself (marked failed so no save
  can re-attach it). The source is tombstoned by the hash the cut keeps (`VideoCut.SourceContentHash`),
  since the source row is usually long gone. This applies to every removal, report or notice.
- **Nothing is judged automatically.** A person decides every notice. The protection depends on
  acting, not on being right every time. A form that removed media on its own would also be a way
  for anyone to take down anyone's quiz.

## Consequences

- **The site's own uploads have no protection.** Staff (and the house quizzes) must keep to the same
  rule as everyone: own footage or licensed material only. The Terms can't shift liability for what
  the site itself publishes.
- **The protection is only as good as the response time.** An open notice is a tab with a count on
  the reports page. Nobody is alerted outside it yet (known issue).
- **The indemnity is worth what the uploader can pay.** It decides who is responsible. It won't
  recover money from a pupil in another country. The real defence is the takedown.
- **Notices aren't verified.** Anyone can claim to own anything. The two statements and the
  signature are what a false claim is held to. A moderator rejects one that doesn't hold up.
- **No counter-notice yet.** An author whose upload was wrongly removed has no formal route back
  (known issue). Removal can't be undone either: the bytes are deleted.
- **Questions uploaded before 2026-12-12 have no recorded confirmation.** There is nothing to
  backfill. They're covered by the takedown channel like everything else.
- **Opening What happens next? authoring to every user** (today Admins, SuperAdmins and Teachers)
  multiplies the uploads this has to hold up against. That is a reason to add licensed sources
  (Pexels video first) and an alert for new notices before opening it, not after.
- **Not legal advice.** The Terms (v1) and the policy text want a lawyer's review before paid plans
  ([`../proposals/legal-and-compliance-for-launch.md`](../proposals/legal-and-compliance-for-launch.md)).

How it works today: [`../media/copyright.md`](../media/copyright.md).
