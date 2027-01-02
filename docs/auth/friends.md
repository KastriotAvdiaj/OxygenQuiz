# Friends

Two accounts that agreed to be friends, the requests before that, blocks, who is online, and inviting a
friend to your lobby. Built 2026-12-29. Why it is
in Postgres and one row per pair: [ADR 0056](../adr/0056-friendships-live-in-postgres-one-row-per-pair.md).
Writing to a friend: [`messages.md`](./messages.md). Toasts, the bell and the live connection:
[`../development/notifications.md`](../development/notifications.md).

**Changing something? Start at [Where the code is](#where-the-code-is).**

## The rules

| What | What happens |
|---|---|
| Ask | A pending row. The other person gets a toast if they are here, and it waits in their friends panel either way. Asking again changes nothing and announces nothing. |
| Ask someone who already asked you | You are friends: asking back is a yes. |
| Accept | Only the person who was asked can. The one who asked gets a bell notification. |
| Decline, cancel, remove a friend | The row is deleted. **Nobody is told**, and either may ask again. |
| Block | Ends the friendship or request in the same save. They can't ask again, and are told only *You can't send … a friend request*. Not told they were blocked. |
| You blocked them and ask anyway | Refused, and told to unblock first. |
| Guests | The shared guest account can't be asked, and guests have no page. |

A block stops friend requests, and with them invites, messages and seeing each other online. It does not keep anyone
out of a lobby or hide their chat.

**Closing an account** ([`account-closure.md`](./account-closure.md)): during the grace period the person
is missing from everyone's lists and is back if they return. Anonymising deletes their friendships and
blocks, in both directions.

## Where you do it

**One list, in two places** (`friends-lists.tsx`): *Requests*, *Online*, *Offline* and *Not friends any more*, each with
its count, the latest conversation first in each. A row shows the last message and when, *Typing…*, or *Say hi*, and how
many messages are unread. Someone online also has [*Play*](#playing-with-a-friend). Pressing a row opens the chat in
the panel ([`messages.md`](./messages.md)), or on the page below [their profile](#a-friends-profile).

- **The friends panel** (`friends-panel.tsx`) — the people icon beside the bell, in both headers, so on every page
  that has one, lobbies and the dashboard included. It slides in over the page: nobody leaves a lobby to answer
  someone. Its cog goes to the page below.
  - Its number is **requests + people with something unread**. Neither is in the bell, which would count them twice.
  - People you are no longer friends with stay listed while there are messages, so those can be reported.
  - One panel, mounted at the router's root and opened through `useFriendsPanel`. It closes when the path changes:
    a lobby's game starts under it.
  - A quiz being played has no header, so no icon. Their picture in the corner ([`messages.md`](./messages.md)) and
    a toast's *Open* still open the panel there.
- **`/my-dashboard/friends`** — the same list (`manage`) where a row opens the profile, so *Message* is a button beside
  *Play*, with the three-dot menu on each person (*Remove friend*, *Block*), the requests you sent and who you blocked. In the dashboard's nav and the account drawer.
- **Beside a player** in the lobby and on a match's results: *Add* → *Asked*, or *Accept* if they asked
  first (`add-friend-chip.tsx`). Nothing for a friend or someone you blocked. Not on the Duel's end screen;
  the lobby it returns to has it.

## A friend's profile

In the friends panel (`friend-profile.tsx`, 2027-01-01), from a row on the Friends page or the name at the top of a
chat. Back goes to where it was opened from. It shows: online or not, friends since, joined, quizzes played with the
share of correct answers, matches played with the share won. Quizzes are counted as in the person's own statistics
([`../quiz/user-stats-history.md`](../quiz/user-stats-history.md)): finished Classic ones only.

**Friends only.** Anyone else gets a 404 with the same words whether or not the account exists. Email, birth year and
when they last played are left out on purpose: there is no *last seen*.

## Finding someone by name

One box above the list (`friend-search.tsx`). **Typing narrows the list** under it, in the browser. ***Search all
players*, or Enter, asks the server**: the exact name first, then **the closest ones**, five at most. Each has *Add*, or
says what you already have with them. Nobody by that name: *Did you mean*, with the close ones.

- **Close** is up to two typos (one under five letters; swapped neighbours count as one), or a name that starts with
  what was typed. Under three letters only the exact name counts.
- The name someone signed up with finds them after a rename.
- **Not found:** yourself, the guest account, closed accounts, and **anyone who blocked you**, exactly as if nobody
  had the name.
- **The server is asked only when told to, not on every letter**, and 60 times an hour per user
  ([`../development/rate-limiting.md`](../development/rate-limiting.md)): suggesting while typing would let anyone
  list every account.
- The comparison is made in `FriendService.SearchAsync`, over the names of every account about as long. With tens of
  thousands of accounts, move it to PostgreSQL's `pg_trgm`.

## Who is online

**Online means the app is open in some tab**, on any page: each tab holds one `/notificationHub` connection
and `OnlineUsers` counts them per account. In memory, never stored, gone with the process, right for one API
instance as lobbies are ([`../quiz/multiplayer.md`](../quiz/multiplayer.md) §8). Shown to friends only: the
other lists always answer `online: false`. There is no *last seen* and no way to appear offline.

**Nobody is told when a friend comes or goes.** The friends panel, the Friends page and the invite dialog ask when they open and
every 15 seconds while they are up. A push would have to reach every friend on each page reload, and need a
grace period so a reload didn't blink; a list on screen for a minute doesn't earn that.

The connection retries for as long as the app is open. SignalR's own schedule stops after about 40 seconds, so
one API restart would have left everyone offline until they reloaded.

## Playing with a friend

*Play* (`play-button.tsx`), beside everyone online and at the top of a chat:

- **In a lobby** (`currentLobby()` of the multiplayer context, and on its page): invites them there.
- **Anywhere else:** opens a lobby for 4, goes to it, and then invites them.

**A dialog says which of the two first** (2027-01-01): the button is an icon, and either one reaches someone else.

**The invite waits until the router has reached the lobby** (`inviteOnArrival` in the panel's store, sent by
`FriendsPanel`). A page with unsaved work can stop the move, and the friend would be called to a lobby nobody is in.
It is the same invite as below, with the same refusals and the same hourly limit.

## Inviting to a lobby

*Invite friends* in the lobby's Room panel (`invite-friends.tsx`) lists friends who are online and not already
there. Anyone in the lobby can invite, not only the host. The friend gets a toast with *Join*, on any page, for
30 seconds, and a bell notification linking to `/multiplayer/lobby/{code}`. Closing the dialog forgets who was
asked, so a missed invite can be sent again; 60 an hour per user is the limit.

`FriendService.InviteToLobbyAsync` refuses what would be a dead link, and says why: not friends, you left the
lobby, they are already in it, it is full, they went offline. The bell keeps an invite after its lobby has
closed.

**Opening an invite from the bell asks first** (`lobby-invite-dialog.tsx`, 2027-01-01): who invited you, which
room, and that you leave this page or the lobby you are in. The lobby page joins as it loads, so without the
dialog a click on a notification was a join. *Join lobby* checks the room first and says in the dialog if it has
closed or filled up. The toast has no dialog: it already says who and its button is *Join*.

**From one lobby to another:** the leave prompt comes first. The link is the `/multiplayer/lobby/` form
because the prompt guards a change of path, and `?code=` alone doesn't change it. `MultiplayerLobbyPage` is
keyed by room, or React Router would keep the old lobby's page mounted and never join.

## API

`FriendsController`, all signed in, all acting as the caller; an id in a path is always the other person.

| Endpoint | |
|---|---|
| `GET /api/friends` | `friends`, `received`, `sent`, `blocked` — id, name, avatar, date and `online`. Never `UserDTO`, which carries the email. |
| `GET /api/friends/{userId}/profile` | `FriendProfileDTO`; 404 unless you are friends |
| `GET /api/friends/search?name=` | Up to five of `userId`, `username`, `profileImageUrl`, `exact` |
| `POST /api/friends/requests` | `{ userId }` → `{ username, accepted }` |
| `POST /api/friends/requests/{userId}/accept` | |
| `DELETE /api/friends/{userId}` | Decline, cancel or remove, whichever there is |
| `POST /api/friends/{userId}/lobby-invite` | `{ roomCode }`, a lobby the caller is in |
| `PUT` / `DELETE /api/friends/blocks/{userId}` | |

Two requests at the same instant: the key refuses
the second, answered as a 409 *That just changed*.

## Staying current

The panel, its number, the page and every *Add* button read one query (`friendKeys.overview`).
`FriendRequestReceived` (someone asked) and a notification of type `friend` (someone accepted) refresh it, so the other person's *Add* becomes *Accept* without a reload. The push arrives through
`NotificationHubListener`, mounted once at the router's root. The bell mounted it until step 2, so pages
without a bell (the dashboard, a quiz being played) heard nothing.

## Where the code is

Backend, in `OxygenBackend/QuizAPI`:

| File | Holds |
|---|---|
| `Services/Friends/FriendService.cs` | Every rule above: asking, blocking, the name search, lobby invites |
| `Services/Friends/OnlineUsers.cs` | Who is online. Singleton, fed by `Hubs/NotificationHub.cs` |
| `Repositories/FriendRepository.cs` | The queries. Lists leave out closed accounts here |
| `Models/Friends/Friendship.cs` | `Friendship` and `UserBlock`. `Friendship.Key` puts a pair's ids in order; conversations use it too |
| `Controllers/Friends/`, `DTOs/Friends/` | The HTTP shape |
| `Services/AccountClosure/AccountClosureService.cs` | Deletes friendships and blocks when an account is anonymised |

Frontend, in `src`:

| File | Holds |
|---|---|
| `features/friends/api/friends.ts` | Every query and mutation. `relationTo` says what you have with someone |
| `features/friends/friends-panel-store.ts` | `useFriendsPanel`: `openList()`, `openChat(userId)`, `openProfile(userId)`, `close()`, from anywhere, outside React too |
| `features/friends/components/friends-lists.tsx` | The groups and rows, for the panel and the page |
| `features/friends/components/friends-panel.tsx` · `friends-button.tsx` | The panel · the header icon and its number |
| `features/friends/components/friend-search.tsx` | The box: narrows the list, and searches every player |
| `features/friends/components/friend-profile.tsx` | A friend's profile |
| `features/friends/components/play-button.tsx` | *Play*, and the dialog before it |
| `features/friends/components/round-action.tsx` | The round icon buttons on a row, with their tooltip. *Play* is the blue one |
| `features/friends/components/add-friend-chip.tsx` | *Add* beside a player |
| `features/friends/components/friend-menu.tsx` | The three dots, and the confirmation before removing or blocking |
| `pages/UserDashboard/FriendsPage.tsx` | `/my-dashboard/friends`, which is only the list in a card |
| `pages/Quiz/Multiplayer/components/lobby/invite-friends.tsx` | *Invite friends* |

**Easy to break**

- Every mutation refreshes `friendKeys.all` **and** `messageKeys.all`, because who is a friend decides who can write.
- `friendKeys.search` is outside `friendKeys.all` on purpose: each refresh would use up one of the 60 searches.
- A new list or search leaves out closed accounts and the guest, and never shows that someone blocked you.

Tests: `FriendServiceTests.cs`, `friends.test.tsx`, `e2e/friends.spec.ts`. An E2E test that needs two friends
calls `befriend` (`e2e/support/api.ts`).
