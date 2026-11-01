// Ported from vaid-jewellers src/components/three/studio-environment.tsx (V4). Changes: Lightformer-only by default, HDR backdrop opt-in via `hdr`, neutral warm-white rim default.

"use client";

import { Lightformer } from "@react-three/drei/core/Lightformer";
import {
  createPortal,
  useFrame,
  useLoader,
  useThree,
} from "@react-three/fiber";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  CubeCamera,
  EquirectangularReflectionMapping,
  HalfFloatType,
  Scene,
  WebGLCubeRenderTarget,
  type Texture,
} from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

/**
 * A studio to light the scene with, built locally: drei's environment presets
 * download from a CDN, and this site fetches nothing from third parties.
 *
 * A virtual scene holds Lightformer softboxes and strips placed the way a product
 * photographer would (and, only if `hdr` is given, a self-hosted HDR as its
 * backdrop). A cube camera captures it once into a cube texture that becomes
 * `scene.environment` (PBR materials reflect it) and is handed to refraction
 * materials through context.
 */

/** Neutral warm white: a soft back rim without tinting the scene. */
export const DEFAULT_RIM_COLOR = "#fff4e6";

const EnvMapContext = createContext<Texture | null>(null);

/** The captured studio cube map, for refraction materials. */
export function useStudioEnvMap(): Texture {
  const map = useContext(EnvMapContext);
  if (!map)
    throw new Error("useStudioEnvMap must be used inside <StudioEnvironment>");
  return map;
}

export type StudioEnvironmentProps = {
  /** Back rim light colour: reflections pick up its tint. */
  rimColor?: string;
  /** Optional equirectangular HDR (self-hosted URL) used as the studio's backdrop. */
  hdr?: string;
  /** Re-capture every frame (only while something like rimColor animates). */
  live?: boolean;
  /** Cube face size. 256 is plenty for small, curved surfaces. */
  resolution?: number;
  /** How much of the HDR backdrop shows in reflections versus the softboxes. */
  backdropIntensity?: number;
  children?: ReactNode;
};

function Softboxes({ rimColor }: { rimColor: string }) {
  return (
    <>
      {/* Key: a big softbox high on the left, in front. Long gradient highlights. */}
      <Lightformer
        form="rect"
        intensity={6}
        position={[-3, 3, 3.5]}
        scale={[6, 4, 1]}
      />
      {/* Overhead tent: the bright crown every polished top surface picks up. */}
      <Lightformer
        form="rect"
        intensity={3}
        position={[0, 6, 0]}
        scale={[8, 8, 1]}
      />
      {/* Fill from the right, smaller. */}
      <Lightformer
        form="rect"
        intensity={2.5}
        position={[4.5, 1.5, 2]}
        scale={[3, 4, 1]}
      />
      {/* Strip lights left and right: crisp edge lines on polished surfaces. */}
      <Lightformer
        form="rect"
        intensity={4}
        position={[-5, 0, -1]}
        scale={[0.6, 8, 1]}
      />
      <Lightformer
        form="rect"
        intensity={3.5}
        position={[5, 0, -2]}
        scale={[0.6, 8, 1]}
      />
      {/* Back rim. */}
      <Lightformer
        form="rect"
        intensity={2}
        color={rimColor}
        position={[0, 2, -6]}
        scale={[10, 3, 1]}
      />
      {/* Low front kicker and a floor card, so undersides are not black. */}
      <Lightformer
        form="rect"
        intensity={1.2}
        position={[0, -0.5, 6]}
        scale={[6, 1, 1]}
      />
      <Lightformer
        form="rect"
        intensity={1}
        position={[0, -5, 1]}
        scale={[10, 4, 1]}
      />
    </>
  );
}

// three.js objects are mutable by design. These helpers keep the mutations out of
// the component body, where the React Compiler lint expects immutable values.

function setBackdrop(
  virtualScene: Scene,
  hdr: Texture,
  intensity: number
): () => void {
  hdr.mapping = EquirectangularReflectionMapping;
  virtualScene.background = hdr;
  virtualScene.backgroundIntensity = intensity;
  return () => {
    virtualScene.background = null;
  };
}

/** Capture, install as scene.environment, and return a function that undoes it. */
function installEnvironment(
  scene: Scene,
  texture: Texture,
  capture: () => void
): () => void {
  capture();
  const previous = scene.environment;
  scene.environment = texture;
  return () => {
    scene.environment = previous;
  };
}

/**
 * Loads the HDR exactly as V4 did (useLoader + HDRLoader, equirectangular
 * mapping) and puts it behind the softboxes. A child of StudioEnvironment, so its
 * layout effect runs before the parent's capture.
 */
function HdrBackdrop({
  url,
  virtualScene,
  intensity,
}: {
  url: string;
  virtualScene: Scene;
  intensity: number;
}) {
  const hdr = useLoader(HDRLoader, url);
  useLayoutEffect(
    () => setBackdrop(virtualScene, hdr, intensity),
    [hdr, virtualScene, intensity]
  );
  return null;
}

export function StudioEnvironment({
  rimColor = DEFAULT_RIM_COLOR,
  hdr,
  live = false,
  resolution = 256,
  backdropIntensity = 1,
  children,
}: StudioEnvironmentProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const [virtualScene] = useState(() => new Scene());

  const target = useMemo(() => {
    const rt = new WebGLCubeRenderTarget(resolution);
    rt.texture.type = HalfFloatType;
    return rt;
  }, [resolution]);
  const cubeCamera = useMemo(() => new CubeCamera(0.1, 100, target), [target]);

  // Capture after the softboxes (portal children) and the backdrop have
  // committed: child layout effects run before this parent's.
  useLayoutEffect(() => {
    const restore = installEnvironment(scene, target.texture, () =>
      cubeCamera.update(gl, virtualScene)
    );
    invalidate();
    return restore;
  }, [
    cubeCamera,
    gl,
    virtualScene,
    scene,
    target,
    invalidate,
    rimColor,
    backdropIntensity,
    hdr,
  ]);

  useLayoutEffect(() => () => target.dispose(), [target]);

  useFrame(() => {
    if (live) cubeCamera.update(gl, virtualScene);
  });

  return (
    <EnvMapContext.Provider value={target.texture}>
      {hdr ? (
        <HdrBackdrop
          url={hdr}
          virtualScene={virtualScene}
          intensity={backdropIntensity}
        />
      ) : null}
      {createPortal(<Softboxes rimColor={rimColor} />, virtualScene)}
      {children}
    </EnvMapContext.Provider>
  );
}
