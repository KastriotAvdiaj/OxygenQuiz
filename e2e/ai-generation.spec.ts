import { ADMIN } from "./support/stack";
import { accountButton, expect, test } from "./support/fixtures";
import { uniqueSuffix } from "./support/api";
import { takeTurns } from "./support/take-turns";

/**
 * A quiz generated with AI, end to end: the wizard starts a job on the server, the worker runs it,
 * the page polls it, and the questions arrive in the review (docs/quiz/ai-quiz-generation-flow.md
 * §3c). The model is FakeQuizAiProvider — everything else is real.
 *
 * Why it exists: on 2026-12-10 every AI request failed while the API was being built, and the
 * suites passed, because none of them ever called an AI endpoint. Then the week's generation is
 * reopened from *Recent generations*, the way back when the draft is gone.
 *
 * The seeded admin is the only account here that may generate (a verified email), and the server
 * runs one generation per author — so repeats of this test take turns rather than run at once.
 */
test("an admin generates a quiz with AI, reviews it, and reopens it from recent generations", async ({
  page,
  loginPage,
  admin,
}) => {
  test.setTimeout(240_000);
  await takeTurns("ai-generation", async () => {
    await admin.collectLeftBehindGeneration();
    await loginPage.goto();
    await loginPage.signIn(ADMIN);
    await expect(accountButton(page, ADMIN.username)).toBeVisible();

    // The database outlives a run, so the topic is this run's own.
    const topic = `Volcanoes of Iceland ${uniqueSuffix()}`;

    await page.goto("/dashboard/quizzes/create-quiz/ai/topic");
    await page.getByLabel("What's this quiz about?").fill(topic);
    await page.getByRole("button", { name: "Generate quiz" }).click();

    // The stub writes "Sample generated question N?"; the job takes about two seconds.
    await expect(page.getByText("Sample generated question 1?")).toBeVisible({
      timeout: 30_000,
    });

    // Discarded by mistake: the questions leave the browser, but not the server.
    await page.evaluate("window.localStorage.clear()");
    await page.goto("/dashboard/quizzes/create-quiz/ai/topic");
    const recent = page.getByRole("region", { name: "Recent generations" });
    await recent.getByRole("button", { name: new RegExp(topic) }).click();

    await expect(page.getByText("Sample generated question 1?")).toBeVisible({
      timeout: 30_000,
    });
  });
});
