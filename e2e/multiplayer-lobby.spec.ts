import { expect, test } from "./support/fixtures";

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
