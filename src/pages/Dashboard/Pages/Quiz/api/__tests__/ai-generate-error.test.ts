import { describe, expect, it } from "vitest";

import { toAiGenerateError } from "../generate-ai-quiz";

/**
 * What the wizard says when starting a generation fails. Every failure without an AI code used to
 * read "check your connection" — a 400 from production's missing difficulty levels included
 * (2026-12-12), so the reader went looking at their wifi.
 */
const answered = (status: number, data?: unknown, headers: Record<string, string> = {}) => ({
  isAxiosError: true,
  response: { status, data, headers },
});

describe("toAiGenerateError", () => {
  it("keeps the server's own AI error as it is", () => {
    const error = toAiGenerateError(answered(429, { code: "QuotaExceeded", message: "Used up.", retryAfter: "tomorrow" }));

    expect(error.code).toBe("QuotaExceeded");
    expect(error.message).toBe("Used up.");
    expect(error.retryAfter).toBe("tomorrow");
  });

  it("gives a refused request's reason, from model validation", () => {
    const error = toAiGenerateError(
      answered(400, {
        title: "One or more validation errors occurred.",
        errors: { DifficultyNames: ["At least one difficulty name is required."] },
      }),
    );

    expect(error.message).toBe("The server refused the request: At least one difficulty name is required.");
  });

  it("gives a refused request's reason, from a domain rule", () => {
    expect(toAiGenerateError(answered(409, { title: "A generation is already running." })).message).toBe(
      "The server refused the request: A generation is already running.",
    );
  });

  it("says a crash is the server's, not the connection's", () => {
    expect(toAiGenerateError(answered(500, { title: "An unexpected error occurred." })).message).toMatch(
      /^The server hit an error/,
    );
  });

  it.each([502, 503, 504])("says a %i is the server restarting", (status) => {
    expect(toAiGenerateError(answered(status, "<html>Bad gateway</html>")).message).toMatch(/restarting or unavailable/);
  });

  it("says a missing endpoint is the site and the server being different versions", () => {
    expect(toAiGenerateError(answered(404)).message).toMatch(/isn't on the server yet/);
  });

  it("says too many requests, with the wait the server asked for", () => {
    const error = toAiGenerateError(answered(429, undefined, { "retry-after": "30" }));

    expect(error.message).toMatch(/Too many requests/);
    expect(error.retryAfter).toBe("30");
  });

  it("blames the connection only when nothing answered", () => {
    expect(toAiGenerateError({ isAxiosError: true, code: "ERR_NETWORK" }).message).toMatch(/Check your connection/);
  });

  it("says a timeout is a slow server", () => {
    expect(toAiGenerateError({ isAxiosError: true, code: "ECONNABORTED" }).message).toMatch(/took too long/);
  });
});
