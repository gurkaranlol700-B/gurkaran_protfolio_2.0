// Ported from vaid-jewellers src/components/three/gem.tsx (V4). Changes: none (it reads the kit's stage settings and studio cube map).

"use client";

import { MeshRefractionMaterial } from "@react-three/drei/core/MeshRefractionMaterial";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  Color,
  type BufferGeometry,
  type InstancedMesh,
  type Matrix4,
} from "three";

import { createBrilliantGeometry } from "./geometry/brilliant";
import { gemForTier, GEMS, type GemId } from "./metals";
import { useStageSettings } from "./stage-context";
import { useStudioEnvMap } from "./studio-environment";

let sharedBrilliant: BufferGeometry | null = null;

/** One brilliant-cut geometry for every gem on the page (it is tiny and immutable). */
function brilliant(): BufferGeometry {
  sharedBrilliant ??= createBrilliantGeometry();
  return sharedBrilliant;
}

/**
 * drei's MeshRefractionMaterial re-creates its inner material when its shader
 * defines change (aberration on/off, e.g. on a quality-tier drop) but builds the
 * BVH only once, on first mount, so the new material would sample an empty BVH
 * (a GL "texture format / sampler type" error and a broken stone). Keying the whole
 * component on the same switch remounts it, and the BVH is rebuilt.
 */
const refractionKey = (aberrationStrength: number) =>
  aberrationStrength > 0 ? "dispersion" : "plain";

function useGemMaterialProps(gem: GemId) {
  const { tier } = useStageSettings();
  const envMap = useStudioEnvMap();
  const preset = gemForTier(GEMS[gem], tier);
  const color = useMemo(
    () => new Color().setRGB(...preset.color).multiplyScalar(preset.exposure),
    [preset.color, preset.exposure]
  );
  return {
    envMap,
    color,
    ior: preset.ior,
    bounces: preset.bounces,
    fresnel: preset.fresnel,
    aberrationStrength: preset.aberrationStrength,
    fastChroma: true,
    // Let highlights exceed 1 so they read as sparkle, not grey.
    toneMapped: false,
  };
}

export type GemProps = {
  gem?: GemId;
  /** Girdle diameter in the parent's units. */
  diameter: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
};

/** A brilliant-cut stone, table up (+y), girdle centred on its position. */
export function Gem({
  gem = "diamond",
  diameter,
  position,
  rotation,
}: GemProps) {
  const material = useGemMaterialProps(gem);
  return (
    <mesh
      geometry={brilliant()}
      scale={diameter}
      position={position}
      rotation={rotation}
    >
      <MeshRefractionMaterial
        key={refractionKey(material.aberrationStrength)}
        {...material}
      />
    </mesh>
  );
}

export type GemInstancesProps = {
  gem?: GemId;
  /** One matrix per stone (position, orientation, scale = girdle diameter). */
  matrices: readonly Matrix4[];
};

/** Many small stones (halo, pave, shoulders) in one draw call. */
export function GemInstances({ gem = "diamond", matrices }: GemInstancesProps) {
  const material = useGemMaterialProps(gem);
  const ref = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);

  if (matrices.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[brilliant(), undefined, matrices.length]}
      key={matrices.length}
    >
      <MeshRefractionMaterial
        key={refractionKey(material.aberrationStrength)}
        {...material}
      />
    </instancedMesh>
  );
}
