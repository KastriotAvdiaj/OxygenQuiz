import { ADMIN } from "./support/stack";
import { accountButton, expect, test } from "./support/fixtures";

/**
 * System checks → Email, through the SPA and the API (docs/auth/email-verification.md, "Checking
 * that email arrives"). The suite runs with no Brevo key, so the check must say nothing was sent —
 * which is the finding that matters on a server where every verification email was only logged.
 * Against a real key it sends and follows the message; that half is EmailCheckTests' (backend).
 */
test("an admin checks email and is told no provider is configured", async ({ page, loginPage }) => {
  await loginPage.goto();
  await loginPage.signIn(ADMIN);
  await expect(accountButton(page, ADMIN.username)).toBeVisible();

  await page.goto("/dashboard");
  await page.getByRole("button", { name: "System checks" }).click();
  await expect(page.getByRole("heading", { name: "System checks" })).toBeVisible();

  const to = page.getByLabel("Send a test email to");
  await to.fill("e2e-check@example.com");
  await page.getByRole("button", { name: "Send test email" }).click();

  await expect(page.getByRole("status").filter({ hasText: "No email provider is configured" })).toBeVisible();
});
