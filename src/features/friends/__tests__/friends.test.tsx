import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
const lobby = vi.hoisted(() => ({ currentLobby: vi.fn(), createSession: vi.fn() }));
vi.mock("@/lib/Auth", () => ({ useUser: () => ({ data: { id: "me", username: "me" } }) }));
vi.mock("@/hooks/useMultiplayer", () => ({ useMultiplayer: () => lobby }));
vi.mock("@/lib/Api-client", () => ({ api: calls, apiErrorMessage: (e: Error) => e.message }));

import { FriendsPage } from "@/pages/UserDashboard/FriendsPage";
import type { ConversationSummary } from "@/features/messages/api/messages";
import type { FoundUser, FriendsOverview } from "../api/friends";
import { AddFriendChip } from "../components/add-friend-chip";
import { FriendsButton } from "../components/friends-button";
import { FriendsPanel } from "../components/friends-panel";
import { useFriendsPanel } from "../friends-panel-store";
import { InviteFriends } from "@/pages/Quiz/Multiplayer/components/lobby/invite-friends";
import { Link, MemoryRouter, useLocation } from "react-router-dom";

const person = (username: string) => ({ userId: `id-${username}`, username, since: "2026-12-01T10:00:00Z", online: false });
const chat = (username: string, over: Partial<ConversationSummary> = {}): ConversationSummary => ({
  userId: `id-${username}`, username, unread: 0, lastAt: "2026-12-01T10:00:00Z",
  last: { id: "m", text: `from ${username}`, mine: false, sentAt: "2026-12-01T10:00:00Z" }, ...over,
});
let messages: { age: string; conversations: ConversationSummary[] } | null;
let found: Record<string, FoundUser[]>;
const answer = (over: Partial<FriendsOverview> = {}) =>
  calls.get.mockImplementation(async (url: string, config?: { params?: { name: string } }) => {
    if (url === "/friends/search") return { data: found[config!.params!.name] ?? [] };
    // A chat opened from the list: what it shows is conversation.test.tsx's business.
    if (url.startsWith("/messages/"))
      return { data: { userId: url.slice(10), username: url.slice(13), age: "Allowed", closedBecause: null, messages: [], hasOlder: false } };
    if (url.endsWith("/profile"))
      return { data: { userId: "id-ona", username: "ona", friendsSince: "2026-12-01T10:00:00Z", joinedAt: "2026-01-05T10:00:00Z", quizzesPlayed: 12, questionsAnswered: 40, correctAnswers: 30, matchesPlayed: 4, matchesWon: 1, matchesTied: 1 } };
    if (url !== "/messages") return { data: { friends: [], received: [], sent: [], blocked: [], ...over } };
    if (!messages) throw new Error("the message store is down");
    return { data: messages };
  });

const show = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>);

beforeEach(() => {
  messages = { age: "Allowed", conversations: [] };
  found = {};
  useFriendsPanel.setState({ isOpen: false, chatWith: null, profileOf: null, inviteOnArrival: null });
  lobby.currentLobby.mockReset().mockReturnValue(null);
  lobby.createSession.mockReset().mockResolvedValue(undefined);
  Object.values(calls).forEach((c) => c.mockReset().mockResolvedValue({ data: {} }));
});

