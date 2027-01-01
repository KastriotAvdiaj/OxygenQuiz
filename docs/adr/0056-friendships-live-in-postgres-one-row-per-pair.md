# 56. Friendships live in Postgres, one row per pair

Date: 2026-12-29
Status: Accepted. Step 1 of the proposal [*friends*](../proposals/friends.md).

## Context

Friends needed somewhere to live, and a MongoDB layer has been sitting unused since June
([`../data/mongodb.md`](../data/mongodb.md)). Using MongoDB is a goal of this project, so friends looked
like the thing to use it for.

A friendship is a fact about two rows of `Users`. Every screen showing one needs the current name and
avatar; accounts are renamed (ADR 0043), closed, reopened and anonymised (ADR 0012) in Postgres. And two
people can ask each other at the same moment.

## Decision

**Friendships and blocks are Postgres tables.** Names come from a join, a closed account drops out through
the filter `Users` already has, and foreign keys refuse a friendship with nobody.

**One row per pair, not one per direction.** The key is the two ids in a fixed order (`Friendship.Key`), so
the database itself refuses a second row, and two people asking each other meet on the same one: the second
request accepts the first. `AcceptedAt` is the state; there is no status column to disagree with it.

**A block is a separate, directed row.** It outlives the friendship it ends, and both sides can hold one.

**MongoDB is kept for messages between friends**, if they are built: only ever added, read newest-first
inside one conversation, joined to nothing, and the one part that grows without limit. It stays off until
then.

## Consequences

- "My friends" must look at both columns. The key serves one side, an index on `UserBId` the other.
- A request and its bell notification are two saves. A crash between them leaves a request that is on the
  Friends page but was never announced.
- Rejected: **friends in MongoDB.** No join and no foreign key, so names and avatars are copied and kept in
  step by our own code (the dormant `UserSyncService` was a start on that), and closing an account has to
  succeed in two databases.
- Rejected: **two mirrored rows.** Simpler reads, but accept, remove and block must each keep both in step.
- Messages could live in Postgres too, for years at this size. Choosing MongoDB for them is a choice to use
  it where it fits, not a need.
