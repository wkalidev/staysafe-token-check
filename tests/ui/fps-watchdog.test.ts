import { describe, expect, it } from "vitest";
import { WATCHDOG, createFpsWatchdog } from "@/lib/ui/fps-watchdog";

/** Feeds frames at a steady rate for `ms` from `from`; returns the last verdict and where it stopped. */
function run(dog: ReturnType<typeof createFpsWatchdog>, fps: number, from: number, ms: number) {
  let verdict = dog.frame(from);
  const step = 1000 / fps;
  let t = from;
  for (; t < from + ms; t += step) {
    verdict = dog.frame(t);
    if (verdict === "slow") break;
  }
  return { verdict, at: t };
}

describe("fps watchdog", () => {
  it("lets a smooth scene run", () => {
    const dog = createFpsWatchdog();
    expect(run(dog, 60, 0, 10_000).verdict).not.toBe("slow");
  });
  it("trips after about three seconds under 30 fps", () => {
    const dog = createFpsWatchdog();
    const { verdict, at } = run(dog, 12, 0, 10_000);
    expect(verdict).toBe("slow");
    expect(at).toBeGreaterThanOrEqual(WATCHDOG.graceMs + WATCHDOG.windowMs);
    expect(at).toBeLessThan(WATCHDOG.graceMs + WATCHDOG.windowMs + 500);
    expect(dog.frame(at + 16)).toBe("slow"); // stays tripped
  });
  it("does not count the first second, while shaders compile", () => {
    const dog = createFpsWatchdog();
    expect(run(dog, 5, 0, 900).verdict).toBe("measuring");
    expect(run(dog, 60, 1000, 8000).verdict).not.toBe("slow");
  });
  it("starts the window over after a pause (tab hidden, hero off screen)", () => {
    const dog = createFpsWatchdog();
    run(dog, 60, 0, 2500);
    dog.pause();
    // Rendering stopped for a second, then resumed smoothly: the gap is not read as a slow frame.
    expect(run(dog, 60, 3500, 6000).verdict).not.toBe("slow");
    // A long unannounced gap (a sleeping laptop) is a pause too.
    expect(run(dog, 60, 60_000, 6000).verdict).not.toBe("slow");
  });
  it("trips on a scene that crawls at a few frames a second", () => {
    expect(run(createFpsWatchdog(), 8, 0, 8000).verdict).toBe("slow");
    expect(run(createFpsWatchdog(), 3, 0, 8000).verdict).toBe("slow");
  });
});
