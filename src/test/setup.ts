/**
 * The unit project's setup (vite.config.ts `test.setupFiles`): stand-ins for the browser APIs
 * jsdom doesn't have, which shared components rely on.
 *
 * `ResizeObserver`: Radix measures with it — the tooltip's arrow since 2026-12-08, so a test that
 * only hovers a tooltip would otherwise crash its whole tree. A test that needs to drive resizes
 * can still install its own before rendering.
 *
 * `Request`: jsdom replaces `AbortSignal` but not `Request`, and Node's `Request` refuses a signal
 * that isn't its own. React Router builds one on every navigation of a data router, so without this
 * `navigate()` throws and the test stays where it was. Real browsers have one `AbortSignal`.
 * The signal stays readable on the request; aborting it does not cancel a `fetch(request)`.
 */
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const NodeRequest = globalThis.Request;
globalThis.Request = class extends NodeRequest {
  constructor(input: RequestInfo | URL, { signal, ...init }: RequestInit = {}) {
    super(input, init);
    if (signal) Object.defineProperty(this, "signal", { value: signal });
  }
};
