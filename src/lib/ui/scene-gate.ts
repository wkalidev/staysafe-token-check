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
};

export const SCENE_MIN_WIDTH = 1024;
export const SCENE_MEDIA = `(pointer: fine) and (min-width: ${SCENE_MIN_WIDTH}px)`;

export function shouldLoad3d(env: SceneEnvironment): boolean {
  return env.finePointer && env.width >= SCENE_MIN_WIDTH && !env.reducedMotion && env.webgl && !env.saveData;
}

type ProbeWindow = Pick<Window, "matchMedia" | "innerWidth"> & {
  document: Pick<Document, "createElement">;
  navigator: Navigator & { connection?: { saveData?: boolean } };
};

/** WebGL is checked only when everything else already allows the scene: creating a context is not free. */
export function probeSceneEnvironment(win: ProbeWindow): SceneEnvironment {
  const env: SceneEnvironment = {
    finePointer: win.matchMedia("(pointer: fine)").matches,
    width: win.innerWidth,
    reducedMotion: win.matchMedia("(prefers-reduced-motion: reduce)").matches,
    webgl: false,
    saveData: win.navigator.connection?.saveData === true,
  };
  if (!shouldLoad3d({ ...env, webgl: true })) return env;
  return { ...env, webgl: hasWebgl(win.document) };
}

function hasWebgl(doc: Pick<Document, "createElement">): boolean {
  try {
    const canvas = doc.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return false;
    // Give the probe context back at once; the scene creates its own.
    (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}
