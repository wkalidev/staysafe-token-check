"use client";

// The 3D hero: a low-poly watchtower on a rock, a shoreline of floating blocks (the chain) and a searchlight that
// sweeps them. Loaded on demand by hero-visual.tsx, desktop only. Everything is built from code primitives: no
// model, texture or font is downloaded, nothing is evaluated from strings (works under the nonce CSP).
//
// It reacts to the checker through hero-signal.ts: while a check runs the beam spins up and locks onto a block,
// and when the result lands that block glows in the verdict's color. Hovering a block lifts it.

import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei/core/Sparkles";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { createFpsWatchdog } from "@/lib/ui/fps-watchdog";
import { VERDICT_GLOW, emitBeamPass, getHeroState, shouldPassHeadline, subscribeHero, type HeroState } from "@/lib/ui/hero-signal";

const LIME = "#b8f400";
const BLOCK_COUNT = 9;
const SHORE_RADIUS = 3.3;
const LAMP_Y = 2.55;
/** The beam points down at the shoreline: its pitch below the horizon. */
const BEAM_PITCH = Math.atan2(LAMP_Y - 0.35, SHORE_RADIUS);
const BEAM_LENGTH = Math.hypot(LAMP_Y, SHORE_RADIUS) + 0.4;

/** Blocks along an arc in front of the tower, angle measured around the vertical axis from +z. */
const BLOCKS = Array.from({ length: BLOCK_COUNT }, (_, i) => {
  const angle = THREE.MathUtils.degToRad(-68 + (136 * i) / (BLOCK_COUNT - 1));
  return { angle, x: Math.sin(angle) * SHORE_RADIUS, z: Math.cos(angle) * SHORE_RADIUS, phase: i * 0.9 };
});

type Palette = { background: string; rock: string; tower: string; block: string; line: string; dust: string };

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    background: v("--background", "#12110e"),
    rock: v("--surface-2", "#23211c"),
    tower: v("--surface", "#1a1915"),
    block: v("--border", "#34312a"),
    line: v("--muted", "#a9a294"),
    dust: v("--foreground", "#f1ece1"),
  };
}

