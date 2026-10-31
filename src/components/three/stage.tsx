// Ported from vaid-jewellers src/components/three/stage.tsx (V4). Changes: bridge from context, no bloom, opt-in contact shadows, camera/frameloop/tone-mapping props, off-screen pause via frameloop.

"use client";

import { ContactShadows } from "@react-three/drei/core/ContactShadows";
import { PerformanceMonitor } from "@react-three/drei/core/PerformanceMonitor";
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

import {
  StageSettingsContext,
  useStageBridge,
  type QualityTier,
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
}: StageProps) {
  const bridge = useStageBridge();
  const [coarse] = useState(isCoarsePointer);
  const [tier, setTier] = useState<QualityTier>(coarse ? "low" : "high");
  const maxDpr = coarse ? 1.5 : 2;
  const bridgeRef = useRef(bridge);
  useEffect(() => {
    bridgeRef.current = bridge;
  });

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

  // Measure only while frames flow continuously. On-demand rendering draws in
  // bursts, and the gaps between bursts would read as a slow GPU; there the tier
  // stays at its device default (high on desktop, low on touch).
  const measuring =
    bridge.active && bridge.motionAllowed && frameloop === "always";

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
        const canvas = renderer.domElement;
        canvas.addEventListener("webglcontextlost", (event) => {
          // preventDefault tells the browser we will handle a restore.
          event.preventDefault();
          bridgeRef.current.onContextLost();
        });
        canvas.addEventListener("webglcontextrestored", () => {
          bridgeRef.current.onContextRestored();
          invalidate();
        });
      }}
    >
      <StageSettingsContext.Provider value={settings}>
        <Aim x={cameraTarget[0]} y={cameraTarget[1]} z={cameraTarget[2]} />
        <ResumeFrame />
        {measuring ? (
          <PerformanceMonitor
            flipflops={3}
            onDecline={() => setTier("low")}
            onIncline={() => setTier("high")}
            onFallback={() => setTier("low")}
          />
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
          <FirstFrame onReady={() => bridgeRef.current.onReady()} />
        </Suspense>
      </StageSettingsContext.Provider>
    </Canvas>
  );
}
