# 58. Private messages live in MongoDB, expire, and are read by nobody else

Date: 2026-12-29
Status: Accepted. Step 3 of the proposal [*friends*](../proposals/friends.md).

## Context

[ADR 0056](0056-friendships-live-in-postgres-one-row-per-pair.md) kept MongoDB for messages between friends,
if they were built. Building them needed three answers first: how a message is reported, how long one is kept,
and whether under-16s may write. The app had never asked anyone's age.

## Decision

**Messages are in MongoDB; everything about them that is a fact about accounts is in Postgres.** Two
collections, `conversations` (one document per pair) and `messages`, holding account ids and no names. Who may
write comes from the friendship, the birth year is a column of `Users`, and reports sit with the other reports.

**MongoDB may be down, and only messages stop.** The app connects on first use, never at startup. Every
failure is a 503 *Messages aren't available right now*, and the client keeps it off its error boundary.

**A message is deleted after 90 days, by the database** (a TTL index), not by a job of ours that could fail to
run. So is a conversation nobody has written in for as long.

**Nobody but the two people reads a conversation, except through a report.** A report copies the message and up
to ten before it into Postgres; the reporter is told so first. The copy outlives the original and is deleted
when a moderator decides.

**16 and over, by a birth year asked once** before someone's first message. A year leaves a year of doubt, and
the doubt goes to the younger age: turning 16 this year is not enough until January.

## Consequences

- Production runs a second database: a container, a password, about 0.25 GB of cache.
- Closing an account must succeed in two databases. Messages go first; if MongoDB is down, the account waits for
  the next hourly run rather than being anonymised with its messages left behind.
- Closing an account deletes its conversations for the other person too. Half a conversation is little use, and
  keeping it would keep what the closed account wrote.
- Ending a friendship stops writing but hides nothing already written, or it would protect whoever wrote it from
  a report.
- The age check rests on an honest answer. It can't be changed in the app, so neither can a typo.
- Messages wait for someone who hasn't given a birth year; they see that there is one, not what it says. An
  answer under 16 deletes them.
- An upheld report leaves the decision, the note and a count against the sender, but not the words.
- Rejected: **messages in Postgres.** It would do for years, and ADR 0056 says so. MongoDB is here because using
  it where it fits is a goal; the TTL index is what it brings that Postgres hasn't.
- Rejected: **moderators see only the reported message.** Most private, and often too little to tell a joke
  between friends from abuse.
- Rejected: **keeping messages until an account closes.** The personal data held would only grow.
- Rejected: **13–15 with a parent's permission.** There is no way to check it here, and a private channel from
  adults to children is the part that needs it most.
