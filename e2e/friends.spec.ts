import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";

const openLobby = async (page: Page) => {
  await page.goto("/multiplayer-menu");
  await page.getByRole("button", { name: /Create Lobby/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create Lobby" }).click();
  await expect(page.getByRole("button", { name: "Choose a quiz" })).toBeVisible();
};

/**
 * Two players become friends (docs/auth/friends.md). Both ways in cross every seam: the request is
 * an HTTP call from one browser, and the other browser hears of it over the notification hub.
 */
test("players who meet in a lobby become friends, and one ends it", async ({ browser, admin, page: host, player }) => {
  const guestContext = await browser.newContext();
  try {
    const guestPlayer = await admin.createPlayer(guestContext);
    await openLobby(host);
    const code = new URL(host.url()).pathname.split("/").pop();
    const guest = await guestContext.newPage();
    await guest.goto(`/multiplayer/join?code=${code}`);

    // The guest arrived after the host, so the host knows them only from the join event.
    await host.getByRole("button", { name: `Add ${guestPlayer.username} as a friend` }).click();
    await expect(host.getByText("Asked", { exact: true })).toBeVisible();
    // No reload: the push is what turns the guest's Add into Accept.
    await guest.getByRole("button", { name: `Accept ${player.username}'s friend request` }).click();
    await expect(host.getByText("Asked", { exact: true })).toBeHidden();

    const later = await guestContext.newPage();
    await later.goto("/my-dashboard/friends");
    const friends = later.getByRole("region", { name: "Online" });
    await expect(friends.getByText(player.username, { exact: true })).toBeVisible();
    await friends.getByRole("button", { name: `More for ${player.username}` }).click();
    await later.getByRole("menuitem", { name: "Remove friend" }).click();
    await later.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(later.getByText("No friends yet.")).toBeVisible();
  } finally {
    await guestContext.close();
  }
});

test("a player asks for a friend by username, and hears when they accept", async ({ browser, admin, page, player }) => {
  const otherContext = await browser.newContext();
  try {
    const other = await admin.createPlayer(otherContext);
    await page.goto("/my-dashboard/friends");
    const name = page.getByLabel("Find a friend or add someone");

    // A typo finds them all the same.
    await name.fill(`${other.username}x`);
    await page.getByRole("button", { name: "Search all players" }).click();
    await expect(page.getByText(/^Nobody is called .* Did you mean:$/)).toBeVisible();
    await page.getByRole("button", { name: `Add ${other.username}`, exact: true }).click();
    await expect(page.getByRole("list", { name: "People found" }).getByText("Asked")).toBeVisible();
    await page.getByRole("button", { name: "Clear" }).click(); // what is typed narrows the lists too
    await expect(page.getByRole("region", { name: "Waiting for an answer" }).getByText(other.username)).toBeVisible();

    // They find it in the header of any page, not in the bell.
    const theirs = await otherContext.newPage();
    await theirs.goto("/choose-mode");
    await theirs.getByRole("button", { name: "Friends (1 waiting)" }).click();
    await theirs.getByRole("button", { name: `Accept ${player.username}` }).click();

    await expect(page.getByRole("region", { name: "Online" }).getByText(other.username, { exact: true })).toBeVisible();
  } finally {
    await otherContext.close();
  }
});

/**
 * The invite reaches a page with no bell, and then a player who is in a lobby of their own: React
 * Router keeps the lobby page mounted between two rooms, so only a real browser shows they moved.
 */
test("a player invites an online friend, from the dashboard and then out of another lobby", async ({ browser, admin, page: host, player }) => {
  const friendContext = await browser.newContext();
  try {
    const friendPlayer = await admin.createPlayer(friendContext);
    await admin.befriend(player, friendPlayer);
    await openLobby(host);
    const friend = await friendContext.newPage();
    await friend.goto("/my-dashboard/friends");
    await expect(friend.getByRole("region", { name: "Online" }).getByText(player.username, { exact: true })).toBeVisible();

    const invite = async () => {
      await host.getByRole("button", { name: "Invite friends" }).click();
      await host.getByRole("button", { name: `Invite ${friendPlayer.username}` }).click();
      await expect(host.getByText("Invited", { exact: true })).toBeVisible();
      await host.keyboard.press("Escape");
    };
    const toast = friend.getByRole("alert", { name: "Come and play" });
    const join = toast.getByRole("button", { name: "Join" });
    const code = new URL(host.url()).pathname.split("/").pop()!;

    await invite();
    await join.click();
    await expect(friend.getByText(code, { exact: true })).toBeVisible();
    await expect(friend.getByText(player.username, { exact: true })).toBeVisible();
    // Asked once the lobby is up: the page load hides everything for a moment, the toast included.
    await expect(toast).toBeHidden();

    // Off to a lobby of their own, and invited back.
    await friend.goto("/");
    await openLobby(friend);
    await invite();
    await join.click();
    await friend.getByRole("dialog").getByRole("button", { name: /^Leave/ }).click();
    await expect(friend.getByText(code, { exact: true })).toBeVisible();
    await expect(friend.getByText(player.username, { exact: true })).toBeVisible();
  } finally {
    await friendContext.close();
  }
});

/** *Play* crosses it all: the hub opens the lobby, the router goes there, and only then is the friend asked. */
test("a player presses Play beside an online friend, and both end up in one lobby", async ({ browser, admin, page: host, player }) => {
  const friendContext = await browser.newContext();
  try {
    const friendPlayer = await admin.createPlayer(friendContext);
    await admin.befriend(player, friendPlayer);
    const friend = await friendContext.newPage();
    await friend.goto("/choose-mode");
    // Their profile, from the Friends page: the one page whose numbers are somebody else's.
    await host.goto("/my-dashboard/friends");
    await host.getByRole("button", { name: new RegExp(`^${friendPlayer.username}`) }).click();
    await expect(host.getByRole("dialog", { name: "Profile" }).getByText("quizzes played")).toBeVisible();

    await host.goto("/choose-mode");
    await host.getByRole("banner").getByRole("button", { name: /^Friends/ }).click();
    await host.getByRole("button", { name: `Play with ${friendPlayer.username}` }).click({ timeout: 20_000 });
    await host.getByRole("dialog", { name: `Play with ${friendPlayer.username}?` }).getByRole("button", { name: "Open lobby" }).click();

    await expect(host.getByRole("button", { name: "Choose a quiz" })).toBeVisible();
    await expect(host.getByRole("dialog")).toBeHidden();
    await friend.getByRole("alert", { name: "Come and play" }).getByRole("button", { name: "Join" }).click();
    await expect(friend.getByText(player.username, { exact: true })).toBeVisible();
    expect(new URL(friend.url()).pathname).toBe(new URL(host.url()).pathname);
  } finally {
    await friendContext.close();
  }
});
