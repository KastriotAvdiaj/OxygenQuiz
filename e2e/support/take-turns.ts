import { mkdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Runs `work` while no other worker runs work under the same `name`. A directory is the lock:
 * creating one is atomic on every file system. For the rare test that shares one account's
 * one-at-a-time state with its own repeats (the AI journey, see `collectLeftBehindGeneration`);
 * every other test makes its own data and needs none of this.
 *
 * A lock older than `staleMs` belonged to a worker that died holding it, and is taken over.
 */
export async function takeTurns<T>(
  name: string,
  work: () => Promise<T>,
  staleMs = 120_000,
): Promise<T> {
  const lock = path.join(os.tmpdir(), `oxygenquiz-e2e-${name}.lock`);
  for (;;) {
    try {
      await mkdir(lock);
      break;
    } catch {
      const age = await stat(lock).then(
        (s) => Date.now() - s.mtimeMs,
        () => 0,
      );
      if (age > staleMs) await rm(lock, { recursive: true, force: true });
      else await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  try {
    return await work();
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}
