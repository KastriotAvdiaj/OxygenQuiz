import { expect, test } from "./support/fixtures";
import { uniqueSuffix, type WhatHappensNextSpec } from "./support/api";

/**
 * A What happens next? question from the video's upload to the player's result
 * (docs/quiz/what-happens-next-questions.md, docs/media/video-cuts.md). The seams it crosses: the
 * upload through the API, the server's ffmpeg cut, the question and quiz saves, the play payload
 * carrying the lead-up and the stop frame but never the reveal, and the reveal arriving with the
 * answer.
 *
 * Playwright's Chromium has no H.264 decoder, so the clips can't play here: the player takes a
 * video it can't play as one that has played (WhatHappensNextQuestion, `onError`), which is the
 * path this run goes down. So that the files are checked anyway, the test fetches the clip and the
 * stop frame the payload names. Playback itself is the unit tests' and the stories'.
 */
const question: WhatHappensNextSpec = {
  text: "The test pattern rolls on. What happens next?",
  options: [
    { text: "It turns into colour bars", isCorrect: true },
    { text: "It goes black", isCorrect: false },
    { text: "It freezes forever", isCorrect: false },
    { text: "It plays backwards", isCorrect: false },
  ],
};

test("a player watches a clip stop, picks what happens next, and the clip plays on", async ({ page, admin, player }) => {
  void player; // signed in as a new player
  const quiz = await admin.createWhatHappensNextQuiz(`What happens next ${uniqueSuffix()}`, question);

  // Every play payload the browser is sent, and the reveal the answer brings back — to check the
  // first never held the second. By its URL, not a field name: parts are content-addressed, so a
  // leaked reveal wouldn't announce itself.
  const served: string[] = [];
  let revealUrl: string | undefined;
  page.on("response", async (response) => {
    if (/quizsessions\/.*(next-question|state)/i.test(response.url())) served.push(await response.text());
    if (/quizsessions\/answer$/i.test(response.url())) revealUrl = (await response.json()).revealUrl;
  });

  await page.goto(`/quiz/${quiz.id}/play`);
  await expect(page.getByRole("heading", { level: 2, name: question.text })).toBeVisible();

  // The clip and its stop frame are real files where the payload says — not, say, the SPA's own
  // fallback page. Playback can't show it here (above), so it is fetched. It once wasn't so on disk
  // storage: a cut is made outside any request, its URLs came out relative ("/uploads/…"), and the
  // SPA's origin answered them with index.html — the player skipped straight to the options.
  await expect.poll(() => served.length).toBeGreaterThan(0);
  const payload = served.join("\n");
  for (const [field, type] of [["mediaUrl", /^video\/mp4/], ["stopFrameUrl", /^image\//]] as const) {
    const url = payload.match(new RegExp(`"${field}":"([^"]+)"`))?.[1];
    expect(url, `the play payload's ${field}`).toMatch(/^https?:\/\//);
    const file = await page.request.get(url!);
    expect(file.ok(), `${field} loads`).toBe(true);
    expect(file.headers()["content-type"], `${field} is the file`).toMatch(type);
  }

  // The split: four options over the stopped frame. A page opened by URL has had no gesture, so
  // the browser may refuse to autoplay and ask for a tap — which the player gives, as a real one
  // would. Then this browser finds it can't decode the clip and goes on to the split; without the
  // refusal it finds that straight away. (The clip may also give way while the tap is on screen:
  // either order ends at the options — this test caught the order that once stuck at Tap to start.)
  // Pick, then tap the pick again to lock it in.
  const answer = page.getByRole("button", { name: /It turns into colour bars/ });
  const tapToStart = page.getByRole("button", { name: "Tap to start" });
  await expect(answer.or(tapToStart)).toBeVisible({ timeout: 15_000 });
  if (await tapToStart.isVisible()) await tapToStart.click({ timeout: 2_000 }).catch(() => {}); // gone first: fine
  await expect(answer).toBeEnabled({ timeout: 15_000 });
  await answer.click();
  await answer.click();

  // The reveal came back with the answer, and with it the answer itself: the verdict above it.
  await expect(page.getByText("You got it!")).toBeVisible();
  expect(revealUrl, "the answer's response carries the reveal").toMatch(/\/videos\/[0-9a-f]{64}\.mp4$/);
  expect(served.length).toBeGreaterThan(0);
  for (const body of served) expect(body).not.toContain(revealUrl!);

  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.waitForURL(/\/quiz\/results\//);
  await page.getByRole("tab", { name: "Question Review" }).click();
  await expect(page.getByRole("button", { name: "Watch the whole clip" })).toBeVisible();
});