describe("AddFriendChip", () => {
  const chip = <AddFriendChip userId="id-ben" username="ben" />;

  it("asks a player you have nothing with, then says so", async () => {
    answer();
    show(chip);
    const add = await screen.findByRole("button", { name: "Add ben as a friend" });
    answer({ sent: [person("ben")] });
    await userEvent.click(add);
    expect(calls.post.mock.calls[0].slice(0, 2)).toEqual(["/friends/requests", { userId: "id-ben" }]);
    expect(await screen.findByText("Asked")).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("accepts a player who asked first", async () => {
    answer({ received: [person("ben")] });
    show(chip);
    await userEvent.click(await screen.findByRole("button", { name: "Accept ben's friend request" }));
    expect(calls.post).toHaveBeenCalledWith("/friends/requests/id-ben/accept");
  });

  it.each(["friends", "blocked"] as const)("offers nothing for someone in %s", async (list) => {
    answer({ [list]: [person("ben")] });
    const { container } = show(<><AddFriendChip userId="id-cat" username="cat" />{chip}</>);
    await screen.findByRole("button", { name: "Add cat as a friend" }); // the lists have loaded
    expect(container.querySelectorAll("button")).toHaveLength(1);
  });
});

describe("FriendsPage", () => {
  const box = () => screen.getByLabelText("Find a friend or add someone");
  const search = async (name: string) => {
    await userEvent.clear(box());
    await userEvent.type(box(), `${name}{Enter}`);
  };
  const searches = () => calls.get.mock.calls.filter(([url]) => url === "/friends/search");
  const hit = (username: string, exact = false) => ({ userId: `id-${username}`, username, exact });

  it.each([["the store is down", null], ["you are under 16", { age: "TooYoung", conversations: [] }]])(
    "still lists friends, without messages, when %s",
    async (_, state) => {
      answer({ friends: [person("ben")] });
      messages = state;
      show(<FriendsPage />);
      expect(await screen.findByText("ben")).toBeInTheDocument();
      await waitFor(() => expect(calls.get).toHaveBeenCalledWith("/messages", expect.anything()));
      expect(screen.queryByRole("button", { name: "Message ben" })).toBeNull();
    },
  );

  it("shows a failed search beside the field", async () => {
    answer();
    show(<FriendsPage />);
    await userEvent.type(box(), "  {Enter}"); // nothing typed: nothing asked, no error
    expect(screen.queryByRole("alert")).toBeNull();
    calls.get.mockRejectedValue(new Error("Too many requests."));
    await search("ben");
    expect(await screen.findByText("Too many requests.")).toBeInTheDocument();
  });

  it("narrows your friends as you type, and searches everyone only when asked", async () => {
    answer({ friends: [person("Benny"), person("cat")] });
    found = { bne: [hit("ben"), hit("bna")] };
    show(<FriendsPage />);
    await screen.findByText("cat");
    await userEvent.type(box(), "be");
    await waitFor(() => expect(screen.queryByText("cat")).toBeNull());
    expect(screen.getByText("Benny")).toBeInTheDocument();

    await userEvent.clear(box());
    await userEvent.type(box(), "bne");
    expect(searches()).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Search all players" }));
    expect(await screen.findByText("Nobody is called “bne”. Did you mean:")).toBeInTheDocument();

    answer({ sent: [person("ben")] });
    await userEvent.click(screen.getByRole("button", { name: "Add ben" }));
    expect(calls.post.mock.calls[0]).toEqual(["/friends/requests", { userId: "id-ben" }]);
    const list = within(screen.getByRole("list", { name: "People found" }));
    expect(await list.findByText("Asked")).toBeInTheDocument();
    expect(list.getByRole("button", { name: "Add bna" })).toBeInTheDocument();
    expect(searches()).toHaveLength(1); // asking someone doesn't spend another search

    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(box()).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole("list", { name: "People found" })).toBeNull());
  });

  it("says what you already have with whoever it finds", async () => {
    answer({ friends: [person("fay")], received: [person("ray")], blocked: [person("bob")] });
    found = { fay: [hit("fay", true)], ray: [hit("ray", true)], bob: [hit("bob", true)] };
    show(<FriendsPage />);
    await screen.findByRole("region", { name: "Offline" });
    const result = (text: string) =>
      waitFor(() => expect(screen.getByRole("list", { name: "People found" })).toHaveTextContent(text));

    await search("fay");
    await result("fayFriends");
    await search("bob");
    await result("bobBlocked");
    await search("ray");
    await userEvent.click(await screen.findByRole("button", { name: "Accept ray's friend request" }));
    expect(calls.post).toHaveBeenCalledWith("/friends/requests/id-ray/accept");
    await search("zed");
    expect(await screen.findByText("Nobody is called “zed”. Check the spelling.")).toBeInTheDocument();
  });

  it("lists who you asked and who you blocked, with the way back", async () => {
    answer({ sent: [person("sam")], blocked: [person("bob")] });
    show(<FriendsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel request: sam" }));
    expect(calls.delete).toHaveBeenLastCalledWith("/friends/id-sam");
    await userEvent.click(screen.getByRole("button", { name: "Unblock: bob" }));
    expect(calls.delete).toHaveBeenLastCalledWith("/friends/blocks/id-bob");
  });

  it("asks before removing or blocking a friend", async () => {
    answer({ friends: [person("fay")] });
    show(<FriendsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "More for fay" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Block" }));
    const dialog = await screen.findByRole("dialog", { name: "Block fay?" });
    expect(calls.put).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Block" }));
    expect(calls.put).toHaveBeenCalledWith("/friends/blocks/id-fay");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("the friends panel", () => {
  const open = () => show(<><FriendsButton /><FriendsPanel /></>);

  it("counts requests and unread people on its button, and lists who is online first, latest conversation on top", async () => {
    const online = (name: string) => ({ ...person(name), online: true });
    answer({ friends: [person("ann"), online("ona"), person("ben"), online("cat")], received: [person("ray")] });
    messages = {
      age: "Allowed",
      conversations: [
        chat("cat", { unread: 3, lastAt: "2026-12-03T10:00:00Z" }),
        chat("ben", { last: { id: "m", text: "bye", mine: true, sentAt: "2026-12-02T10:00:00Z" }, lastAt: "2026-12-02T10:00:00Z" }),
      ],
    };
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Friends (2 waiting)" }));
    const section = async (name: string) => within(await screen.findByRole("region", { name }));
    const names = (list: { getAllByRole: (role: string) => HTMLElement[] }) =>
      list.getAllByRole("listitem").map((row) => row.querySelector(".font-semibold")?.textContent);
    const here = await section("Online");
    const away = await section("Offline");
    expect(names(here)).toEqual(["cat", "ona"]);
    expect(names(away)).toEqual(["ben", "ann"]);
    expect(here.getByRole("heading")).toHaveTextContent("Online · 2");
    expect(here.getByRole("button", { name: /^cat.*3 new$/ })).toBeInTheDocument();
    expect(here.getByRole("button", { name: /^ona.*Say hi$/ })).toBeInTheDocument();
    expect(away.getByText("You: bye")).toBeInTheDocument();

    const requests = await section("Requests");
    await userEvent.click(requests.getByRole("button", { name: "Accept ray" }));
    expect(calls.post).toHaveBeenLastCalledWith("/friends/requests/id-ray/accept");
    await userEvent.click(requests.getByRole("button", { name: "Decline ray" }));
    expect(calls.delete).toHaveBeenLastCalledWith("/friends/id-ray");

    await userEvent.click(here.getByRole("button", { name: /^cat/ }));
    expect(useFriendsPanel.getState().chatWith).toBe("id-cat");
  });

  it("says only that something is waiting before a birth year is given, and keeps former friends", async () => {
    answer({ friends: [person("cat")] });
    messages = { age: "Unknown", conversations: [chat("cat", { unread: 2, last: null }), chat("old")] };
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Friends (1 waiting)" }));
    expect(await screen.findByRole("button", { name: /^cat.*New message.*2 new$/ })).toBeInTheDocument();
    const former = within(screen.getByRole("region", { name: "Not friends any more" }));
    await userEvent.click(former.getByRole("button", { name: /^old/ }));
    expect(useFriendsPanel.getState().chatWith).toBe("id-old");
  });

  it("gets out of the way when the page changes under it, as when a lobby's game starts", async () => {
    answer();
    useFriendsPanel.setState({ isOpen: true });
    show(<><Link to="/play">go</Link><FriendsPanel /></>);
    await screen.findByRole("dialog", { name: "Friends" });
    fireEvent.click(screen.getByText("go")); // the page behind it takes no real clicks
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("still lists friends while messages are down, with nothing to open", async () => {
    answer({ friends: [person("ben")] });
    messages = null;
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Friends" }));
    expect(await screen.findByText("Messages aren't available right now.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^ben/ })).toBeNull();
  });
});

const confirmPlay = async (title: string, action: string) =>
  userEvent.click(within(await screen.findByRole("dialog", { name: title })).getByRole("button", { name: action }));

describe("Play", () => {
  const Where = () => <p data-testid="path">{useLocation().pathname}</p>;
  const panel = (at: string) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[at]}><FriendsPanel /><Where /></MemoryRouter>
      </QueryClientProvider>,
    );
  beforeEach(() => {
    answer({ friends: [{ ...person("ona"), online: true }, person("off")] });
    useFriendsPanel.setState({ isOpen: true });
  });

  it("is for who is online, and asks them into the lobby you are in", async () => {
    lobby.currentLobby.mockReturnValue("ROOM01");
    panel("/multiplayer/lobby/ROOM01");
    await userEvent.click(await screen.findByRole("button", { name: "Play with ona" }));
    expect(screen.queryByRole("button", { name: "Play with off" })).toBeNull();
    expect(calls.post).not.toHaveBeenCalled(); // says what it will do first
    await confirmPlay("Invite ona?", "Send invite");
    expect(calls.post.mock.calls).toEqual([["/friends/id-ona/lobby-invite", { roomCode: "ROOM01" }]]);
    expect(lobby.createSession).not.toHaveBeenCalled();
  });

  it("opens a lobby when you are in none, and asks them once you are there", async () => {
    lobby.currentLobby.mockReturnValue("OLD001"); // opened, but its page was never reached
    panel("/choose-mode");
    await userEvent.click(await screen.findByRole("button", { name: "Play with ona" }));
    expect(lobby.createSession).not.toHaveBeenCalled();
    await confirmPlay("Play with ona?", "Open lobby");
    const roomCode = lobby.createSession.mock.calls[0][0] as string;
    await waitFor(() => expect(screen.getByTestId("path")).toHaveTextContent(`/multiplayer/lobby/${roomCode}`));
    await waitFor(() => expect(calls.post.mock.calls).toEqual([["/friends/id-ona/lobby-invite", { roomCode }]]));
    expect(useFriendsPanel.getState()).toMatchObject({ isOpen: false, inviteOnArrival: null });
  });

  it("asks nobody when the lobby couldn't be opened", async () => {
    lobby.createSession.mockRejectedValue(new Error("Not connected to server."));
    panel("/choose-mode");
    await userEvent.click(await screen.findByRole("button", { name: "Play with ona" }));
    await confirmPlay("Play with ona?", "Open lobby");
    await waitFor(() => expect(screen.getByRole("button", { name: "Open lobby" })).toBeEnabled()); // to try again
    expect(calls.post).not.toHaveBeenCalled();
    expect(screen.getByTestId("path")).toHaveTextContent("/choose-mode");
  });
});

describe("a friend's profile", () => {
  it("opens from their row on the Friends page, and leads to the chat", async () => {
    answer({ friends: [{ ...person("ona"), online: true }] });
    show(<><FriendsPage /><FriendsPanel /></>);
    await screen.findByRole("button", { name: "Message ona" });
    await userEvent.click(screen.getByRole("button", { name: /^ona/ }));
    const panel = within(await screen.findByRole("dialog", { name: "Profile" }));
    expect(await panel.findByText("75% of answers correct")).toBeInTheDocument();
    expect(panel.getByRole("region", { name: "Matches" })).toHaveTextContent("4matches played25% of matches won");
    await userEvent.click(panel.getByRole("button", { name: "Message" }));
    expect(useFriendsPanel.getState()).toMatchObject({ chatWith: "id-ona", profileOf: null });
  });

  it("goes back to the chat it was opened from, and shows nothing once you aren't friends", async () => {
    answer();
    useFriendsPanel.getState().openChat("id-ona");
    useFriendsPanel.getState().openProfile("id-ona");
    show(<FriendsPanel />);
    expect(await screen.findByText("You're not friends any more.")).toBeInTheDocument();
    expect(screen.queryByText(/of answers correct/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(useFriendsPanel.getState()).toMatchObject({ isOpen: true, chatWith: "id-ona", profileOf: null });
  });
});

describe("InviteFriends", () => {
  const seat = (username: string) => ({ userId: `id-${username}`, username, isHost: false, isReady: false });

  it("offers friends who are online and not here yet, and forgets who was asked once closed", async () => {
    answer({
      friends: [{ ...person("ona"), online: true }, person("off"), { ...person("hal"), online: true }],
      sent: [person("sam")],
    });
    show(<InviteFriends sessionId="ROOM01" participants={[seat("me"), seat("hal")]} />);
    await userEvent.click(screen.getByRole("button", { name: "Invite friends" }));
    await userEvent.click(await screen.findByRole("button", { name: "Invite ona" }));
    expect(calls.post).toHaveBeenCalledWith("/friends/id-ona/lobby-invite", { roomCode: "ROOM01" });
    expect(await screen.findByText("Invited")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Invite / })).toBeNull(); // not off, hal or sam

    await userEvent.keyboard("{Escape}");
    await userEvent.click(await screen.findByRole("button", { name: "Invite friends" }));
    expect(await screen.findByRole("button", { name: "Invite ona" })).toBeInTheDocument();
  });

  it("opens the friends panel when there are none, without leaving the lobby", async () => {
    answer();
    show(<InviteFriends sessionId="ROOM01" participants={[seat("me")]} />);
    await userEvent.click(screen.getByRole("button", { name: "Invite friends" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add someone" }));
    expect(useFriendsPanel.getState().isOpen).toBe(true);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
