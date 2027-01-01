# Proposal: friends — who you play with, and what MongoDB is for

**Status: accepted 2026-12-29 (option B); all three steps built the same day.** How it works now:
[`../auth/friends.md`](../auth/friends.md) and [`../auth/messages.md`](../auth/messages.md). Why:
[ADR 0056](../adr/0056-friendships-live-in-postgres-one-row-per-pair.md) and
[ADR 0058](../adr/0058-private-messages-live-in-mongodb-and-expire.md).

Ana and Ben met in a lobby yesterday. Tonight Ana wants to play again. She has to find Ben outside
the app, send him a room code, and hope he is around: the app knows they shared a match and offers
nothing for it. What does "friends" need, and which parts belong in the MongoDB code that has been
switched off since June ([`../data/mongodb.md`](../data/mongodb.md))?

---

## 1. What happened before step 1

**There is no relationship between two accounts**, in any table. The nearest thing is a `Match`,
whose players each have a `QuizSession`.

**The Mongo code is a sketch, not a base.** It was never registered, and it does not fit the
accounts:

```csharp
public class ChatMessage : BaseMongoEntity { public int SenderId { get; set; } /* SQL User ID */ … }
public class PrivateConversation : BaseMongoEntity { public List<int> Participants { get; set; } … }
```

`User.Id` is a `Guid`, so neither can name a sender (`MongoDB/Models/Chat.cs`, as it was).
`UserSyncService` is commented out whole. `ConnectionService` throws `NotImplementedException` in
three of its seven methods. None of these classes describes a friendship; all of them are about chat.

**What is already there and works:** the notification bell, with a link per notification; a
`/notificationHub` connection for every signed-in user, reachable with `Clients.User(id)`; invite
links (`/multiplayer/join?code=`); avatars.

**The constraint: a friendship is a fact about two rows in Postgres.** Every screen that shows one
joins it to `Users` for the current name and avatar. Accounts are renamed (ADR 0043), closed and
anonymised (ADR 0012) there. Kept in Mongo, a friendship has no foreign key and no join, so names
and avatars must be copied and kept in step by our own code — which is what `UserSyncService` was
for.

## 2. Options

**A. Everything in Mongo.** One home for "social". Costs the copying above, account closure reaching
into a second database, and no transaction with the notification a request sends.

**B. Friends in Postgres, messages between friends in Mongo.** Messages suit a document store: only
ever added, read newest-first within one conversation, joined to nothing, and the one thing here
that grows without limit. Costs a second database in production — a container, a secret, backups, a
health check — and account closure must handle a person's messages too.

**C. Everything in Postgres.** The least to run. A `Message` table with an index on conversation and
time would carry this app for years. Mongo and its dormant code are then deleted.

## 3. Recommendation

**B, in this order, with Mongo switched on only at step 3.** On engineering grounds alone C is
enough; B is right because using MongoDB is itself a goal here, and messages are the one part it
fits. Steps 1 and 2 are the same under B and C, so nothing waits on that choice.

**Step 1 — friends (Postgres). Built** — [`../auth/friends.md`](../auth/friends.md).

**Step 2 — play together. Built** — [`../auth/friends.md`](../auth/friends.md), "Who is online" and "Inviting to a lobby".

**Step 3 — messages between friends (MongoDB). Built** — [`../auth/messages.md`](../auth/messages.md). Two collections: `conversations` (the two account
ids, when the last message was sent, how far each has read) and `messages` (conversation, sender id,
text, time; index on conversation and time). Only ids are stored; names and avatars come from
Postgres when read, so there is nothing to sync.

- **Kept and corrected:** `BaseMongoEntity`, `PrivateConversation` and `ChatMessage`, with `Guid`
  ids and without attachments, replies and copied user info.
- **Deleted:** `UserSyncService`, `ConnectionService`, chat rooms and roles, attachments,
  `UserConnection`, `LobbyChatLog` and its archiver. Lobby chat stays unstored.
- Mongo being down must break messages only, never sign-in, friends or play.

Step 3 also needed decisions the first two didn't. Taken 2026-12-29: a report shows moderators the message and up
to ten before it; messages are kept 90 days; 16 and over only, by a birth year asked once.
`BaseMongoEntity` went too: with two documents that share no field but an id, it had nothing to hold.
