import { ADMIN } from "./support/stack";
import { accountButton, expect, test } from "./support/fixtures";
import { uniqueSuffix } from "./support/api";

/**
 * Leaving a saved quiz with unsaved changes asks first. Only new quizzes were guarded until
 * 2027-01-02. The first half matters as much: opening a question rewrites it in the builder, and that
 * must not count as a change.
 */
test("leaving an edited quiz asks first, and an untouched one doesn't", async ({ page, loginPage, admin }) => {
  const title = `Leave guard ${uniqueSuffix()}`;
  const question = `The sky is blue (${uniqueSuffix()})`;
  await admin.createClassicQuiz(title, [{ type: "TrueFalse", text: question, answer: true }]);
  await loginPage.goto();
  await loginPage.signIn(ADMIN);
  await expect(accountButton(page, ADMIN.username)).toBeVisible();

  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: "Leave without saving?" });
  const titleField = page.getByLabel(/^(Quiz )?Title/i);
  // From the list, not by address: Back after a full page load leaves the document, and the browser's own prompt covers that.
  const open = async () => {
    await page.getByRole("row").filter({ hasText: title }).getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("menuitem", { name: /^Edit/ }).click();
    await expect(titleField).toHaveValue(title);
  };
  await page.goto("/dashboard/quizzes");

  await open();
  await page.getByRole("tab", { name: /Question/ }).click();
  await expect(page.getByText(question).first()).toBeVisible();
  await page.getByRole("tab", { name: /^Quiz/ }).click();
  await page.getByRole("button", { name: "Go back" }).click();
  await expect(titleField).toHaveCount(0);

  await open();
  await titleField.fill(`${title} changed`);
  await page.getByRole("button", { name: "Go back" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(titleField).toHaveValue(`${title} changed`);

  await page.getByRole("button", { name: "Go back" }).click();
  await dialog.getByRole("button", { name: "Leave" }).click();
  await expect(titleField).toHaveCount(0);

  // Saving is not leaving.
  await open();
  await titleField.fill(`${title} saved`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(titleField).toHaveCount(0);
  await expect(page.getByText(`${title} saved`).first()).toBeVisible();
});
