"use client";

import { useGLTF } from "@react-three/drei/core/Gltf";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { Group, Material, Mesh, Object3D, WebGLRenderer } from "three";

import { useStageSettings } from "@/components/three/stage-context";
import { useDispose } from "@/components/three/use-dispose";

import { createRobotMaterials, type RobotMaterials } from "./robot-materials";
import {
  BREATH_FRAME_MS,
  BREATH_MAX,
  breath,
  type RobotDriver,
} from "./robot-motion";

/** AI01: meshopt-compressed, `Head` group at the neck pivot, origin at its feet, facing +Z. */
export const ROBOT_URL = "/models/ai01.glb";

type Rig = { model: Object3D; head: Object3D | null };

// three.js objects are mutable by design; these helpers keep the mutations out
// of the component body (the React Compiler lint expects immutable values).

/** A clone of the loaded scene wearing the hero materials. Geometry is shared with the cache. */
function dressRobot(scene: Object3D, materials: RobotMaterials): Rig {
  const model = scene.clone(true);
  model.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const replacement = materials.byName.get((mesh.material as Material).name);
    if (replacement) mesh.material = replacement;
  });
  const head = model.getObjectByName("Head") ?? null;
  // Yaw first, then pitch in the turned head: a gaze, not a tilt.
  if (head) head.rotation.order = "YXZ";
  return { model, head };
}

/**
 * WebGL drawn on the CPU (SwiftShader, llvmpipe, Microsoft Basic Render
 * Driver): a frame of this scene costs ~200 ms there, so ambient motion (the
 * idle breath, pointer follow and gaze) would keep a core busy and starve
 * the page's smooth scroll. Such a device draws only for drag and keys.
 */
export function isSoftwareRenderer(gl: WebGLRenderer): boolean {
  const context = gl.getContext();
  const info = context.getExtension("WEBGL_debug_renderer_info");
  const name = String(
    context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER)
  );
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

function pose(
  body: Group,
  rig: Rig,
  materials: RobotMaterials,
  driver: RobotDriver,
  now: number,
  ambient: boolean
) {
  body.rotation.y = driver.state.yaw;
  rig.head?.rotation.set(driver.head.pitch, driver.head.yaw, 0);
  materials.core.emissiveIntensity = ambient ? breath(now) : BREATH_MAX;
}

type Timers = { breath: number; hold: number };

function clearTimers(timers: Timers) {
  window.clearTimeout(timers.breath);
  window.clearTimeout(timers.hold);
  timers.breath = 0;
  timers.hold = 0;
}

export type RobotSceneProps = {
  driver: RobotDriver;
  /** True while the robot animates every frame (Stage `measure`). */
  onMovingChange: (moving: boolean) => void;
};

/**
 * The robot, on demand: it draws a frame only when something changed. While
 * it moves (follow, drag, inertia, head turn) it asks for the next frame;
 * once settled only the core's breath is drawn, at most 30 fps; a held pose
 * sleeps until one timer at the end of the hold; off-screen or in a hidden
 * tab nothing is drawn at all. On a software rasteriser there is no ambient
 * motion (no breath, no pointer follow): it draws for drag and keys only.
 */
export function RobotScene({ driver, onMovingChange }: RobotSceneProps) {
  const { scene } = useGLTF(ROBOT_URL, false, true);
  const materials = useMemo(() => createRobotMaterials(), []);
  useDispose(materials.all);
  const rig = useMemo(() => dressRobot(scene, materials), [scene, materials]);

  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const ambient = useMemo(() => !isSoftwareRenderer(gl), [gl]);
  const { active } = useStageSettings();
  const body = useRef<Group>(null);
  const timers = useRef<Timers>({ breath: 0, hold: 0 });
  const moving = useRef(false);
  const onScreen = useRef(active);

  useEffect(() => driver.attach(invalidate), [driver, invalidate]);
  useEffect(() => driver.setAmbient(ambient), [driver, ambient]);

  // A frame requested just before the stage left the screen still draws (R3F
  // renders pending frames even in "never"): it must see onScreen false, so
  // the ref is synced before the browser can run one.
  useLayoutEffect(() => {
    onScreen.current = active;
  }, [active]);

  // Off-screen: Stage stops the loop; say so, and drop the pending wake-ups.
  useEffect(() => {
    const pending = timers.current;
    if (!active) {
      clearTimers(pending);
      driver.paused();
    }
    return () => clearTimers(pending);
  }, [active, driver]);

  // A hidden tab draws nothing; coming back draws (and re-arms the breath).
  useEffect(() => {
    const pending = timers.current;
    const onVisibility = () => {
      if (document.hidden) {
        clearTimers(pending);
        driver.paused();
      } else invalidate();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [driver, invalidate]);

  useFrame(() => {
    if (!body.current) return;
    const now = performance.now();
    driver.advance(now);
    pose(body.current, rig, materials, driver, now, ambient);

    const t = timers.current;
    const awake = onScreen.current && !document.hidden;
    const isMoving = awake && driver.isMoving(now);
    window.clearTimeout(t.breath);
    t.breath = 0;
    if (!awake) {
      clearTimers(t);
    } else if (isMoving) {
      window.clearTimeout(t.hold);
      t.hold = 0;
      invalidate();
    } else {
      const holdEnd = driver.holdEnd(now);
      if (holdEnd !== null && !t.hold) {
        t.hold = window.setTimeout(() => {
          t.hold = 0;
          invalidate();
        }, holdEnd - now);
      }
      if (ambient) {
        t.breath = window.setTimeout(() => {
          t.breath = 0;
          invalidate();
        }, BREATH_FRAME_MS);
      }
    }
    driver.frameDrawn(isMoving ? "moving" : awake ? "idle" : "paused");
    if (isMoving !== moving.current) {
      moving.current = isMoving;
      onMovingChange(isMoving);
    }
  });

  return (
    <group ref={body}>
      <primitive object={rig.model} />
    </group>
  );
}

useGLTF.preload(ROBOT_URL, false, true);
