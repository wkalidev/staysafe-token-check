import { describe, expect, it, vi } from "vitest";
import { SCENE_MIN_WIDTH, probeSceneEnvironment, shouldLoad3d, type SceneEnvironment } from "@/lib/ui/scene-gate";

const desktop: SceneEnvironment = { finePointer: true, width: 1280, reducedMotion: false, webgl: true, saveData: false };

describe("shouldLoad3d", () => {
  it("loads on a desktop with a mouse, motion allowed and WebGL", () => {
    expect(shouldLoad3d(desktop)).toBe(true);
    expect(shouldLoad3d({ ...desktop, width: SCENE_MIN_WIDTH })).toBe(true);
  });
  it("keeps the SVG radar on phones and tablets", () => {
    expect(shouldLoad3d({ ...desktop, finePointer: false })).toBe(false);
    expect(shouldLoad3d({ ...desktop, width: SCENE_MIN_WIDTH - 1 })).toBe(false);
    expect(shouldLoad3d({ ...desktop, finePointer: false, width: 390 })).toBe(false);
  });
  it("keeps the SVG radar under reduced motion", () => {
    expect(shouldLoad3d({ ...desktop, reducedMotion: true })).toBe(false);
  });
  it("keeps the SVG radar without WebGL or when saving data", () => {
    expect(shouldLoad3d({ ...desktop, webgl: false })).toBe(false);
    expect(shouldLoad3d({ ...desktop, saveData: true })).toBe(false);
  });
});

function fakeWindow(opts: { fine?: boolean; reduced?: boolean; width?: number; gl?: "webgl2" | "webgl" | null | "throw"; saveData?: boolean }) {
  const getContext = vi.fn((kind: string) => {
    if (opts.gl === "throw") throw new Error("blocked");
    return kind === opts.gl ? { getExtension: () => ({ loseContext: vi.fn() }) } : null;
  });
  const createElement = vi.fn(() => ({ getContext }));
  const win = {
    innerWidth: opts.width ?? 1280,
    matchMedia: (q: string) => ({ matches: q.includes("pointer") ? (opts.fine ?? true) : (opts.reduced ?? false) }),
    document: { createElement },
    navigator: { connection: { saveData: opts.saveData ?? false } },
  };
  return { win: win as unknown as Parameters<typeof probeSceneEnvironment>[0], createElement };
}

describe("probeSceneEnvironment", () => {
  it("detects a desktop with WebGL 2 or WebGL 1", () => {
    expect(shouldLoad3d(probeSceneEnvironment(fakeWindow({ gl: "webgl2" }).win))).toBe(true);
    expect(shouldLoad3d(probeSceneEnvironment(fakeWindow({ gl: "webgl" }).win))).toBe(true);
  });
  it("treats a missing or blocked WebGL as no WebGL", () => {
    expect(probeSceneEnvironment(fakeWindow({ gl: null }).win).webgl).toBe(false);
    expect(probeSceneEnvironment(fakeWindow({ gl: "throw" }).win).webgl).toBe(false);
  });
  it("never creates a WebGL context on mobile or under reduced motion", () => {
    for (const opts of [{ fine: false }, { width: 800 }, { reduced: true }, { saveData: true }]) {
      const { win, createElement } = fakeWindow({ ...opts, gl: "webgl2" });
      expect(shouldLoad3d(probeSceneEnvironment(win))).toBe(false);
      expect(createElement).not.toHaveBeenCalled();
    }
  });
});
