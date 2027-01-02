# Telling a user something

Five places can carry news. Pick one per event, so nothing is counted twice.

| | For | Survives a reload | Code |
|---|---|---|---|
| **Toast** | The result of what the user just did, or something worth interrupting for | No | `useNotifications` (`src/common/Notifications/`) |
| **Bell** | Something that happened while they were doing something else, and that they only need to read or open | Yes, table `Notifications` | `INotificationService` → `NotificationBell.tsx` |
| **Friends icon** | A request to answer or a message to read. It counts the requests and conversations themselves | Yes, derived | [`../auth/friends.md`](../auth/friends.md), [`../auth/messages.md`](../auth/messages.md) |
| **Picture in the corner** | A friend's message, and nothing else. Instead of a toast | While unread, derived | [`../auth/messages.md`](../auth/messages.md) |
| **Reports badges** | A report someone has to handle | Yes, derived | [`../media/moderation.md`](../media/moderation.md) |

**Derive it when you can.** If the thing waiting has its own row, count those rows. A bell notification for it would
have to be cleared as well when it is answered elsewhere, which is why friend requests and messages aren't in the bell.

## The live connection

Every open tab of a signed-in user holds one connection to `/notificationHub`. `NotificationHubListener`
(`src/features/notifications/components/use-notification-hub.ts`) opens it, **mounted once, at the router's root**.
Mounting it again gives every toast twice and counts the tab twice.

| Event (`INotificationClient`) | Sent by | The client |
|---|---|---|
| `ReceiveNotification(notification)` | `NotificationService`, after the row is saved | Refetches the bell; more for some types, below |
| `FriendRequestReceived(fromUsername)` | `FriendService.RequestAsync` | Refetches friends; toast with *Open*, unless the friends panel is open |
| `MessageReceived(fromUserId)` | `MessageService.SendAsync` | Refetches messages; their picture in the corner, unless that chat is open |
| `FriendTyping(fromUserId)` | `MessageService.TypingAsync` | *Typing…*, for 3.5 seconds; nothing to refetch |

- **A push says that something changed; the client fetches what.** No event carries a message's text.
- **A push can be missed** (a closed laptop, an API restart). Friends and messages are refetched on reconnect, the bell
  polls its count every 30 seconds. A new event needs one or the other.
- It retries for as long as the app is open, at most 30 seconds apart.
- The open connections are also what *online* means (`OnlineUsers`, [`../auth/friends.md`](../auth/friends.md)).
- Lobbies and matches use another hub, `/quizHub` ([`../quiz/multiplayer.md`](../quiz/multiplayer.md)); hosted games
  use `/hostedGameHub` ([`../quiz/classroom.md`](../quiz/classroom.md)).

## Types of bell notification

`Type` is a string. Only three make the client do more than show the row. Each is a constant on the server and is
repeated in `use-notification-hub.ts`: change both.

| Type | Sent when | Beyond the bell |
|---|---|---|
| `ai-quiz` | An AI quiz finished or failed (`AiGenerationJobRunner`) | Toast, unless you are on the page it links to |
| `friend` | Someone accepted your request (`FriendService`) | Friend lists refetched |
| `lobby-invite` | A friend invited you (`FriendService`) | Toast with *Join* for 30 seconds; *Join* marks it read. From the bell a dialog asks before joining |
| `media` | A video was cut, or couldn't be (`VideoCutRunner`) | |
| `report`, `warning`, `success` | Reports, copyright notices, an upheld message, a picked quiz (`Services/Moderation`, `MessageReportService`) | |
| `system` | Teacher access decided (`TeacherAccessService`) | |

## Sending one

`CreateAsync(userId, type, title, message)`, or `CreateWithLinkAsync` when pressing it should open something.

- **The link is a path in the app.** Anything else is dropped (`NotificationService.SafeLink`, mirrored by `inAppLink`).
- **Keep the message short.** The bell shows all of it and is the only place it can be read, so shorten what a user
  typed (`ContentReportService.Shorten`). Until 2026-12-29 the bell cut it at two lines, with no way to see the rest.
- A push that fails doesn't fail the call: the row is saved and the bell finds it.

**No bell in the dashboard.** Its header has only the friends icon, so what needs attention there also needs a toast
([`../deployment/known-issues.md`](../deployment/known-issues.md)). In both headers every control but the account
button is round and borderless, filled on hover (Back and Home too, with their word from `sm`).
