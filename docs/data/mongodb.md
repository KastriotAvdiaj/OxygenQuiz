# MongoDB: messages between friends, and nothing else

PostgreSQL holds everything in this app except what friends write to each other
([`../auth/messages.md`](../auth/messages.md)). Why the split:
[ADR 0056](../adr/0056-friendships-live-in-postgres-one-row-per-pair.md) and
[ADR 0058](../adr/0058-private-messages-live-in-mongodb-and-expire.md).

**It is optional.** The app starts without it and connects on first use. Down or not configured, messages answer
503 and the rest works. Once it is back the app finds it again, without a restart.

## What is in it

| Collection | One document is | Indexes |
|---|---|---|
| `conversations` | Two accounts. `_id` is both ids in `Friendship.Key` order, so a pair can't exist twice. Who wrote last and when, and the newest message each has seen. | `UserAId`; `UserBId`; `LastMessageAt`, deletes after 90 days |
| `messages` | One message: conversation, sender id, text, time. | `ConversationId` + `_id` descending; `SentAt`, deletes after 90 days |

Models in `MongoDB/Models/Chat.cs`, every query in `Repositories/MessageRepository.cs`, which also creates the
indexes. **No names or avatars**: those are read from Postgres, so nothing has to be kept in step.

**Changing the 90 days** (`MessageRepository.KeptFor`) also needs the two TTL indexes dropped by hand. MongoDB
refuses an index that exists with another expiry, and messages would answer 503.

## Running it

| Where | How |
|---|---|
| Your machine | `docker compose -f docker-compose.dev.yml up -d mongo`. On `127.0.0.1:27017`, no password; `appsettings.Development.json` points at it. |
| End-to-end tests | The same server, database `OxygenQuiz_E2E` (`E2E_MONGO_CONNECTION` to change it). In CI, a service in `tests.yml`. |
| Production | The `mongo` service in `docker-compose.prod.yml`, reachable only by the backend. Needs **`MONGO_PASSWORD`** in `.env.prod` before its first start, since the user is created then; hex, because it sits in a connection string. |

Settings: `ConnectionStrings:MongoDBConnection`, and `MongoDB:DatabaseName` (default `OxygenQuiz`).

**Not backed up, on purpose.** A backup would keep messages past the 90 days people are told.

**`mongo:8`, in a volume named `messages-data`.** A machine that ran this project before 2026-06-28 has volumes
named `mongo-data` or `oxygen-mongo-data` with MongoDB 6 files. MongoDB 8 exits with code 62 on those, over and
over. They hold only the old lobby-chat archive.

## Before this

Until 2026-06-28 MongoDB stored every lobby chat line, and nothing read them back. It was switched off, and its
half-built chat code (rooms, roles, attachments, `UserSyncService`, the lobby archiver) stayed in the repository
until messages replaced it. **Lobby chat is still never stored.**
