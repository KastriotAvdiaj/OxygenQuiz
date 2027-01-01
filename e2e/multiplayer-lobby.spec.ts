import { expect, test } from "./support/fixtures";
import { SAMPLE_QUESTIONS, sampleQuizTitle } from "./support/sample-quiz";

/**
 * A host in the lobby (docs/quiz/multiplayer.md): opening one and choosing its quiz, across the
 * SPA, the search API and the hub that echoes the pick back.
 */
test("a host opens a lobby, filters the quizzes and picks one", async ({ page, player, sampleQuiz }) => {
  void player; // requested for its effect: this browser is signed in as a new player
  await page.goto("/multiplayer-menu");
  await page.getByRole("button", { name: /Create Lobby/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create Lobby" }).click();

  await page.getByRole("button", { name: "Choose a quiz" }).click();
  const picker = page.getByRole("dialog", { name: "Select a Quiz" });
  const quiz = picker.getByRole("button", { name: new RegExp(`^${sampleQuiz.title}`) });

  await picker.getByRole("searchbox", { name: "Search quizzes" }).fill(sampleQuiz.title);
  await expect(quiz).toBeVisible();

  // Its list floats over the dialog, which locks clicks and scrolling outside itself while open.
  await picker.getByRole("combobox", { name: "Category" }).click();
  const list = page.getByRole("listbox", { name: "Category" });
  await list.hover();
  await page.mouse.wheel(0, 120);
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await page.getByPlaceholder("Search categories…").fill("hist");
  await page.getByRole("option", { name: "History" }).click();
  await expect(picker.getByText("No quizzes found")).toBeVisible();

  await picker.getByRole("combobox", { name: "Category" }).click();
  await page.getByPlaceholder("Search categories…").fill("scie");
  await page.getByRole("option", { name: "Science", exact: true }).click();
  await picker.getByRole("combobox", { name: "Difficulty" }).click();
  await page.getByRole("option", { name: "Easy" }).click();
  await quiz.click();

  await expect(picker).toBeHidden();
  await expect(page.getByText(sampleQuiz.title, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change" })).toBeVisible();
});

/**
 * A player suggests their own Draft and the host plays it (docs/quiz/multiplayer.md §4.6): the
 * suggestion crosses the hub as a chat line, and is what lets the host pick a quiz they can't see.
 */
test("a player suggests their own draft in the chat and the host picks it", async ({ browser, admin, page: host, player }) => {
  void player;
  const guestContext = await browser.newContext();
  try {
    const guestPlayer = await admin.createPlayer(guestContext);
    const draft = await admin.createClassicQuiz(sampleQuizTitle(), SAMPLE_QUESTIONS, guestPlayer);

    await host.goto("/multiplayer-menu");
    await host.getByRole("button", { name: /Create Lobby/ }).click();
    await host.getByRole("dialog").getByRole("button", { name: "Create Lobby" }).click();
    await expect(host.getByRole("button", { name: "Choose a quiz" })).toBeVisible();
    const code = new URL(host.url()).pathname.split("/").pop();

    const guest = await guestContext.newPage();
    await guest.goto(`/multiplayer/join?code=${code}`);
    await guest.getByRole("button", { name: "Suggest a quiz" }).click();
    const picker = guest.getByRole("dialog", { name: "Suggest a Quiz" });
    await picker.getByRole("radio", { name: "My quizzes" }).click();
    await picker.getByRole("button", { name: new RegExp(`^${draft.title}`) }).click();
    await expect(picker).toBeHidden();

    // The chat has a phone copy too, hidden here by CSS.
    await guest.getByPlaceholder("Press enter to send a message").pressSequentially("this one?");
    await expect(host.getByText("is typing")).toBeVisible();

    await host.getByRole("button", { name: `Pick this quiz: ${draft.title}` }).click();

    await expect(host.getByText("Picked", { exact: true })).toBeVisible();
    await expect(host.getByRole("button", { name: "Change" })).toBeVisible();
    await expect(guest.getByText("Selected quiz")).toBeVisible();

    await guest.getByRole("button", { name: "Ready up" }).click();
    await host.getByRole("button", { name: "Ready up" }).click();
    await host.getByRole("button", { name: "Start" }).click();
    await expect(host.getByText(SAMPLE_QUESTIONS[0].text)).toBeVisible();
  } finally {
    await guestContext.close();
  }
});
