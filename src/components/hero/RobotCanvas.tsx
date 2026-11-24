"use client";

// Loaded only through next/dynamic(..., { ssr: false }) from RobotStage, and
// only once StageShell lets the 3D mount: three.js, R3F and the GLB stay out
// of the page's first load.

import { useState } from "react";

import { Stage, type Vec3 } from "@/components/three/stage";

import { RobotScene } from "./RobotScene";
import type { RobotDriver } from "./robot-motion";

/**
 * Framing: AI01 stands 2.235 m tall, feet at y 0.05. A long lens (24°) at
 * mid-height keeps the figure close to the flat /specimen silhouette it
 * replaces: it fills the 4:5 stage's height with ~1.5% to spare above the
 * crown, so the head lands over the lower half of headline line 2.
 */
export const ROBOT_FOV = 24;
const MID_HEIGHT = 1.17;
export const ROBOT_CAMERA: Vec3 = [0, MID_HEIGHT, 5.41];
export const ROBOT_TARGET: Vec3 = [0, MID_HEIGHT, 0];

export default function RobotCanvas({ driver }: { driver: RobotDriver }) {
  const [moving, setMoving] = useState(false);
  return (
    <Stage
      frameloop="demand"
      toneMapped
      // "high" even on a touch phone (the kit's default there is "low", dpr
      // 1): the robot draws on demand, so a sharp canvas costs little, and a
      // dpr-1 canvas replacing the 1200x1500 poster looks soft on a 3x screen.
      // The performance monitor still steps it down if moving frames are slow.
      initialTier="high"
      fov={ROBOT_FOV}
      cameraPosition={ROBOT_CAMERA}
      cameraTarget={ROBOT_TARGET}
      measure={moving}
    >
      <RobotScene driver={driver} onMovingChange={setMoving} />
    </Stage>
  );
}
