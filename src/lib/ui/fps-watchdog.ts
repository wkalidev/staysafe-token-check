// Frame-rate watchdog for the 3D hero: fed one timestamp per rendered frame, it reports "slow" once the scene has
// averaged under the minimum frame rate across a whole window. Pure, so it is tested without a browser.

export const WATCHDOG = {
  /** Below this average the scene is too heavy for the machine. */
  minFps: 30,
  /** Length of one measuring window. */
  windowMs: 3000,
  /** First frames compile shaders and upload geometry; they are not counted. */
  graceMs: 1000,
  /**
   * A gap this long is read as a pause (a sleeping laptop), not as one slow frame. Pauses the scene knows about
   * (tab hidden, hero off screen) are reported with pause().
   */
  pauseMs: 2000,
} as const;

export type WatchdogVerdict = "measuring" | "ok" | "slow";

export function createFpsWatchdog(options: Partial<typeof WATCHDOG> = {}) {
  const { minFps, windowMs, graceMs, pauseMs } = { ...WATCHDOG, ...options };
  let firstAt: number | null = null;
  let lastAt: number | null = null;
  let windowStart: number | null = null;
  let frames = 0;
  let tripped = false;
  let paused = false;

  return {
    /** Rendering stops for a while: the next frame starts a fresh window. */
    pause(): void {
      paused = true;
    },
    frame(now: number): WatchdogVerdict {
      if (tripped) return "slow";
      firstAt ??= now;
      const gap = lastAt === null ? 0 : now - lastAt;
      lastAt = now;
      if (now - firstAt < graceMs) return "measuring";
      if (windowStart === null || paused || gap > pauseMs) {
        paused = false;
        windowStart = now;
        frames = 0;
        return "measuring";
      }
      frames++;
      const elapsed = now - windowStart;
      if (elapsed < windowMs) return "measuring";
      const fps = (frames * 1000) / elapsed;
      windowStart = now;
      frames = 0;
      if (fps < minFps) {
        tripped = true;
        return "slow";
      }
      return "ok";
    },
  };
}
