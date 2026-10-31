// Ported from vaid-jewellers src/components/three/stage.tsx (V4). Changes: bridge from context, no bloom, opt-in contact shadows, camera/frameloop/tone-mapping/tier props, measure-gated performance sampling, off-screen pause via frameloop.

/**
 * Stage: the kit's R3F canvas (see the Stage component below).
 *
 * Adaptive quality, as in V4: tier "high" renders at dpr [1, 2] on a fine
 * pointer and [1, 1.5] on a coarse (touch) pointer; tier "low" renders at dpr 1.
 * A performance monitor moves between the tiers from measured frame rates.
 *
 * - `initialTier` ("high" | "low"): the tier to start in. Default as in V4:
 *   "low" on a coarse (touch) pointer, "high" on a fine pointer.
 * - `measure` (boolean): do the frames being drawn right now count as
 *   performance samples? Default `frameloop === "always"`. With
 *   frameloop="demand", a scene sets it true while it animates continuously
 *   (e.g. the robot during drag, inertia or follow) and false once it settles.
 *   The monitor is mounted whenever the stage is on screen and motion is
 *   allowed, but samples only while `measure` is true, and it drops the sample
 *   in progress when `measure` turns false, so the gaps of on-demand rendering
 *   never read as a slow GPU.
 */

"use client";

import { ContactShadows } from "@react-three/drei/core/ContactShadows";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { NeutralToneMapping, NoToneMapping } from "three";

import { createPerformanceSampler } from "./performance-sampler";
import {
  StageSettingsContext,
  useStageBridge,
  type QualityTier,
  type StageBridge,
  type StageSettings,
} from "./stage-context";
import { StudioEnvironment } from "./studio-environment";

export type Vec3 = [number, number, number];

export type StageProps = {
  children: ReactNode;
  /**
   * "demand" (default): frames are drawn only when something calls invalidate(),
   * so a settled scene costs nothing. "always": a continuous loop. Either way,
   * rendering stops while the stage is off-screen.
   */
  frameloop?: "always" | "demand";
  /** NeutralToneMapping (default true); false renders untone-mapped. */
  toneMapped?: boolean;
  /** A soft contact shadow under the scene. Default false. */
  contactShadows?: boolean;
  /** Vertical field of view, degrees. Default 30. */
  fov?: number;
  /** Default [0, 0.55, 6.2]: frames a ~2-unit subject at ~60% of the height. */
  cameraPosition?: Vec3;
  /** Point the camera looks at. Default [0, -0.05, 0]. */
  cameraTarget?: Vec3;
  /** Back rim light colour of the studio environment. */
  rimColor?: string;
  /** Optional self-hosted HDR backdrop for the studio environment. */
  hdr?: string;
  /** Starting quality tier. Default "low" on a coarse pointer, "high" otherwise. */
  initialTier?: QualityTier;
  /**
   * Frames drawn now count as performance samples. Default
   * `frameloop === "always"`; a demand-mode scene sets it while it animates.
   */
  measure?: boolean;
};

/** Ink token, oklch(16% 0.01 260), as sRGB: shadows stay on-palette, never grey. */
const SHADOW_COLOR = "#0b0e13";

/** Calls `onReady` once the scene (inside Suspense) has actually been drawn. */
function FirstFrame({ onReady }: { onReady: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const fired = useRef(false);
  useEffect(() => {
    invalidate();
  }, [invalidate]);
  useFrame(() => {
    if (fired.current) return;
    fired.current = true;
    // useFrame runs before the render; report on the next tick, after it is on screen.
    requestAnimationFrame(() => onReady());
  });
  return null;
}

/** Points the camera at the target. */
function Aim({ x, y, z }: { x: number; y: number; z: number }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    camera.lookAt(x, y, z);
    invalidate();
  }, [camera, invalidate, x, y, z]);
  return null;
}

/** Draws a frame whenever rendering resumes (back on screen after a pause). */
function ResumeFrame() {
  const frameloop = useThree((s) => s.frameloop);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (frameloop !== "never") invalidate();
  }, [frameloop, invalidate]);
  return null;
}

/**
 * drei's PerformanceMonitor algorithm (same defaults, flipflops 3 as in V4),
 * sampling only while `measure` is true. A `measure` flip drops the window in
 * progress, even when no frame is drawn in between (demand mode).
 */
function GatedPerformanceMonitor({
  measure,
  onTier,
}: {
  measure: boolean;
  onTier: (tier: QualityTier) => void;
}) {
  const [sampler] = useState(() => createPerformanceSampler({ flipflops: 3 }));
  const measureRef = useRef(measure);
  const onTierRef = useRef(onTier);
  useEffect(() => {
    onTierRef.current = onTier;
  });
  useEffect(() => {
    measureRef.current = measure;
    sampler.discardWindow();
  }, [measure, sampler]);
  useFrame(() => {
    for (const signal of sampler.frame(performance.now(), measureRef.current))
      onTierRef.current(signal === "incline" ? "high" : "low");
  });
  return null;
}

