// Whether the 3D hero may load. Pure decision plus a browser probe, so the rules are testable without a browser.
// Everywhere the answer is no, the server-rendered SVG radar stays.

export type SceneEnvironment = {
  /** A mouse or trackpad: (pointer: fine). */
  finePointer: boolean;
  /** Viewport width in CSS pixels. */
  width: number;
  /** (prefers-reduced-motion: reduce). */
  reducedMotion: boolean;
  /** A WebGL context could be created. */
  webgl: boolean;
  /** The user asked to save data (Save-Data / navigator.connection.saveData). */
  saveData: boolean;
  /**
   * The GPU cannot carry the scene: WebGL runs on a software renderer (SwiftShader, llvmpipe, Microsoft Basic
   * Render Driver...), or the frame-rate watchdog already sent this session back to the radar.
   */
  slowGpu: boolean;
  /** Set only by the README capture script (sessionStorage): show the 3D hero even on a software renderer. */
  forced: boolean;
};

export const SCENE_MIN_WIDTH = 1024;
export const SCENE_MEDIA = `(pointer: fine) and (min-width: ${SCENE_MIN_WIDTH}px)`;

/** sessionStorage key the capture script sets to force the 3D path in its own browser context. */
export const FORCE_3D_KEY = "staysafe:force-3d";
/** sessionStorage key set when the watchdog found the scene too slow: no 3D again for this session. */
export const SLOW_3D_KEY = "staysafe:3d-too-slow";

export function shouldLoad3d(env: SceneEnvironment): boolean {
  const base = env.finePointer && env.width >= SCENE_MIN_WIDTH && !env.reducedMotion && env.webgl && !env.saveData;
  return base && (env.forced || !env.slowGpu);
}

/** WebGL renderer names that mean the GPU work is done on the CPU. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|basic render driver|software|mesa offscreen/i;

export function isSoftwareRenderer(renderer: string): boolean {
  return SOFTWARE_RENDERER.test(renderer);
}

type ProbeWindow = Pick<Window, "matchMedia" | "innerWidth"> & {
  document: Pick<Document, "createElement">;
  navigator: Navigator & { connection?: { saveData?: boolean } };
  sessionStorage?: Pick<Storage, "getItem">;
};

function sessionFlag(win: ProbeWindow, key: string): boolean {
  try {
    return win.sessionStorage?.getItem(key) === "1";
  } catch {
    return false; // storage blocked
  }
}

/** WebGL is checked only when everything else already allows the scene: creating a context is not free. */
export function probeSceneEnvironment(win: ProbeWindow): SceneEnvironment {
  const env: SceneEnvironment = {
    finePointer: win.matchMedia("(pointer: fine)").matches,
    width: win.innerWidth,
    reducedMotion: win.matchMedia("(prefers-reduced-motion: reduce)").matches,
    webgl: false,
    saveData: win.navigator.connection?.saveData === true,
    slowGpu: sessionFlag(win, SLOW_3D_KEY),
    forced: sessionFlag(win, FORCE_3D_KEY),
  };
  if (!shouldLoad3d({ ...env, webgl: true })) return env;
  const gl = probeWebgl(win.document);
  return { ...env, webgl: gl.webgl, slowGpu: env.slowGpu || gl.software };
}

function probeWebgl(doc: Pick<Document, "createElement">): { webgl: boolean; software: boolean } {
  try {
    const canvas = doc.createElement("canvas");
    const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return { webgl: false, software: false };
    // The unmasked renderer name, where the browser exposes it; when it does not, we cannot tell and allow the
    // scene (the frame-rate watchdog still catches a slow machine).
    let renderer = "";
    const info = gl.getExtension("WEBGL_debug_renderer_info") as { UNMASKED_RENDERER_WEBGL: number } | null;
    if (info && typeof gl.getParameter === "function") renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "");
    // Give the probe context back at once; the scene creates its own.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return { webgl: true, software: isSoftwareRenderer(renderer) };
  } catch {
    return { webgl: false, software: false };
  }
}
