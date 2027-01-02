# Messages between friends

Private, one-to-one, text only. Built 2026-12-29. Why MongoDB, 90 days, and 16 and over:
[ADR 0058](../adr/0058-private-messages-live-in-mongodb-and-expire.md). Friends themselves:
[`friends.md`](./friends.md). The database: [`../data/mongodb.md`](../data/mongodb.md).

**Changing something? Start at [Where the code is](#where-the-code-is).**

## The rules

| What | What happens |
|---|---|
| Who can write | Friends, both 16 or over. Up to 1,000 characters, 30 a minute ([`../development/rate-limiting.md`](../development/rate-limiting.md)). |
| Sending nothing | No error: the cursor goes back to the box. |
| How long it is kept | 90 days, then MongoDB deletes it. A conversation with no message for 90 days goes too. |
| You stop being friends, or one blocks the other | Neither can write. What was written stays readable and reportable until it expires. The friends panel lists it under *Not friends any more*. |
| An account closes | During the grace period the conversation can't be opened. Anonymising deletes it, for both people. |
| MongoDB is down or not configured | The friends panel lists friends without messages and says so, an open conversation says messages aren't available, a message being sent stays in the box. Nothing else changes. |

The Terms state these rules to users (`/terms`, "Messages between friends"): change both together.

## 16 and over

Before the first conversation opens, it asks *What year were you born?* It
doesn't say which answer opens messages. The year is `User.BirthYear`: sent to nobody, never returned by the
API, cleared when the account is anonymised, and set once (`MessageService.SetBirthYearAsync`).

`MessageService.AgeOf` is the rule: **this year minus the birth year must be more than 16.** Someone who turns
16 this year may still be 15, so they wait until January.

| | Not asked yet | Under 16 |
|---|---|---|
| Can write | No, they are asked first | No |
| A friend writes to them | It is stored and announced, and shown once they have answered | Refused: *… can't get messages* |
| On answering | | Conversations waiting for them are deleted |
| Friends panel | *New message*, not what it says | Friends, with nothing to open |

## Reading and unread

Conversations open in the friends panel ([`friends.md`](./friends.md)), over the page you are on. They have no address
of their own.

The newest 50, then *Show older messages*. Each conversation stores the newest message each person has seen;
the last one is unread when the other wrote it and you haven't got that far. It counts as seen when its tab is
in front, not when it loads. There are no read receipts.

**Not in the bell.** The friends icon counts people with something unread, and that count is derived from the
conversations, so there is nothing to write or clear. Someone who was away finds it there.

**Live:** each message sends `MessageReceived(fromUserId)` over `/notificationHub`, without the text. The client
refetches, and does so too after a reconnect.

**Their picture in the corner** (`chat-heads.tsx`, 2027-01-01) is how a message shows itself: a round picture at the
bottom right of every page, a quiz being played included, with how many are unread. It replaced a toast.

- Pressing it opens the chat. It stays afterwards, until the X on it is pressed or the app is reloaded.
- The X removes it and marks nothing as read. It is back with their next message, or after a reload while something of
  theirs is unread.
- Four at most, the latest conversation lowest. None while the friends panel is open, which has every chat in it.
- Which ones were opened or removed is kept in memory (`chat-heads-store.ts`); the rest is derived from the
  conversations.

**`Typing…`** shows under their name, in the chat (with three dots after the last message) and in the friends list. While there is text, the client posts
`/typing` at most every 2 seconds; the other side shows it until 3.5 seconds pass without another, or the message
arrives. The timings and the dots are the lobby chat's (`src/lib/typing.ts`, `common/TypingLine.tsx`). It is told only to
a friend who could read the message, and nothing is stored.

## Reporting

*Report* is the flag beside a friend's message: on hover, on focus, always on a touch screen. The reasons are
threatening, sexual or hateful; spam; other. The dialog first says what moderators will see: **that message and
up to 10 before it, from both people.** One open report per person per message.

`MessageReport` is in Postgres and holds that copy. **Dashboard → Reports → Messages** lists the open ones, oldest
first, with how many were upheld against the sender before.

| Decision | Sender | Reporter | The copy |
|---|---|---|---|
| Uphold | Warned in the bell, with the note | Told, with the note | Deleted |
| Reject | Nothing | Told, with the note | Deleted |

A moderator never sees a report about their own message, nor can they decide it. Upholding only warns. To stop
someone, delete their account under *Users*.

## API

All signed in, all acting as the caller; an id in a path is the other person.

| Endpoint | |
|---|---|
| `GET /api/messages` | `age` (`Unknown`, `Allowed`, `TooYoung`) and `conversations`, newest first: who, how many are `unread` (counted up to 100), `lastAt`, and `last`, the message itself, null until a birth year is given |
| `GET /api/messages/{userId}?before=` | Who they are, `closedBecause`, a page of messages oldest first, `hasOlder` |
| `POST /api/messages/{userId}` | `{ text }` |
| `POST /api/messages/{userId}/typing` | Says the caller is writing; does nothing when they couldn't send |
| `PUT /api/messages/{userId}/read` | `{ upTo }`, a message id |
| `PUT /api/messages/birth-year` | `{ birthYear }`, once |
| `POST /api/messages/reports` | `{ messageId, reason, details }` |
| `GET /api/moderation/message-reports?status=` · `POST …/{id}/resolve` | `moderation:manage` |

Someone else's message is the same 404 as one that doesn't exist.

## What happens when a message is sent

1. `Composer` (`conversation.tsx`) posts the text.
2. `MessageService.SendAsync` checks the friendship and the age of both, in Postgres.
3. `MessageRepository.AddAsync` stores the message, then updates the conversation: last message, and seen by its sender.
4. `MessageReceived` goes to the other person's tabs, without the text.
5. Their client refetches. If the chat is open in a tab they are looking at, it marks the message seen.

## Where the code is

Backend, in `OxygenBackend/QuizAPI`:

| File | Holds |
|---|---|
| `Services/Messages/MessageService.cs` | Who can write and read, the age rule, unread |
| `Services/Messages/MessageReportService.cs` | Reporting and deciding |
| `Repositories/MessageRepository.cs` | **The only code that knows MongoDB.** Also the 90 days, and the 503 when it is down |
| `MongoDB/Models/Chat.cs` | `PrivateConversation` (`IsUnreadBy`) and `ChatMessage` |
| `Models/Moderation/MessageReport.cs`, `Repositories/MessageReportRepository.cs` | Reports, in Postgres |
| `Controllers/Messages/`, `DTOs/Messages/` | The HTTP shape. The moderators' routes are in `Controllers/Moderation/ModerationControllers.cs` |
| `Services/AccountClosure/AccountClosureService.cs` | Deletes a closed account's conversations, before anything in Postgres |

Frontend, in `src`:

| File | Holds |
|---|---|
| `features/messages/api/messages.ts` | Every query, mutation and schema |
| `features/messages/typing-store.ts` | Who is typing to you, until it lapses |
| `features/messages/components/chat-heads.tsx` · `chat-heads-store.ts` | The pictures in the corner · which were opened or removed |
| `features/messages/components/conversation.tsx` | The chat: messages, the box, the birth-year question, marking as seen |
| `features/friends/components/friends-lists.tsx` · `friends-panel.tsx` | The list of chats · the panel they open in |
| `features/reports/components/report-dialog.tsx` | *Report*, shared with questions and quizzes |
| `pages/Dashboard/Pages/Reports/MessageReports.tsx` | The moderators' tab |

**Easy to break**

- No name or avatar goes into MongoDB. They are read from Postgres each time, so a rename needs no work here.
- No message query may throw to the error boundary (`throwOnError: false`): MongoDB being down must only cost messages.
- A friendship is asked for when writing, never when reading or reporting, or unfriending would hide what someone wrote.
- The limits are in two places each: 1,000 characters (`ChatMessage.MaxTextLength`, `MAX_MESSAGE_LENGTH`), ten reported
  lines (`MessageReportService.MessagesBefore`, `report-dialog.tsx`), and the rules in the Terms.

Tests: `MessageServiceTests.cs` (on `InMemoryMessageRepository`, so `MessageRepository` itself is only covered
end to end), `conversation.test.tsx`, `chat-heads.test.tsx`, `e2e/messages.spec.ts` (its friends come from `befriendAdults`).
