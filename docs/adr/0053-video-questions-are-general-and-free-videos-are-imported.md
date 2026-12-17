# 53. What happens next? becomes the Video question, and free library videos are imported

Date: 2026-12-15
Status: Accepted. Amends [ADR 0048](0048-a-what-happens-next-question-is-a-question-type-not-a-format.md)
(the type's name and what it asks) and closes the open point in
[ADR 0052](0052-uploaders-answer-for-their-media-and-notices-are-acted-on.md) ("a source imported
from a licensed library will carry its licence instead").

## Context

The *What happens next?* question was designed for clips that are fun because they're
unpredictable: a scene from a show, a viral fail. ADR 0052 established that those clips are almost
always someone else's and can't be hosted on a promise. What can be hosted freely — footage from
libraries that license it for any use (Pexels, Pixabay, NASA, Wikimedia Commons) — is mostly
nature, science, space, sport and everyday life. That footage is rarely surprising, so "guess what
happens next" fits it badly. But it is very good for asking *about* what is on screen: how high a
geyser erupts, what the astronauts are about to test, why the water turns that colour. The owner's
direction (2026-12-15): make the type educational rather than a prediction game, and build the
free sources.

Two decisions follow, both hard to reverse once authors have made questions.

**The type's scope.** Options weighed:

1. Keep *What happens next?* and add a second, educational video type. Two types with the same
   player, editor, cut and grading — duplicated everywhere a type is listed — for a difference
   that is only what the question text says.
2. **Widen the one type**: a clip plays and stops, *any* question is asked about it, the clip plays
   on and shows the answer. Prediction stays possible ("What happens next?" is one question an
   author can still type) but isn't the frame.
3. Widen it and drop the stop: a clip, then a question. Loses the reveal, which is the type's best
   moment and the part players remember.

**Where a free video plays from.** Options weighed:

1. **Play from the library's servers** (hotlink), seeking to the start and pausing at the stop.
   Least code and no storage. But the library's file is the whole video, reveal included, at a
   public URL — the answer is in the browser before the question. The stop is only as exact as a
   polling loop. The video can be removed, renamed or rate-limited out from under a live quiz.
   Pixabay's terms forbid permanent hotlinking. Every play would send the player's address to the
   library and count against our API limits.
2. **Import it**: the server downloads the chosen video and treats it as a source exactly like an
   upload, so the existing cut (lead-up, reveal, stop frame) applies unchanged.

## Decision

**The type becomes the *Video question* (option 2 of the first)**: a clip plays and stops, the
author asks anything about it with four options, and the clip plays on with the answer. The change
is in what people read — labels, hints, docs, the empty question text (no default question; the
old default was "What happens next?"). The code keeps its names: `QuestionType.WhatHappensNext`,
`WhatHappensNextQuestion`, the `what-happens-next` folders and routes. Renaming them would touch the
database discriminator, a stored enum, URLs and every test for no change in behaviour; the glossary
maps the two names.

**Free videos are imported (option 2 of the second)**, by the rule ADR 0035 set for images:

- The import takes **a provider and an id, never a URL or a credit**. The server asks the library
  about the id again, picks the rendition itself, and downloads only from the hosts that library
  declares — following redirects by hand, and only onto those hosts.
- The video becomes a `MediaAsset` with `Source` set to the library (`Pexels`, `Pixabay`, `Nasa`,
  `Wikimedia`) and the library's credit, then goes through the same cut as an upload.
- **The credit is always shown**, whether or not the licence requires it: on all three parts of the
  cut, on the question (`MediaCredit`), in the player behind an ⓘ, in the review and in the editor.
- **No rights box for a library video.** ADR 0052's box is the author's word for their own file; a
  library video's licence is on record instead.
- A library source is **shared**: deduplicated by content hash, any author may cut it. An uploaded
  source stays its uploader's alone.
- An import may be **up to 10 minutes** long (uploads: 3). Long NASA and Commons videos often hold
  the 25 seconds an author wants.
- **NASA only when every credit is NASA's.** Partner footage in the NASA library keeps its
  copyright and is refused, at search and again at import from the file's own metadata.
- The editor's preview, and only it, plays from the library's server: the author has to see a clip
  before it's cut, and the cut doesn't exist yet.

Per-source licences, credits, limits and quirks: [`../media/free-video-sources.md`](../media/free-video-sources.md).

## Consequences

- Authors no longer need footage of their own: most Video questions can be made entirely from free
  libraries, legally, and credited.
- Storage and egress grow with imports as they do with uploads; a source is swept after 24 hours
  either way, and only the 25-second, 720p parts stay.
- Two more API keys to manage (Pexels is shared with images; Pixabay is new). Pexels' 200
  requests an hour is shared by image and video search across the site; searches are cached.
- The code and the product use different names for the type. The glossary records the mapping;
  a rename of the code, if ever wanted, is a separate migration.
- A library can host a video its uploader didn't own. The takedown channel handles it as for any
  media; the credit makes the source obvious.
