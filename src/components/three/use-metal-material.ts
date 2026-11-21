// Ported from vaid-jewellers src/components/three/use-metal-material.ts (V4). Changes: the re-tint duration is an option (default METAL_TRANSITION_MS) instead of a V4 stage setting.

"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  DoubleSide,
  FrontSide,
  MeshPhysicalMaterial,
  Vector2,
  type Texture,
} from "three";

import { EASE_INOUT } from "./easing";
import {
  lerpMetal,
  METAL_TRANSITION_MS,
  METALS,
  type MetalId,
  type MetalParams,
} from "./metals";
import { useStageSettings } from "./stage-context";

export type MetalMaterialOptions = {
  normalMap?: Texture | null;
  normalScale?: number;
  doubleSided?: boolean;
  /** Re-tint duration when `metal` changes, ms. 0 = instant. Default 600. */
  transitionMs?: number;
};

/**
 * Clearcoat never drops to exactly 0: crossing zero toggles a shader define, and
 * the recompile would hitch the re-tint. A 0.001 coat is invisible.
 */
const MIN_CLEARCOAT = 0.001;

function apply(material: MeshPhysicalMaterial, p: MetalParams) {
  // Preset colours are linear, which is three's working colour space.
  material.color.setRGB(p.color[0], p.color[1], p.color[2]);
  material.metalness = p.metalness;
  material.roughness = p.roughness;
  material.clearcoat = Math.max(MIN_CLEARCOAT, p.clearcoat);
  material.clearcoatRoughness = p.clearcoatRoughness;
  material.envMapIntensity = p.envMapIntensity;
}

function configure(
  material: MeshPhysicalMaterial,
  normalMap: Texture | null,
  normalScale: number,
  doubleSided: boolean
) {
  material.normalMap = normalMap;
  material.normalScale = new Vector2(normalScale, normalScale);
  material.side = doubleSided ? DoubleSide : FrontSide;
  material.needsUpdate = true;
}

/**
 * One physically based metal material that re-tints smoothly (ease-in-out, in
 * linear colour) whenever `metal` changes, or instantly when motion is not
 * allowed. Share the returned material between a piece's meshes.
 */
export function useMetalMaterial(
  metal: MetalId,
  options: MetalMaterialOptions = {}
): MeshPhysicalMaterial {
  const {
    normalMap = null,
    normalScale = 1,
    doubleSided = false,
    transitionMs = METAL_TRANSITION_MS,
  } = options;
  const { motionAllowed } = useStageSettings();
  const invalidate = useThree((s) => s.invalidate);
  const material = useMemo(() => new MeshPhysicalMaterial(), []);
  const current = useRef<MetalParams>(METALS[metal]);
  const anim = useRef<{
    from: MetalParams;
    to: MetalParams;
    start: number | null;
  } | null>(null);

  useLayoutEffect(() => {
    apply(material, current.current);
  }, [material]);

  useLayoutEffect(() => {
    configure(material, normalMap, normalScale, doubleSided);
    invalidate();
  }, [material, normalMap, normalScale, doubleSided, invalidate]);

  useEffect(() => {
    const to = METALS[metal];
    if (!motionAllowed || transitionMs <= 0) {
      anim.current = null;
      current.current = to;
      apply(material, to);
    } else {
      anim.current = { from: current.current, to, start: null };
    }
    invalidate();
  }, [metal, motionAllowed, transitionMs, material, invalidate]);

  useFrame(() => {
    const a = anim.current;
    if (!a) return;
    // Time from the first animated frame, not from the (possibly long-asleep) clock.
    const now = performance.now();
    if (a.start === null) a.start = now;
    const t = Math.min(1, (now - a.start) / transitionMs);
    current.current = lerpMetal(a.from, a.to, EASE_INOUT(t));
    apply(material, current.current);
    if (t >= 1) anim.current = null;
    else invalidate();
  });

  useEffect(() => () => material.dispose(), [material]);

  return material;
}
