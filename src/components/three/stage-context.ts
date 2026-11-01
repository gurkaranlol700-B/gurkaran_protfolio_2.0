// Ported from vaid-jewellers src/components/three/stage-context.ts (V4). Changes: also holds the bridge/status types from three/types.ts; the bridge travels by context; no metal transition or turntable controls.

"use client";

import { createContext, useContext } from "react";

/** "high": full dpr cap and shadow resolution. "low": dpr 1, cheaper extras. */
export type QualityTier = "high" | "low";

export type StageStatus =
  /** Not mounted: server render, motion not allowed, gate closed, not yet visible, or no WebGL. */
  "idle" | "loading" | "ready" | "lost" | "error";

/**
 * Everything the WebGL side (Stage) needs from the DOM side (StageShell).
 * StageShell provides it by context, so its children can be a plain scene.
 */
export type StageBridge = {
  motionAllowed: boolean;
  /** False while the stage is scrolled off-screen: rendering pauses. */
  active: boolean;
  /** The first frame is on screen: the poster can fade out. */
  onReady: () => void;
  onContextLost: () => void;
  onContextRestored: () => void;
};

const noop = () => {};

/** A Stage rendered outside StageShell: still, always on screen, nobody listening. */
const STANDALONE_BRIDGE: StageBridge = {
  motionAllowed: false,
  active: true,
  onReady: noop,
  onContextLost: noop,
  onContextRestored: noop,
};

export const StageBridgeContext = createContext<StageBridge>(STANDALONE_BRIDGE);

export function useStageBridge(): StageBridge {
  return useContext(StageBridgeContext);
}

/** Settings the Stage hands down to everything inside the canvas. */
export type StageSettings = {
  tier: QualityTier;
  motionAllowed: boolean;
  /** False while off-screen: nothing should request frames. */
  active: boolean;
};

const DEFAULTS: StageSettings = {
  tier: "high",
  motionAllowed: false,
  active: true,
};

export const StageSettingsContext = createContext<StageSettings>(DEFAULTS);

export function useStageSettings(): StageSettings {
  return useContext(StageSettingsContext);
}
