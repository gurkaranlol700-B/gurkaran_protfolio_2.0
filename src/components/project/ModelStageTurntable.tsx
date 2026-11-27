"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import type { Group } from "three";

import {
  createRobotState,
  dragEnd,
  dragMove,
  dragStart,
  nudge,
  reset,
  step,
  type RobotState,
} from "@/components/motion/robot-physics";
import { useStageSettings } from "@/components/three/stage-context";

import {
  attachTurntablePointer,
  nextFrameRequest,
  type Vec3,
} from "./ModelStageMotion";

/** What the DOM side (ModelStage's key handler) can do to the turntable. */
export type TurntableControls = {
  nudge: (deltaRad: number) => void;
  reset: () => void;
};

export type ModelStageTurntableProps = {
  children: ReactNode;
  /** Filled in while mounted, so keyboard input from the DOM can turn the model. */
  controlsRef?: RefObject<TurntableControls | null>;
  /** The model's resting turn about the vertical axis, rad. */
  restYaw?: number;
  /** A fixed tilt the model turns inside (the ring's "hero" lean). */
  pose?: Vec3;
  /** False: no input (poster capture holds the resting pose). Default true. */
  interactive?: boolean;
  /** Called on every input (drag, key): lets an animated model wake up too. */
  onActivity?: () => void;
};

/**
 * "Drag to turn" without OrbitControls: the model (not the camera) turns, so the
 * lighting and the contact shadow stay put, as on a jeweller's turntable. The
 * turn is the kit's robot physics: drag or arrow keys, coast on a flick, and
 * back to the resting pose 2.5 s after the last touch. Frames are requested
 * only while it moves, so a demand-mode stage sleeps when it is still (and
 * through the hold).
 */
export function ModelStageTurntable({
  children,
  controlsRef,
  restYaw = 0,
  pose,
  interactive = true,
  onActivity,
}: ModelStageTurntableProps) {
  const { active } = useStageSettings();
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const frameloop = useThree((s) => s.frameloop);
  const state = useRef<RobotState>(createRobotState());
  const yawGroup = useRef<Group>(null);
  const lastStep = useRef<number | null>(null);
  const wake = useRef<number | null>(null);
  const activity = useRef(onActivity);
  useEffect(() => {
    activity.current = onActivity;
  });

  useEffect(() => {
    if (!interactive) return;
    const update = (fn: (s: RobotState) => RobotState) => {
      state.current = fn(state.current);
      activity.current?.();
      invalidate();
    };
    const detach = attachTurntablePointer(gl.domElement, {
      press: (now) => update((s) => dragStart(s, now)),
      drag: (dx, dtMs, now) => update((s) => dragMove(s, dx, dtMs, now)),
      release: (now) => update((s) => dragEnd(s, now)),
    });
    if (controlsRef)
      controlsRef.current = {
        nudge: (delta) => update((s) => nudge(s, delta, performance.now())),
        reset: () => update(reset),
      };
    return () => {
      detach();
      if (controlsRef) controlsRef.current = null;
    };
  }, [controlsRef, gl, interactive, invalidate]);

  useEffect(
    () => () => {
      if (wake.current !== null) window.clearTimeout(wake.current);
    },
    []
  );

  useFrame(() => {
    const now = performance.now();
    // Time since the last drawn frame; a long demand-mode sleep is clamped by step().
    const dt = lastStep.current === null ? 0 : now - lastStep.current;
    lastStep.current = now;
    state.current = step(state.current, dt, now);
    if (yawGroup.current)
      yawGroup.current.rotation.y = restYaw + state.current.yaw;

    if (wake.current !== null) {
      window.clearTimeout(wake.current);
      wake.current = null;
    }
    // "always" draws every frame anyway (an animated model); "never" is off-screen.
    if (!active || frameloop !== "demand") return;
    const next = nextFrameRequest(state.current, now);
    if (next.type === "frame") invalidate();
    else if (next.type === "wake")
      wake.current = window.setTimeout(() => {
        wake.current = null;
        lastStep.current = performance.now();
        invalidate();
      }, next.at - now);
  });

  const turn = (
    <group ref={yawGroup} rotation={[0, restYaw, 0]}>
      {children}
    </group>
  );
  return pose ? <group rotation={pose}>{turn}</group> : turn;
}