/** The site's colors, re-read when the theme toggle flips data-theme on <html>. */
function usePalette(): Palette {
  const [palette, setPalette] = useState(readPalette);
  useEffect(() => {
    const observer = new MutationObserver(() => setPalette(readPalette()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return palette;
}

function useHeroState(): HeroState {
  return useSyncExternalStore(subscribeHero, getHeroState, getHeroState);
}

/**
 * A soft round light, computed once into a small pixel array (no image file, no canvas): the lamp's bloom and the
 * pool where the beam lands. Used with additive blending, so it only ever adds light.
 */
function useGlowTexture(): THREE.DataTexture {
  const texture = useMemo(() => {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.min(1, Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2));
        const alpha = Math.pow(1 - d, 2.2);
        data.set([255, 255, 255, Math.round(alpha * 255)], (y * size + x) * 4);
      }
    }
    const result = new THREE.DataTexture(data, size, size);
    result.magFilter = THREE.LinearFilter;
    result.minFilter = THREE.LinearFilter;
    result.needsUpdate = true;
    return result;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

/** Fading cone from the lamp: vertex colors thin the lime out along its length (reads as light under additive). */
function beamCone(radius: number, falloff: number): THREE.ConeGeometry {
  const geometry = new THREE.ConeGeometry(radius, BEAM_LENGTH, 24, 8, true);
  geometry.translate(0, -BEAM_LENGTH / 2, 0);
  const positions = geometry.getAttribute("position");
  const colors = new Float32Array(positions.count * 3);
  const color = new THREE.Color(LIME);
  for (let i = 0; i < positions.count; i++) {
    const along = Math.min(1, -positions.getY(i) / BEAM_LENGTH);
    const fade = Math.pow(1 - along * 0.9, falloff);
    colors.set([color.r * fade, color.g * fade, color.b * fade], i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Shortest signed difference between two angles, in radians. */
function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

type Watchdog = ReturnType<typeof createFpsWatchdog>;

function World({ palette, watchdog, onSlow }: { palette: Palette; watchdog: Watchdog | null; onSlow: () => void }) {
  const hero = useHeroState();
  const root = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.MeshStandardMaterial>(null);
  const bloom = useRef<THREE.SpriteMaterial>(null);
  const pool = useRef<THREE.Mesh>(null);
  const poolMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const glowLevels = useRef<number[]>(BLOCKS.map(() => 0));
  const lastPass = useRef(-Infinity);
  const blocks = useRef<(THREE.Mesh | null)[]>([]);
  const chain = useRef<THREE.BufferGeometry>(null);
  const hovered = useRef<number | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const motion = useRef({ angle: -0.6, scanStart: 0, resultAt: 0, target: 4 });

  // Parallax follows the mouse anywhere on the page, not only over the canvas.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 };
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // A new scan picks the block the beam will lock onto; a result starts the glow.
  useEffect(() => {
    const m = motion.current;
    if (hero.phase === "scanning") {
      m.scanStart = performance.now();
      m.target = Math.floor(Math.random() * BLOCK_COUNT);
    } else if (hero.phase === "result") {
      m.resultAt = performance.now();
    }
  }, [hero]);

  // The last verdict's color stays set while its glow fades out, so the block never flips to lime on the way down.
  const glow = useMemo(() => new THREE.Color(LIME), []);
  useEffect(() => {
    if (hero.phase === "result") glow.set(VERDICT_GLOW[hero.verdict]);
  }, [hero, glow]);
  const lime = useMemo(() => new THREE.Color(LIME), []);
  const chainPositions = useMemo(() => new Float32Array(BLOCK_COUNT * 3), []);
  const blockGeometry = useMemo(() => new THREE.BoxGeometry(0.46, 0.46, 0.46), []);
  const blockEdges = useMemo(() => new THREE.EdgesGeometry(blockGeometry), [blockGeometry]);
  // Two nested cones: a brighter core and a wide, faint halo that fades sooner. Together they read as a volume
  // of light rather than a solid shape.
  const beamGeometry = useMemo(() => beamCone(0.8, 1), []);
  const haloGeometry = useMemo(() => beamCone(1.35, 2.2), []);
  const glowTexture = useGlowTexture();
  const scratch = useMemo(() => new THREE.Color(), []);
  useEffect(
    () => () => {
      blockGeometry.dispose();
      blockEdges.dispose();
      beamGeometry.dispose();
      haloGeometry.dispose();
    },
    [blockGeometry, blockEdges, beamGeometry, haloGeometry],
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = performance.now();
    if (watchdog?.frame(now) === "slow") {
      onSlow();
      return;
    }
    const m = motion.current;

    // Gentle tilt toward the mouse.
    if (root.current) {
      root.current.rotation.y = THREE.MathUtils.damp(root.current.rotation.y, pointer.current.x * 0.22, 3, dt);
      root.current.rotation.x = THREE.MathUtils.damp(root.current.rotation.x, pointer.current.y * 0.06, 3, dt);
    }

    // The beam: a slow sweep; while scanning a fast spin, then a lock on the target; after a result it holds the
    // lock for a few seconds and goes back to sweeping.
    const targetAngle = BLOCKS[m.target]!.angle;
    const sinceScan = (now - m.scanStart) / 1000;
    const sinceResult = (now - m.resultAt) / 1000;
    const locked = (hero.phase === "scanning" && sinceScan > 0.9) || (hero.phase === "result" && sinceResult < 4);
    if (locked) {
      m.angle += angleDelta(m.angle, targetAngle) * (1 - Math.exp(-8 * dt));
    } else {
      m.angle += (hero.phase === "scanning" ? 5.5 : 0.65) * dt;
    }
    if (beam.current) beam.current.rotation.y = m.angle;

    // The headline sits to the left of the scene: when the free-sweeping beam faces it, the page shows a faint
    // light pass over the words (at most every eight seconds).
    if (!locked && shouldPassHeadline(m.angle, lastPass.current, now)) {
      lastPass.current = now;
      emitBeamPass();
    }

    const flicker = hero.phase === "scanning" ? 1.6 + Math.sin(now / 60) * 0.6 : 1.2;
    if (lamp.current) lamp.current.emissiveIntensity = flicker;
    if (bloom.current) bloom.current.opacity = 0.32 + (flicker - 1.2) * 0.25;

    // Where the beam meets the shoreline, a faint pool of light on the water.
    if (pool.current) {
      pool.current.position.set(Math.sin(m.angle) * SHORE_RADIUS, 0.03, Math.cos(m.angle) * SHORE_RADIUS);
    }
    if (poolMaterial.current) {
      poolMaterial.current.opacity = locked ? 0.5 : 0.3;
    }

    // Blocks bob on the water, rise when hovered, catch the light as the beam passes, and the target glows in the
    // verdict's color once a result is in.
    const t = state.clock.elapsedTime;
    BLOCKS.forEach((b, i) => {
      const mesh = blocks.current[i];
      if (!mesh) return;
      const lift = hovered.current === i ? 0.32 : 0;
      const y = 0.35 + Math.sin(t * 0.9 + b.phase) * 0.06 + lift;
      mesh.position.y = THREE.MathUtils.damp(mesh.position.y, y, 8, dt);
      mesh.rotation.y = Math.sin(t * 0.4 + b.phase) * 0.15;
      const material = mesh.material as THREE.MeshStandardMaterial;
      const lit = Math.max(0, 1 - Math.abs(angleDelta(m.angle, b.angle)) / 0.3);
      // The verdict glow fades in on the locked block and fades out when the next scan starts, never snaps.
      const levels = glowLevels.current;
      levels[i] = THREE.MathUtils.damp(levels[i]!, hero.phase === "result" && i === m.target ? 1 : 0, 2.2, dt);
      const level = levels[i]!;
      if (hero.phase === "scanning" && locked && i === m.target) {
        material.emissive.copy(lime);
        material.emissiveIntensity = 0.6 + Math.sin(now / 90) * 0.4;
      } else {
        material.emissive.copy(scratch.copy(lime).lerp(glow, level));
        material.emissiveIntensity = lit * 0.55 * (1 - level) + level * (0.9 + Math.sin(t * 3) * 0.2);
      }
      chainPositions[i * 3] = b.x;
      chainPositions[i * 3 + 1] = mesh.position.y;
      chainPositions[i * 3 + 2] = b.z;
    });
    const attribute = chain.current?.getAttribute("position");
    if (attribute) attribute.needsUpdate = true;
  });

  const hover = (i: number | null) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    hovered.current = i;
  };

  return (
    <group ref={root}>
      <fog attach="fog" args={[palette.background, 9, 17]} />
      <ambientLight intensity={0.55} color={palette.dust} />
      <directionalLight position={[4, 6, 5]} intensity={1.1} color="#ffe9c7" />

      {/* The rock and the tower: tapered low-poly shapes, flat shaded. */}
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[1.25, 1.6, 0.5, 7]} />
        <meshStandardMaterial color={palette.rock} flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 1.3, 0]}>
        <cylinderGeometry args={[0.3, 0.52, 2.0, 8]} />
        <meshStandardMaterial color={palette.dust} flatShading roughness={0.9} />
      </mesh>
      {[0.75, 1.45].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.47 - (y - 0.75) * 0.13, 0.48 - (y - 0.75) * 0.13, 0.12, 8]} />
          <meshStandardMaterial color={palette.rock} flatShading roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 2.33, 0]}>
        <cylinderGeometry args={[0.48, 0.48, 0.07, 8]} />
        <meshStandardMaterial color={palette.line} flatShading />
      </mesh>
      <mesh position={[0, LAMP_Y, 0]}>
        <cylinderGeometry args={[0.24, 0.24, 0.36, 8]} />
        <meshStandardMaterial ref={lamp} color={LIME} emissive={LIME} emissiveIntensity={1.2} flatShading />
      </mesh>
      {/* Bloom on the lamp only: one additive sprite, far cheaper than a post-processing pass. */}
      <sprite position={[0, LAMP_Y, 0]} scale={[1.7, 1.7, 1]}>
        <spriteMaterial
          ref={bloom}
          map={glowTexture}
          color={LIME}
          transparent
          opacity={0.32}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>
      <mesh position={[0, 2.88, 0]}>
        <coneGeometry args={[0.36, 0.34, 8]} />
        <meshStandardMaterial color={palette.rock} flatShading />
      </mesh>

      {/* The searchlight: an open cone from the lamp down to the shoreline, additive and see-through. */}
      <group ref={beam} position={[0, LAMP_Y, 0]}>
        <mesh rotation={[-(Math.PI / 2 - BEAM_PITCH), 0, 0]} geometry={beamGeometry}>
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={0.3}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[-(Math.PI / 2 - BEAM_PITCH), 0, 0]} geometry={haloGeometry}>
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={0.1}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
      <mesh ref={pool} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, SHORE_RADIUS]}>
        <planeGeometry args={[1.9, 1.9]} />
        <meshBasicMaterial
          ref={poolMaterial}
          map={glowTexture}
          color={LIME}
          transparent
          opacity={0.3}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* The chain: blocks joined by a thin line that follows their bobbing. */}
      <line>
        <bufferGeometry ref={chain}>
          <bufferAttribute attach="attributes-position" args={[chainPositions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={palette.line} transparent opacity={0.5} />
      </line>
      {BLOCKS.map((b, i) => (
        <mesh
          key={i}
          ref={(el) => {
            blocks.current[i] = el;
          }}
          position={[b.x, 0.35, b.z]}
          onPointerOver={hover(i)}
          onPointerOut={hover(null)}
        >
          <primitive object={blockGeometry} attach="geometry" />
          <meshStandardMaterial color={palette.block} emissive={LIME} emissiveIntensity={0} flatShading roughness={0.7} />
          <lineSegments geometry={blockEdges}>
            <lineBasicMaterial color={palette.line} transparent opacity={0.55} />
          </lineSegments>
        </mesh>
      ))}

      {/* The water: no surface, only faint range rings, like the SVG radar. The canvas stays transparent. */}
      {[SHORE_RADIUS, SHORE_RADIUS + 1.1, 1.9].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[r - 0.012, r + 0.012, 72]} />
          <meshBasicMaterial color={palette.line} transparent opacity={0.28} depthWrite={false} />
        </mesh>
      ))}

      <Sparkles count={36} scale={[8, 3.5, 6]} position={[0, 1.6, 0]} size={1.6} speed={0.25} opacity={0.45} color={palette.dust} />
    </group>
  );
}