function isCoarsePointer(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: coarse)").matches === true
  );
}

/**
 * The WebGL side of the kit: a transparent canvas with the local studio
 * environment, adaptive resolution and quality, and an optional contact shadow.
 * It reads the bridge StageShell provides (motion allowed, on screen, and the
 * ready / context-loss callbacks), so render it inside <StageShell>, from a
 * module loaded with next/dynamic(..., { ssr: false }).
 */
export function Stage({
  children,
  frameloop = "demand",
  toneMapped = true,
  contactShadows = false,
  fov = 30,
  cameraPosition = [0, 0.55, 6.2],
  cameraTarget = [0, -0.05, 0],
  rimColor,
  hdr,
  initialTier,
  measure = frameloop === "always",
}: StageProps) {
  const bridge = useStageBridge();
  const [coarse] = useState(isCoarsePointer);
  const [tier, setTier] = useState<QualityTier>(
    () => initialTier ?? (coarse ? "low" : "high")
  );
  const maxDpr = coarse ? 1.5 : 2;

  // Null once the Stage unmounts: a late event from the dead canvas (R3F calls
  // forceContextLoss() after unmount) or a queued first-frame callback must not
  // reach the shell.
  const bridgeRef = useRef<StageBridge | null>(bridge);
  useEffect(() => {
    bridgeRef.current = bridge;
    return () => {
      bridgeRef.current = null;
    };
  });

  // Context loss/restore listeners live as long as this Stage, not the canvas.
  const [surface, setSurface] = useState<{
    canvas: HTMLCanvasElement;
    invalidate: () => void;
  } | null>(null);
  useEffect(() => {
    if (!surface) return;
    const { canvas, invalidate } = surface;
    const lost = (event: Event) => {
      // preventDefault tells the browser we will handle a restore.
      event.preventDefault();
      bridgeRef.current?.onContextLost();
    };
    const restored = () => {
      bridgeRef.current?.onContextRestored();
      invalidate();
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
    };
  }, [surface]);

  const settings = useMemo<StageSettings>(
    () => ({
      tier,
      motionAllowed: bridge.motionAllowed,
      active: bridge.active,
    }),
    [tier, bridge.motionAllowed, bridge.active]
  );

  const [px, py, pz] = cameraPosition;
  const camera = useMemo(
    () => ({ fov, position: [px, py, pz] as Vec3, near: 0.1, far: 60 }),
    [fov, px, py, pz]
  );
  const gl = useMemo(
    () => ({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance" as const,
      toneMapping: toneMapped ? NeutralToneMapping : NoToneMapping,
    }),
    [toneMapped]
  );

  // Mounted as in V4 (on screen, motion allowed); it samples only while `measure`.
  const monitoring = bridge.active && bridge.motionAllowed;

  return (
    <Canvas
      dpr={tier === "high" ? [1, maxDpr] : 1}
      frameloop={bridge.active ? frameloop : "never"}
      gl={gl}
      camera={camera}
      resize={{ scroll: false }}
      onCreated={({ gl: renderer, invalidate }) => {
        renderer.setClearColor(0x000000, 0);
        // Shader-log checks cost compile time and surface driver chatter (e.g. D3D
        // "X4122" precision notes) as console warnings; keep them for development.
        renderer.debug.checkShaderErrors =
          process.env.NODE_ENV !== "production";
        setSurface({ canvas: renderer.domElement, invalidate });
      }}
    >
      <StageSettingsContext.Provider value={settings}>
        <Aim x={cameraTarget[0]} y={cameraTarget[1]} z={cameraTarget[2]} />
        <ResumeFrame />
        {monitoring ? (
          <GatedPerformanceMonitor measure={measure} onTier={setTier} />
        ) : null}
        <Suspense fallback={null}>
          <StudioEnvironment rimColor={rimColor} hdr={hdr}>
            {children}
          </StudioEnvironment>
          {contactShadows ? (
            <ContactShadows
              position={[0, -1.12, 0]}
              scale={5}
              far={2.5}
              blur={2.8}
              opacity={0.45}
              color={SHADOW_COLOR}
              resolution={tier === "high" ? 512 : 256}
            />
          ) : null}
          <FirstFrame onReady={() => bridgeRef.current?.onReady()} />
        </Suspense>
      </StageSettingsContext.Provider>
    </Canvas>
  );
}
