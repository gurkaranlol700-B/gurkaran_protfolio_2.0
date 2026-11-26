"use client";

// Loaded only through next/dynamic(..., { ssr: false }) from RibbonStage,
// and only once the pinned ribbon is one viewport away: three.js and R3F
// stay out of the page's first load, and phones never load them.

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";

import { isCoarsePointer } from "@/components/motion/motion";
import { createPerformanceSampler } from "@/components/three/performance-sampler";

import type { RibbonDriver } from "./ribbon-driver";
import { RibbonScene } from "./RibbonScene";

export type RibbonFrameloop = "always" | "demand" | "never";

export type RibbonCanvasProps = {
  driver: RibbonDriver;
  sourcesFor: () => string[];
  /** "always" only while pinned; "demand" near the screen; "never" off it. */
  frameloop: RibbonFrameloop;
  onReady: () => void;
  onLost: () => void;
  onRestored: () => void;
  onError: () => void;
};

type Tier = "high" | "low";

/**
 * Steps the resolution down when frames are slow (and back up), sampling
 * only while the loop runs every frame: the kit's performance sampler, as
 * the Stage's monitor uses it.
 */
function TierMonitor({ onTier }: { onTier: (tier: Tier) => void }) {
  const [sampler] = useState(() => createPerformanceSampler({ flipflops: 3 }));
  const onTierRef = useRef(onTier);
  useEffect(() => {
    onTierRef.current = onTier;
  });
  useFrame(() => {
    for (const signal of sampler.frame(performance.now(), true))
      onTierRef.current(signal === "incline" ? "high" : "low");
  });
  return null;
}

/**
 * The ribbon's own light canvas (master plan section 12: not the kit's
 * Stage, whose tone mapping and studio HDR would shift the covers'
 * colours). Transparent over the paper, untone-mapped (`flat`), sRGB
 * output, a fixed CSS size (`resize.scroll` off), dpr capped as the kit
 * caps it. Context loss and restore are reported; R3F disposes the
 * renderer and loses its context when this unmounts.
 */
export default function RibbonCanvas({
  driver,
  sourcesFor,
  frameloop,
  onReady,
  onLost,
  onRestored,
  onError,
}: RibbonCanvasProps) {
  const [coarse] = useState(isCoarsePointer);
  const [tier, setTier] = useState<Tier>("high");
  const maxDpr = coarse ? 1.5 : 2;

  // Null once unmounted: a late event from the dead canvas (R3F forces a
  // context loss after unmount) must not reach the stage.
  const callbacks = useRef<{
    onLost: () => void;
    onRestored: () => void;
  } | null>(null);
  useEffect(() => {
    callbacks.current = { onLost, onRestored };
    return () => {
      callbacks.current = null;
    };
  });

  const [surface, setSurface] = useState<{
    canvas: HTMLCanvasElement;
    invalidate: () => void;
  } | null>(null);
  useEffect(() => {
    if (!surface) return;
    const { canvas, invalidate } = surface;
    const lost = (event: Event) => {
      // preventDefault tells the browser we will handle a restore
      event.preventDefault();
      callbacks.current?.onLost();
    };
    const restored = () => {
      callbacks.current?.onRestored();
      invalidate();
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
    };
  }, [surface]);

  const gl = useMemo(
    () => ({
      // the cards' edges are anti-aliased in the shader (the corner mask)
      antialias: false,
      alpha: true,
      powerPreference: "high-performance" as const,
    }),
    []
  );
  const camera = useMemo(
    () => ({
      fov: 30,
      near: 1,
      far: 20000,
      position: [0, 0, 1000] as [number, number, number],
    }),
    []
  );

  return (
    <Canvas
      dpr={tier === "high" ? [1, maxDpr] : 1}
      frameloop={frameloop}
      flat
      gl={gl}
      camera={camera}
      resize={{ scroll: false }}
      style={{ pointerEvents: "none" }}
      onCreated={({ gl: renderer, invalidate }) => {
        renderer.setClearColor(0x000000, 0);
        renderer.debug.checkShaderErrors =
          process.env.NODE_ENV !== "production";
        setSurface({ canvas: renderer.domElement, invalidate });
      }}
    >
      <RibbonScene
        driver={driver}
        sourcesFor={sourcesFor}
        onReady={onReady}
        onError={onError}
      />
      {frameloop === "always" ? <TierMonitor onTier={setTier} /> : null}
    </Canvas>
  );
}
