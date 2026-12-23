import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  FORCE_3D_KEY,
  SCENE_MIN_WIDTH,
  SLOW_3D_KEY,
  isSoftwareRenderer,
  probeSceneEnvironment,
  shouldLoad3d,
  type SceneEnvironment,
} from "@/lib/ui/scene-gate";

const desktop: SceneEnvironment = {
  finePointer: true,
  width: 1280,
  reducedMotion: false,
  webgl: true,
  saveData: false,
  slowGpu: false,
  forced: false,
};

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

type FakeOptions = {
  fine?: boolean;
  reduced?: boolean;
  width?: number;
  gl?: "webgl2" | "webgl" | null | "throw";
  saveData?: boolean;
  /** Unmasked renderer name; undefined means the browser hides WEBGL_debug_renderer_info. */
  renderer?: string;
  session?: Record<string, string>;
};

function fakeWindow(opts: FakeOptions) {
  const UNMASKED = 0x9246;
  const context = {
    getExtension: (name: string) =>
      name === "WEBGL_debug_renderer_info"
        ? opts.renderer === undefined
          ? null
          : { UNMASKED_RENDERER_WEBGL: UNMASKED }
        : { loseContext: vi.fn() },
    getParameter: (p: number) => (p === UNMASKED ? opts.renderer : null),
  };
  const getContext = vi.fn((kind: string) => {
    if (opts.gl === "throw") throw new Error("blocked");
    return kind === opts.gl ? context : null;
  });
  const createElement = vi.fn(() => ({ getContext }));
  const win = {
    innerWidth: opts.width ?? 1280,
    matchMedia: (q: string) => ({ matches: q.includes("pointer") ? (opts.fine ?? true) : (opts.reduced ?? false) }),
    document: { createElement },
    navigator: { connection: { saveData: opts.saveData ?? false } },
    sessionStorage: { getItem: (k: string) => opts.session?.[k] ?? null },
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

describe("software renderers", () => {
  it("recognizes CPU renderers and leaves real GPUs alone", () => {
    for (const name of [
      "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
      "llvmpipe (LLVM 15.0.7, 256 bits)",
      "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "Software Rasterizer",
    ]) {
      expect(isSoftwareRenderer(name)).toBe(true);
    }
    for (const name of [
      "ANGLE (AMD, AMD Radeon(TM) Graphics (0x0000164C) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "Apple M2",
      "",
    ]) {
      expect(isSoftwareRenderer(name)).toBe(false);
    }
  });
  it("keeps the SVG radar when WebGL runs on a software renderer", () => {
    const env = probeSceneEnvironment(fakeWindow({ gl: "webgl2", renderer: "SwiftShader driver" }).win);
    expect(env).toMatchObject({ webgl: true, slowGpu: true });
    expect(shouldLoad3d(env)).toBe(false);
  });
  it("loads on a real GPU, and when the browser hides the renderer name", () => {
    expect(shouldLoad3d(probeSceneEnvironment(fakeWindow({ gl: "webgl2", renderer: "Apple M2" }).win))).toBe(true);
    expect(shouldLoad3d(probeSceneEnvironment(fakeWindow({ gl: "webgl2" }).win))).toBe(true);
  });
  it("stays on the radar for the rest of the session once the watchdog found the scene too slow", () => {
    const { win, createElement } = fakeWindow({ gl: "webgl2", renderer: "Apple M2", session: { [SLOW_3D_KEY]: "1" } });
    expect(shouldLoad3d(probeSceneEnvironment(win))).toBe(false);
    expect(createElement).not.toHaveBeenCalled();
  });
  it("the capture flag forces the 3D path on a software renderer, but never without WebGL or on a phone", () => {
    const session = { [FORCE_3D_KEY]: "1" };
    expect(shouldLoad3d(probeSceneEnvironment(fakeWindow({ gl: "webgl2", renderer: "SwiftShader", session }).win))).toBe(true);
    expect(shouldLoad3d(probeSceneEnvironment(fakeWindow({ gl: null, session }).win))).toBe(false);
    expect(shouldLoad3d(probeSceneEnvironment(fakeWindow({ gl: "webgl2", fine: false, session }).win))).toBe(false);
  });
});

describe("capture script", () => {
  it("forces the 3D hero with the same key the site reads", () => {
    const script = readFileSync("scripts/capture.ts", "utf8");
    expect(script).toContain(`const FORCE_3D_KEY = "${FORCE_3D_KEY}";`);
  });
});
