import { after } from "next/server";

/**
 * Schedules a non-blocking task after the Next.js response flushes.
 * Falls back to a detached Promise when invoked outside a Next.js request scope (e.g. Vitest).
 */
export function runInBackground(
  taskName: string,
  fn: () => Promise<void>
): void {
  const safeTask = async () => {
    try {
      await fn();
    } catch (error) {
      console.error(`[BACKGROUND_TASK_ERROR] ${taskName}:`, error);
    }
  };

  try {
    after(safeTask);
  } catch {
    void safeTask();
  }
}
