"use client";

import { ContactShadows } from "@react-three/drei/core/ContactShadows";
import { useAnimations } from "@react-three/drei/core/useAnimations";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import {
  Box3,
  type AnimationAction,
  Mesh,
  MeshStandardMaterial,
  type Material,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";

import { useStageSettings } from "@/components/three/stage-context";
import { useDispose } from "@/components/three/use-dispose";

import {
  CLIP_AWAKE_MS,
  clipStep,
  fitBounds,
  type Bounds,
} from "./ModelStageMotion";
import type { ModelStageView } from "./ModelStagePresets";
import {
  ModelStageTurntable,
  type TurntableControls,
} from "./ModelStageTurntable";

/** Ink token, oklch(16% 0.01 260), as sRGB: shadows stay on-palette, never grey. */
const SHADOW_COLOR = "#0b0e13";

/**
 * A neutral studio clay for meshes that arrive without materials (AI-generated
 * and scanned models): mid-grey reads on the paper and the night scene alike,
 * and a satin finish lets the softboxes draw the form.
 */
const CLAY = { color: "#8e8c87", roughness: 0.5, metalness: 0 } as const;

/** GLBs are meshopt-compressed; the decoder (WebAssembly, inlined) ships with three. */
function withMeshopt(loader: GLTFLoader) {
  loader.setMeshoptDecoder(MeshoptDecoder);
}

function boundsOf(object: Object3D): Bounds {
  object.updateMatrixWorld(true);
  const box = new Box3().setFromObject(object);
  return { min: box.min.toArray(), max: box.max.toArray() };
}

/** Clay over every mesh, with smooth normals where the file has none. */
function applyClay(root: Object3D, clay: Material) {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    if (!node.geometry.getAttribute("normal"))
      node.geometry.computeVertexNormals();
    node.material = clay;
  });
}

/** Where a looping clip is in its play / park cycle (see ModelStageMotion.clipStep). */
type ClipClock = { awakeUntil: number; prevTime: number; parked: boolean };

/**
 * Loop a clip from its first frame (the poster is captured there, so the
 * poster-to-3D crossfade does not jump), or hold that frame (`hold`). Returns
 * the cleanup. Kept out of the component: three.js objects are mutable by
 * design, and the React Compiler lint expects hook values not to be.
 */
function playFromStart(
  action: AnimationAction | null | undefined,
  clock: ClipClock,
  hold: boolean
): (() => void) | undefined {
  if (!action) return undefined;
  action.reset().play();
  action.paused = hold;
  clock.awakeUntil = performance.now() + CLIP_AWAKE_MS;
  clock.prevTime = 0;
  clock.parked = false;
  return () => {
    action.stop();
  };
}

/** Input arrived: play the clip again for another CLIP_AWAKE_MS. */
function wakeClip(
  action: AnimationAction | null | undefined,
  clock: ClipClock
) {
  clock.awakeUntil = performance.now() + CLIP_AWAKE_MS;
  if (!clock.parked || !action) return;
  clock.parked = false;
  clock.prevTime = 0;
  action.paused = false;
}

/**
 * After a drawn frame: keep asking for frames while the clip plays, and once
 * its awake time is over, park it on frame 0 when the loop next comes round
 * (one last frame draws that pose). Returns true while frames are wanted.
 */
function stepClip(
  action: AnimationAction | null | undefined,
  clock: ClipClock
): boolean {
  if (!action || clock.parked) return false;
  const time = action.time;
  const step = clipStep({
    now: performance.now(),
    awakeUntil: clock.awakeUntil,
    time,
    prevTime: clock.prevTime,
  });
  clock.prevTime = time;
  if (step === "play") return true;
  action.time = 0;
  action.paused = true;
  clock.parked = true;
  return true; // draw the parked pose once
}

export type ModelStageGlbProps = {
  src: string;
  /** Clip to loop (by name). Missing or unknown: the model stands still. */
  animation?: string;
  finish?: "clay";
  view: ModelStageView;
  controlsRef?: RefObject<TurntableControls | null>;
  /** Poster capture: the clip's first frame, held; no input. */
  still?: boolean;
};

/**
 * One GLB on the turntable: loaded with the meshopt decoder, scaled and centred
 * to the stage's framing, standing on a soft ink contact shadow, and looping
 * its animation clip if it has one.
 */
export function ModelStageGlb({
  src,
  animation,
  finish,
  view,
  controlsRef,
  still = false,
}: ModelStageGlbProps) {
  const gltf = useLoader(GLTFLoader, src, withMeshopt);
  const { tier } = useStageSettings();

  // A private copy (skeleton-aware), so two stages could show the same file.
  const scene = useMemo(() => clone(gltf.scene), [gltf.scene]);
  const clay = useMemo(
    () => (finish === "clay" ? new MeshStandardMaterial(CLAY) : null),
    [finish]
  );
  useDispose(clay);
  useLayoutEffect(() => {
    if (clay) applyClay(scene, clay);
  }, [scene, clay]);

  const fit = useMemo(
    () => fitBounds(boundsOf(scene), view.fill),
    [scene, view.fill]
  );

  // The clip plays for a few seconds, then parks on its first frame and the
  // stage sleeps (frames are demand-driven); a touch plays it again.
  const { actions } = useAnimations(gltf.animations, scene);
  const action = animation ? actions[animation] : undefined;
  const clock = useRef<ClipClock>({
    awakeUntil: 0,
    prevTime: 0,
    parked: false,
  });
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(
    () => playFromStart(action, clock.current, still),
    [action, still]
  );
  useFrame(() => {
    if (!still && stepClip(action, clock.current)) invalidate();
  });
  const onActivity = useCallback(
    () => wakeClip(action, clock.current),
    [action]
  );

  const shadowSize = Math.max(fit.radius * 2.6, 1);
  return (
    <>
      <ModelStageTurntable
        controlsRef={controlsRef}
        restYaw={view.yaw}
        interactive={!still}
        onActivity={onActivity}
      >
        <group position={fit.offset} scale={fit.scale}>
          <primitive object={scene} />
        </group>
      </ModelStageTurntable>
      <ContactShadows
        position={[0, fit.bottom - 0.005, 0]}
        scale={shadowSize}
        far={Math.max(-fit.bottom * 1.6, 0.5)}
        blur={2.4}
        opacity={0.42}
        color={SHADOW_COLOR}
        resolution={tier === "high" ? 512 : 256}
      />
    </>
  );
}
