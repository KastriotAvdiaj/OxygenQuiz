# Quiz glossary

The words this area uses, and the ones it deliberately doesn't. Behaviour lives in the feature
docs alongside this file; this is vocabulary only.

## Formats

**Quiz format**:
Which kind of game a `Quiz` is played as. Every quiz has exactly one, fixed at creation. See
[ADR 0018](../adr/0018-quiz-formats-are-separate-verticals.md).
_Avoid_: quiz type (collides with question type), game mode, mode (`QuizSessionMode` already means
single player vs multiplayer)

**Classic**:
The format made of an ordered list of questions, each answered once — everything the app played
before formats existed.
_Avoid_: normal quiz, basic quiz, standard quiz

**Associations**:
The format played on a single Board, modelled on the final of the TV show *Oxygen*.
_Avoid_: Asocijacije, association quiz, connections

## Catalogue

**Picked quiz**:
A `Public` quiz in the main catalogue (`Quiz.IsPicked`) — house quizzes and quizzes by
`quiz:autopick` holders automatically, and community quizzes an admin chose for quality. An edit by
someone without `quiz:autopick` takes it out again. See
[`moderation.md`](../media/moderation.md) §5.
_Avoid_: official quiz (the first name for it; excludes good user quizzes), featured (suggests a
temporary highlight), approved or verified (imply fact-checking), Oxygen Pick (that is the badge's
display text, and the brand may change)

