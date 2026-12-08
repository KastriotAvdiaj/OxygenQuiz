/**
 * The unit project's setup (vite.config.ts `test.setupFiles`): stand-ins for the browser APIs
 * jsdom doesn't have, which shared components rely on.
 *
 * `ResizeObserver`: Radix measures with it — the tooltip's arrow since 2026-12-08, so a test that
 * only hovers a tooltip would otherwise crash its whole tree. A test that needs to drive resizes
 * can still install its own before rendering.
 */
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
