import type { Page } from "@playwright/test";
import { ADMIN } from "./support/stack";
import { accountButton, expect, test } from "./support/fixtures";

const say = async (page: Page, to: string, text: string) => {
  const box = page.getByRole("textbox", { name: `Message ${to}` });
  await box.fill(text);
  await box.press("Enter");
  await expect(box).toHaveValue("");
};

/** The friends panel, over whatever page is open. */
const openFriends = async (page: Page) => {
  await page.getByRole("banner").getByRole("button", { name: /^Friends/ }).click();
  return page.getByRole("dialog", { name: "Friends" });
};

/**
 * Two friends write to each other (docs/auth/messages.md). The one suite that runs on a real MongoDB:
 * storing, unread and seen are the store's own queries, and each message crosses the hub.
 */
test("friends write to each other, once each has said how old they are", async ({ browser, admin, page: ana, player }) => {
  const benContext = await browser.newContext();
  try {
    const ben = await admin.createPlayer(benContext);
    await admin.befriend(player, ben);

    await ana.goto("/my-dashboard/friends");
    await ana.getByRole("button", { name: new RegExp(`^${ben.username}.*Say hi`) }).click();
    await ana.getByLabel("What year were you born?").fill("1990");
    await ana.getByRole("button", { name: "Continue" }).click();

    // Ben is somewhere else in the app: a toast and a count, and he is asked before he sees anything.
    const bens = await benContext.newPage();
    await bens.goto("/choose-mode");
    await expect(ana.getByRole("dialog").getByText("Online", { exact: true })).toBeVisible({ timeout: 20_000 });
    await say(ana, ben.username, "Fancy a game?");
    await expect(bens.getByRole("button", { name: "Friends (1 waiting)" })).toBeVisible();
    await bens.getByRole("alert", { name: "New message" }).getByRole("button", { name: "Open" }).click();
    await bens.getByLabel("What year were you born?").fill("1991");
    await expect(bens.getByText("Fancy a game?")).toBeHidden();
    await bens.getByRole("button", { name: "Continue" }).click();
    await expect(bens.getByText("Fancy a game?")).toBeVisible();

    // Both have it open: each line arrives by itself.
    await bens.getByRole("textbox", { name: `Message ${player.username}` }).pressSequentially("In");
    await expect(ana.getByRole("dialog").getByText("Typing…")).toBeVisible();
    await say(bens, player.username, "In five minutes");
    await expect(ana.getByRole("log").getByText("In five minutes")).toBeVisible();
    await say(ana, ben.username, "Great");
    await expect(bens.getByRole("log").getByText("Great")).toBeVisible();

    // Seen: nothing is waiting in the list, nor after a reload.
    await bens.getByRole("button", { name: "Back to friends" }).click();
    await expect(bens.getByRole("dialog", { name: "Friends" }).getByText("Great")).toBeVisible();
    await bens.reload();
    await expect(bens.getByRole("button", { name: "Friends", exact: true })).toBeVisible();
    await expect((await openFriends(bens)).getByText("Great")).toBeVisible();
    expect(new URL(bens.url()).pathname).toBe("/choose-mode");
  } finally {
    await benContext.close();
  }
});

test("a reported message reaches a moderator, who warns the one who sent it", async ({ browser, admin, page: ana, player, loginPage }) => {
  const benContext = await browser.newContext();
  const modContext = await browser.newContext();
  try {
    const ben = await admin.createPlayer(benContext);
    await admin.befriendAdults(player, ben);
    const bens = await benContext.newPage();
    await bens.goto("/choose-mode");
    await (await openFriends(bens)).getByRole("button", { name: new RegExp(`^${player.username}`) }).click();
    await say(bens, player.username, "hello");
    await say(bens, player.username, "something awful");

    // From the dashboard's own header.
    await ana.goto("/my-dashboard/friends");
    await (await openFriends(ana)).getByRole("button", { name: new RegExp(`^${ben.username}`) }).click();
    await ana.getByRole("log").getByText("something awful").hover();
    await ana.getByRole("button", { name: "Report: something awful" }).click();
    await ana.getByRole("radio", { name: "Threatening, sexual or hateful" }).click();
    await ana.getByRole("button", { name: "Send report" }).click();
    await expect(ana.getByRole("dialog", { name: /Report/ })).toBeHidden();

    const mod = await modContext.newPage();
    const login = new (loginPage.constructor as new (page: Page) => typeof loginPage)(mod);
    await login.goto();
    await login.signIn(ADMIN);
    await expect(accountButton(mod, ADMIN.username)).toBeVisible();
    await mod.goto("/dashboard/reports");
    await mod.getByRole("tab", { name: /Messages/ }).click();
    const report = mod.getByRole("listitem", { name: `${ben.username}, reported by ${player.username}` });
    await expect(report.getByText("hello")).toBeVisible();
    await expect(report.getByText("something awful")).toBeVisible();
    await report.getByRole("button", { name: `Uphold and warn ${ben.username}` }).click();
    await expect(report).toBeHidden();

    await bens.goto("/");
    await bens.getByRole("button", { name: /notifications/i }).click();
    await expect(bens.getByText("A message you sent broke the rules")).toBeVisible();
  } finally {
    await benContext.close();
    await modContext.close();
  }
});