**Community quiz**:
A `Public` quiz that isn't picked — written by a user and not reviewed.
_Avoid_: user quiz (a picked quiz can be a user's too), public quiz (a picked quiz is Public too),
unofficial quiz

**House quiz**:
A quiz made by staff (an Admin or SuperAdmin; `Quiz.IsHouse`), picked automatically at creation and
shown without a badge.
_Avoid_: official quiz

**Held quiz**:
A quiz a moderator (or 10 reporters) took out of sight pending review (`Quiz.ModerationHeldAt`):
out of the catalogue, playable by its owner only. Not a `Status` — the owner can't undo it.
_Avoid_: hidden quiz, banned quiz, unpublished (that is the owner's Draft)

## Question bank

**Question bank**:
Every saved question, reusable across quizzes and filed by category, language and difficulty. See
[`question-bank.md`](./question-bank.md).
_Avoid_: question pool, public pool

**Public question**:
A question in the bank that every author and player can read. Only Admins and SuperAdmins make
one (`QuestionVisibility.Public`, called `Global` until 2026-11-10).
_Avoid_: shared question ("shared" is kept for sharing with friends, should that come), global
question in prose

**Private question**:
A question only its owner can read on its own (`Visibility = Private`) — it still plays inside any
quiz the reader may see. What every builder, AI and user-made question is.
_Avoid_: hidden question (that is Hidden media), draft question, personal question

**Screenshot import**:
Making questions from images: a model reads the questions shown in a screenshot or photo, and a
person reviews them before any is saved. Copies the questions it sees; it does not write new ones.
_Avoid_: import (that is the data import of CSV/JSON files), OCR, image import (an image *in* a
question is media)

## Reports

**Report**:
A signed-in player's complaint about a question or quiz (`ContentReport`) — a wrong answer, an
inappropriate image, offence, spam, copyright. See [`moderation.md`](../media/moderation.md).
_Avoid_: flag, complaint; and never for the owner's statistics, which are the **Statistics export**

**Hidden media**:
A question's image or clip under a moderation cover (`Question.MediaHiddenAt`); the question still
plays, and signed-in players can choose *Show anyway*.
_Avoid_: hidden question (a question is never hidden)

## Pages about one quiz

**Quiz listing**:
The public page for one Public quiz, at `/q/:id/:slug` — title, description, the facts and a Play
button, the same for every visitor. It exists for search engines and for links to a Public quiz;
the catalogue still opens the start modal. See [`quiz-listing.md`](./quiz-listing.md).
_Avoid_: quiz page (ambiguous with the Single-quiz page), landing page, quiz detail page, public
quiz page

**Single-quiz page**:
The owner's and admins' page for one quiz — its stats, questions and actions — at
`/my-dashboard/quiz/:id` and `/dashboard/quiz/:id`. See
[`quiz-analytics-page.md`](./quiz-analytics-page.md).
_Avoid_: quiz page, quiz view, analytics page (fine in prose for what the page shows)

**Start modal**:
The dialog a catalogue card opens to read a quiz before playing it (`quiz-start-modal.tsx`).
_Avoid_: quiz preview (a link preview is the card a chat app draws), quiz details dialog

## Facts

Behaviour in [`fact-quizzes.md`](./fact-quizzes.md) and [`fact-grounding.md`](./fact-grounding.md).

**Fact pack** (`FactPack`):
A reviewed set of facts of one kind, fetched offline from one source and committed as a file in
`FactPacks/` — *Capitals of Europe*, *World Cup finals*. See
[ADR 0040](../adr/0040-fact-packs-are-built-offline-and-committed.md).
_Avoid_: dataset (the source's data before it is a pack), fact set, knowledge base

**Record pack**:
A Fact pack whose facts each have several named fields (a final's season, winner, runner-up, score
and venue) said through one statement template. Grounds generation only.
_Avoid_: table pack, multi-fact pack

**Topic phrase**:
One of a pack's phrases, per language, that routes a typed topic to it (`topics` in the pack file).
_Avoid_: keyword, tag, alias (aliases are a fact's other accepted answers)

**Fact grounding**:
Adding a sample of the facts of the packs a topic reaches to a generation's source material, or
using them as the whole material when no article fits. See
[ADR 0051](../adr/0051-fact-packs-ground-generation-and-code-picks-the-facts.md).
_Avoid_: fact quiz (a quiz built from a pack with no model), fact injection, RAG

## What-happens-next questions

Behaviour in [`what-happens-next-questions.md`](./what-happens-next-questions.md) and
[`../media/video-cuts.md`](../media/video-cuts.md).

**What-happens-next question**:
A Classic question (`QuestionType.WhatHappensNext`) whose prompt is a short video that stops, and
whose four options say what happens next. See
[ADR 0048](../adr/0048-a-what-happens-next-question-is-a-question-type-not-a-format.md).
_Avoid_: clip question ("clip" is any audio or video attachment), video question (a question that
merely has a video attached), quiz type, clip quiz

**Source video**:
The video an author uploads to make a What-happens-next question from. Never played; only cut.
_Avoid_: original, raw video, upload (fine in prose for the act)

**Video cut** (`VideoCut`):
One cut of a Source video into its Lead-up, Reveal and Stop frame, at the times the author chose. A
new Stop point is a new cut.
_Avoid_: clip, edit, trim (fine in prose for what the author does)

**Lead-up**:
The part of the video played before the answer — from the author's start to the Stop point.
_Avoid_: clip, prompt video, intro

**Stop point**:
The moment the Lead-up ends and the video freezes for the player to guess.
_Avoid_: pause point, cue, cut

**Stop frame**:
The still image of the Stop point, shown behind the options.
_Avoid_: thumbnail (fine for its use in the editor), poster, freeze frame

**Reveal**:
The part of the video played after the answer — from the Stop point to the reveal end. It shows
the answer, so it is served like the answer key.
_Avoid_: payoff, answer video, outro

## Associations

**Board**:
The content of an Associations quiz: four Columns and one Final solution.
_Avoid_: grid, puzzle, round

**Column**:
One of the Board's four lettered groups (A–D): four Tiles and one Column solution.
_Avoid_: row, group, category (a `QuestionCategory` is a lookup)

**Tile**:
One hidden clue in a Column, opened during play.
_Avoid_: clue (fine in prose for what is written *on* a tile), field, card, cell

**Column solution**:
The word or phrase that links a Column's four Tiles — the column's "main tile".
_Avoid_: column answer, main tile (in code and docs)

**Final solution**:
The word or phrase that links the four Column solutions.
_Avoid_: final answer, main answer

**Guess**:
A player's typed attempt at one Column solution or at the Final solution.
_Avoid_: answer, submission — both already name classic concepts (`UserAnswer`,
`SubmittedAnswer`)

**Solo**:
An Associations game played by one player against a board timer.
_Avoid_: single player (that is `QuizSessionMode.SinglePlayer`, which a Duel's sessions are not)

**Duel**:
An Associations game played by two players taking turns on one shared Board — the show's final.
_Avoid_: 1v1 (in code and docs), versus, final (the Final solution is something else)

**Endgame**:
The last phase of a Duel, once every Tile is open: each player gets a fixed number of guess-only
turns before the game ends.
_Avoid_: overtime, sudden death

**Seat**:
One side of an Associations game — whoever takes a turn. A Duel has two; Solo has one. A Seat is
not a user: a future team game puts two players on one Seat.
_Avoid_: player (in the engine), side, slot

**Move**:
One recorded thing a Seat did in an Associations game — open a Tile, Guess, Pass, give up — or the
server's record that a turn ran out. The move log is what a game is replayed from.
_Avoid_: action, event (SignalR events are what announce moves), turn (a turn contains moves)

**Game**:
One Board being played — by one player (Solo) or by two taking turns (Duel). Stored as a header
(`AssociationGame`) and its move log; its state is always rebuilt by replaying the moves
([ADR 0020](../adr/0020-an-associations-game-is-its-move-log.md)). Each player's side of it is an
ordinary quiz session.
_Avoid_: match (a Match is the multiplayer record a Duel belongs to), round

## Classroom

Words for teachers playing Associations with a class. Being settled in
[`classroom-plan.md`](./classroom-plan.md) and [`classroom.md`](./classroom.md); a term here is decided, the behaviour may not be built yet.

**Teacher**:
A role, alongside `User`, `Admin` and `SuperAdmin`, that lets an account host a board for a class
and save Classes.
_Avoid_: instructor, educator, host (the Host is what a Teacher does, not who they are)

**Host** (verb):
To run a Board on one screen in front of a class, the Teacher making every move on the Teams'
behalf.
_Avoid_: present, run, moderate

**Host mode**:
The way of playing a Board where one Teacher hosts it for several Teams taking turns on one shared
Board, on one screen. Nobody else joins.
_Avoid_: teacher mode, manual mode, offline mode

**Live classroom**:
The later way of playing where students join on their own devices, in Teams, and the Teacher
watches. Not built yet.
_Avoid_: classroom mode (ambiguous with Host mode), lobby (a Lobby is the multiplayer room)

**Class**:
A Teacher's saved, named list of students — first names only, not accounts — that Teams are formed
from.
_Avoid_: classroom (the room), group, roster (fine in prose)

**Team**:
The students who play together and take one Seat in a hosted game.
_Avoid_: group (ambiguous next to Column), squad, side

**Captain**:
The one member of a Team who submits its moves. Meaningful only in a Live classroom.
_Avoid_: leader, team lead

**Controller**:
The Teacher's signed-in device in Host mode — phone or laptop — where every move is made. Without a
Display it is also the screen the class sees.
_Avoid_: remote, host screen, admin view

**Display**:
A read-only screen showing a hosted game to the class, connected by a Screen code. It needs no
login and only ever shows what the room may see.
_Avoid_: projector view, student screen, viewer, spectator

**Screen code**:
The short code a Controller hands out so a Display can connect to its game.
_Avoid_: join code, invite code (an invite code grants an account a role), PIN

**Answer key**:
The board's solutions, shown on the Controller one tap at a time — and only while a Display is
connected, so the Controller isn't the projected screen.
_Avoid_: cheat sheet, solutions view

**Undo**:
The Teacher taking back the most recent move of a hosted game. It is itself recorded, so a review
shows it happened.
_Avoid_: revert, rollback, delete move