/**
 * Renders only while the hero is on screen and the tab is visible; otherwise the frame loop stops. Device pixel
 * ratio is capped at 1.5. With `watch`, a frame-rate watchdog stops the scene for good and calls onSlow when the
 * machine cannot keep it near 30 fps; the parent then goes back to the radar. The WebGL context is disposed and
 * released on unmount.
 */
export function WatchtowerScene({ onReady, onSlow, watch = true }: { onReady: () => void; onSlow: () => void; watch?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<THREE.WebGLRenderer | null>(null);
  const [onScreen, setOnScreen] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [stopped, setStopped] = useState(false);
  const palette = usePalette();
  const watchdog = useMemo(() => (watch ? createFpsWatchdog() : null), [watch]);
  const running = onScreen && pageVisible && !stopped;

  // Paused frames are not slow frames: the watchdog starts a fresh window when rendering resumes.
  useEffect(() => {
    if (!running) watchdog?.pause();
  }, [running, watchdog]);

  useEffect(
    () => () => {
      const gl = renderer.current;
      if (!gl) return;
      gl.dispose();
      gl.forceContextLoss();
    },
    [],
  );

  const reportedSlow = useRef(false);
  const slow = () => {
    if (reportedSlow.current) return;
    reportedSlow.current = true;
    setStopped(true);
    onSlow();
  };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => setOnScreen(entries.some((e) => e.isIntersecting)));
    observer.observe(el);
    const onVisibility = () => setPageVisible(document.visibilityState === "visible");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div ref={host} className="size-full">
      <Canvas
        dpr={[1, 1.5]}
        frameloop={running ? "always" : "never"}
        camera={{ position: [0, 4.9, 12.4], fov: 40 }}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
        onCreated={({ camera, gl }) => {
          renderer.current = gl;
          camera.lookAt(0, 1.0, 0);
          onReady();
        }}
        aria-hidden="true"
      >
        <World palette={palette} watchdog={watchdog} onSlow={slow} />
      </Canvas>
    </div>
  );
}
