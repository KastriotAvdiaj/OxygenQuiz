/**
 * "Has this browser been through guide X?" — for the first-run guides (the Associations board's,
 * docs/quiz/associations.md §9.10; the video cut editor's, docs/quiz/what-happens-next-questions.md
 * §6). A per-viewer convenience, so browser storage and nothing more: someone on a new device sees
 * a guide once more and can dismiss it. Not per account and not on the server, on purpose — the
 * worst case of forgetting is seeing a guide again.
 *
 * `localStorage` throws in some privacy modes; any failure reads as "not seen" and writes nothing.
 * In development (`npm run dev`) every guide reads as not seen, so it shows each time and can be
 * worked on without clearing storage. Vite replaces the flag at build time; production never sees it.
 *
 * A notice with a "Don't show this again" box passes `showInDevelopment: false`: ticking the box
 * has to mean it, or the box looks broken.
 */
export function coachFlag(key: string, { showInDevelopment = true }: { showInDevelopment?: boolean } = {}) {
  return {
    seen(): boolean {
      if (import.meta.env.DEV && showInDevelopment) return false;
      try {
        return window.localStorage.getItem(key) === "1";
      } catch {
        return false;
      }
    },
    markSeen(): void {
      try {
        window.localStorage.setItem(key, "1");
      } catch {
        // Not remembered — the guide shows again next time, which is harmless.
      }
    },
  };
}
