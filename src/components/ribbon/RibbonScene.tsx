"use client";

import { useFrame, useThree } from "@react-three/fiber";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  PlaneGeometry,
  type Mesh,
  type PerspectiveCamera,
  type ShaderMaterial,
  type Texture,
  type WebGLRenderer,
} from "three";

import { useDispose } from "@/components/three/use-dispose";

import type { RibbonDriver } from "./ribbon-driver";
import {
  VEL_DAMPING,
  VEL_EPSILON,
  cardCentre,
  dampTo,
  isCardVisible,
  velocityShift,
  type RibbonLayout,
} from "./ribbon-math";
import {
  createCardMaterial,
  createCoverTexture,
  createSharedUniforms,
  type SharedUniforms,
} from "./ribbon-shader";
import { loadAll } from "./ribbon-textures";

export type RibbonSceneProps = {
  driver: RibbonDriver;
  /** Card i's texture source, read when the scene mounts. */
  sourcesFor: () => string[];
  /** Every texture is on the GPU and a frame with them is on screen. */
  onReady: () => void;
  /** A cover failed to decode: the DOM ribbon stays. */
  onError: () => void;
};

type Motion = { last: number; vel: number; ready: boolean };

// three.js objects are mutable by design; these helpers keep the mutations
// out of the component body (the React Compiler lint expects immutable
// values), as RobotScene does.

/** Point the camera so z = 0 draws 1:1 from `distance` px away. */
function fitCamera(
  camera: PerspectiveCamera,
  shared: SharedUniforms,
  layout: RibbonLayout
) {
  camera.fov = layout.fov;
  camera.position.set(0, 0, layout.distance);
  camera.near = Math.max(1, layout.distance * 0.05);
  camera.far = layout.distance + layout.radius * 2 + layout.cardW;
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  shared.uRadius.value = layout.radius;
  shared.uSize.value.set(layout.cardW, layout.cardH);
}

/**
 * One frame: each card at its flat x (the shader bends it), cards past the
 * band hidden, uVel easing toward the offset's clamped velocity. Returns
 * true while uVel is still settling (another frame is needed).
 */
function step(
  meshes: readonly (Mesh | null)[],
  driver: RibbonDriver,
  shared: SharedUniforms,
  motion: Motion,
  dt: number
): boolean {
  const layout = driver.layout;
  if (!layout) return false;
  const seconds = Math.min(Math.max(dt, 0), 0.1);
  const velocity = seconds > 0 ? (driver.offset - motion.last) / seconds : 0;
  motion.last = driver.offset;
  motion.vel = dampTo(
    motion.vel,
    velocityShift(velocity),
    VEL_DAMPING,
    seconds
  );
  if (Math.abs(motion.vel) < VEL_EPSILON) motion.vel = 0;
  shared.uVel.value = motion.vel;
  meshes.forEach((mesh, i) => {
    if (!mesh) return;
    const cx = cardCentre(i, driver.offset, layout);
    mesh.position.x = cx;
    mesh.visible = isCardVisible(cx, layout);
  });
  return motion.vel !== 0;
}

/** Upload each texture now, one per animation frame (no single long stall). */
async function upload(
  gl: WebGLRenderer,
  textures: readonly Texture[],
  isDisposed: () => boolean
) {
  for (const texture of textures) {
    if (isDisposed()) return;
    gl.initTexture(texture);
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

/**
 * The WebGL ribbon: one bent, RGB-shifted card per project. It draws only
 * what the driver says (offset, layout); the Canvas decides when frames run
 * (RibbonCanvas: always while pinned, on demand near the screen, never off
 * it). Everything it creates on the GPU is disposed when it unmounts.
 */
export function RibbonScene({
  driver,
  sourcesFor,
  onReady,
  onError,
}: RibbonSceneProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const advance = useThree((s) => s.advance);
  const frameloop = useThree((s) => s.frameloop);
  const layout = useSyncExternalStore(
    driver.subscribe,
    () => driver.layout,
    () => null
  );

  const cardW = layout?.cardW ?? 0;
  const cardH = layout?.cardH ?? 0;
  const segments = layout?.segments ?? 1;
  const geometry = useMemo(
    () =>
      cardW > 0 && cardH > 0
        ? new PlaneGeometry(cardW, cardH, segments, 1)
        : null,
    [cardW, cardH, segments]
  );
  const shared = useMemo(() => createSharedUniforms(), []);
  const [textures, setTextures] = useState<Texture[] | null>(null);
  const materials = useMemo<ShaderMaterial[] | null>(
    () => textures?.map((map) => createCardMaterial(map, shared)) ?? null,
    [textures, shared]
  );
  useDispose(geometry, textures ?? [], materials ?? []);

  const callbacks = useRef({ onReady, onError });
  useEffect(() => {
    callbacks.current = { onReady, onError };
  });

  // Decode, build and upload every cover; nothing is built or kept after
  // the scene unmounts (the `disposed` flag guards every await).
  useEffect(() => {
    let disposed = false;
    const isDisposed = () => disposed;
    const anisotropy = gl.capabilities.getMaxAnisotropy();
    loadAll(
      sourcesFor(),
      (source) => createCoverTexture(source, anisotropy),
      isDisposed
    )
      .then(async (made) => {
        if (!made) return;
        await upload(gl, made, isDisposed);
        if (disposed) {
          made.forEach((texture) => texture.dispose());
          return;
        }
        setTextures(made);
      })
      .catch(() => {
        if (!disposed) callbacks.current.onError();
      });
    return () => {
      disposed = true;
    };
  }, [gl, sourcesFor]);

  useLayoutEffect(() => {
    if (!layout) return;
    fitCamera(camera, shared, layout);
    invalidate();
  }, [camera, shared, layout, invalidate]);

  useEffect(() => driver.attach(invalidate), [driver, invalidate]);

  // The covers are in: draw them once now, even before the band is on
  // screen (frameloop "never" until then), so the swap from the DOM cards
  // is ready when it scrolls in.
  useEffect(() => {
    if (!materials) return;
    if (frameloop === "never") advance(performance.now());
    else invalidate();
  }, [materials, frameloop, advance, invalidate]);

  const meshes = useRef<(Mesh | null)[]>([]);
  const motion = useRef<Motion>({ last: driver.offset, vel: 0, ready: false });

  useFrame((_, delta) => {
    const settling = step(
      meshes.current,
      driver,
      shared,
      motion.current,
      delta
    );
    driver.frameDrawn(motion.current.vel);
    const drawn =
      materials !== null &&
      meshes.current.length === materials.length &&
      meshes.current.every((mesh) => mesh !== null);
    if (drawn && !motion.current.ready) {
      motion.current.ready = true;
      // useFrame runs before the render: report once it is on screen
      requestAnimationFrame(() => callbacks.current.onReady());
    }
    if (settling) invalidate();
  });

  if (!geometry || !materials) return null;
  return (
    <group>
      {materials.map((material, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            meshes.current[i] = mesh;
          }}
          geometry={geometry}
          material={material}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}
