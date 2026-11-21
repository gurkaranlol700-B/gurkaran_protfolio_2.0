"use client";

/**
 * The WebGL side of ModelStage: the kit's Stage with one model on the
 * turntable. Loaded only through next/dynamic(..., { ssr: false }) from
 * ModelStage, so three.js reaches the browser only when a stage mounts.
 */

import { lazy, type RefObject } from "react";

import { Stage } from "@/components/three/stage";

import { cameraFor, type Vec3 } from "./ModelStageMotion";
import type { ModelStagePreset } from "./ModelStagePresets";
import {
  ModelStageTurntable,
  type TurntableControls,
} from "./ModelStageTurntable";

// Each kind of model is its own chunk: a GLB page never downloads the ring's
// refraction shader and BVH, and the ring page never downloads the GLTF loader
// and meshopt decoder. They suspend inside the Stage's Suspense boundary, so
// the poster stays up until the model's first frame.
const ModelStageGlb = lazy(() =>
  import("./ModelStageGlb").then((m) => ({ default: m.ModelStageGlb }))
);
const Ring = lazy(() =>
  import("@/components/three/ring").then((m) => ({ default: m.Ring }))
);

/**
 * The V4 solitaire as V4's showroom showed it: one round brilliant (1 ct) in
 * four claws on a slim 18K yellow-gold band, leaning on the "Nike diagonal".
 */
const SOLITAIRE = {
  metal: "gold18",
  stone: "diamond",
  carat: 1,
  prongs: 4,
  bandWidthMm: 2.4,
  bandThicknessMm: 1.8,
} as const;
const RING_POSE: Vec3 = [0.26, 0, -0.21];

export type ModelStageSceneProps = {
  preset: ModelStagePreset;
  controlsRef?: RefObject<TurntableControls | null>;
  /** Poster capture: the resting pose, the clip's first frame, no input. */
  still?: boolean;
};

export default function ModelStageScene({
  preset,
  controlsRef,
  still = false,
}: ModelStageSceneProps) {
  const { model, view, hdr } = preset;
  // A looping clip draws every frame while on screen; anything else only on demand.
  const animated = model.kind === "glb" && !!model.animation && !still;
  const target: Vec3 = [0, 0, 0];
  return (
    <Stage
      frameloop={animated ? "always" : "demand"}
      cameraPosition={cameraFor(view.elevation)}
      cameraTarget={target}
      hdr={hdr}
    >
      {model.kind === "ring" ? (
        <ModelStageTurntable
          controlsRef={controlsRef}
          restYaw={view.yaw}
          pose={RING_POSE}
          interactive={!still}
        >
          <group scale={view.fill}>
            <Ring {...SOLITAIRE} />
          </group>
        </ModelStageTurntable>
      ) : (
        <ModelStageGlb
          src={model.src}
          animation={model.animation}
          finish={model.finish}
          view={view}
          controlsRef={controlsRef}
          still={still}
        />
      )}
    </Stage>
  );
}
