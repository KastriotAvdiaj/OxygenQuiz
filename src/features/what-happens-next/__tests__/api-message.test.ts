import { describe, expect, it } from "vitest";
import { apiMessage } from "../api/video-cuts";

const failed = (status: number, data: unknown) => ({ isAxiosError: true, response: { status, data } });

describe("apiMessage — why an upload, import or cut failed", () => {
  it("shows the API's own sentence from ProblemDetails, as GlobalExceptionHandler sends it", () => {
    // The waiting limit: hidden behind the fallback until 2026-12-17.
    const quota = failed(429, { status: 429, title: "You have 10 free videos waiting to be used in a question. Save a question with one, or wait a day for them to clear." });
    expect(apiMessage(quota, "The video couldn't be imported. Try another.")).toMatch(/^You have 10 free videos waiting/);

    expect(apiMessage(failed(400, { title: "That file isn't a video we can read." }), "x")).toBe("That file isn't a video we can read.");
    expect(apiMessage(failed(503, { title: "Pexels couldn't be reached.", isCustomMessage: true }), "x")).toBe("Pexels couldn't be reached.");
    expect(apiMessage(failed(400, { message: "Old shape." }), "x")).toBe("Old shape.");
  });

  it("falls back when the server wrote nothing to show", () => {
    expect(apiMessage(failed(500, { title: "An unexpected error occurred." }), "Try another.")).toBe("Try another.");
    expect(apiMessage(new Error("Network Error"), "Try another.")).toBe("Try another.");
  });
});
