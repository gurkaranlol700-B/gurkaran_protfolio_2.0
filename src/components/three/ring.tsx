// Ported from vaid-jewellers src/components/three/ring.tsx (V4). Changes: sizes from geometry/ring-dimensions (no V4 sizes/types modules); NormalizedPiece folded in; metal defaults to 18K yellow gold.

"use client";

import { useMemo, type ReactNode } from "react";
import {
  CatmullRomCurve3,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";

import { bandProfile, latheFromProfile } from "./geometry/profiles";
import { layoutRingHead } from "./geometry/ring-head";
import {
  caratToDiameterMm,
  ringInnerDiameterMm,
} from "./geometry/ring-dimensions";
import { Gem, GemInstances } from "./gem";
import type { GemId, MetalId } from "./metals";
import { useDispose } from "./use-dispose";
import { useMetalMaterial } from "./use-metal-material";

export type RingProps = {
  /** Default "gold18" (the V4 solitaire's design metal). */
  metal?: MetalId;
  stone?: GemId | null;
  carat?: number;
  prongs?: 4 | 6;
  ringSize?: number;
  bandWidthMm?: number;
  bandThicknessMm?: number;
  halo?: GemId | null;
  shoulderStones?: number;
  /** Scale to ~2 world units and centre (default). False: real millimetres. */
  normalize?: boolean;
};

const UP = new Vector3(0, 1, 0);

/** World size of the ring's larger dimension when normalised (V4: 2 units). */
const NORMALIZED_SIZE = 2;

/**
 * Scales a piece built in millimetres to a fixed world size and centres it
 * vertically, so it frames the same under the stage camera whatever its size.
 */
function Normalized({
  enabled,
  minY,
  maxY,
  radius,
  children,
}: {
  enabled: boolean;
  minY: number;
  maxY: number;
  radius: number;
  children: ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  const scale = NORMALIZED_SIZE / Math.max(maxY - minY, radius * 2);
  return (
    <group scale={scale}>
      <group position={[0, -(maxY + minY) / 2, 0]}>{children}</group>
    </group>
  );
}

/**
 * A ring: comfort-fit band turned on a lathe, a claw head and a brilliant-cut
 * centre stone, with optional halo and shoulder stones. Built in millimetres from
 * an Indian ring size; stands upright (finger along z, stone on top).
 */
export function Ring({
  metal = "gold18",
  stone = "diamond",
  carat = 0.5,
  prongs = 4,
  ringSize = 14,
  bandWidthMm = 2.2,
  bandThicknessMm = 1.7,
  halo = null,
  shoulderStones = 0,
  normalize = true,
}: RingProps) {
  const material = useMetalMaterial(metal);
  const innerRadius = ringInnerDiameterMm(ringSize) / 2;
  const stoneDiameter = caratToDiameterMm(carat);
  const hasHead = stone !== null;

  const layout = useMemo(
    () =>
      layoutRingHead({
        innerRadius,
        bandWidth: bandWidthMm,
        bandThickness: bandThicknessMm,
        stoneDiameter,
        prongs,
        halo: hasHead && halo !== null,
        shoulderStones,
      }),
    [
      innerRadius,
      bandWidthMm,
      bandThicknessMm,
      stoneDiameter,
      prongs,
      hasHead,
      halo,
      shoulderStones,
    ]
  );

  const band = useMemo(
    () =>
      latheFromProfile(
        bandProfile({
          innerRadius,
          width: bandWidthMm,
          thickness: bandThicknessMm,
          outerExponent: 2.6,
          innerExponent: 4,
        }),
        160
      ),
    [innerRadius, bandWidthMm, bandThicknessMm]
  );
  useDispose(band);

  const claws = useMemo(
    () =>
      hasHead
        ? layout.prongs.map(
            (p) =>
              new TubeGeometry(
                new CatmullRomCurve3(
                  p.points.map((v) => new Vector3(...v)),
                  false,
                  "centripetal"
                ),
                28,
                p.radius,
                10,
                false
              )
          )
        : [],
    [layout, hasHead]
  );
  useDispose(claws);
  const bead = useMemo(() => new SphereGeometry(1, 16, 12), []);
  useDispose(bead);
  const wire = useMemo(
    () => new TorusGeometry(layout.gallery.radius, layout.gallery.tube, 10, 48),
    [layout]
  );
  useDispose(wire);
  const haloWire = useMemo(
    () =>
      new TorusGeometry(
        layout.halo?.radius ?? 1,
        layout.halo?.tube ?? 0.1,
        10,
        96
      ),
    [layout]
  );
  useDispose(haloWire);

  const haloMatrices = useMemo(
    () =>
      (layout.halo?.stones ?? []).map((s) =>
        new Matrix4().compose(
          new Vector3(...s.position),
          new Quaternion(),
          new Vector3(s.diameter, s.diameter, s.diameter)
        )
      ),
    [layout]
  );
  const shoulderMatrices = useMemo(
    () =>
      layout.shoulders.map((s) =>
        new Matrix4().compose(
          new Vector3(...s.position),
          new Quaternion().setFromUnitVectors(UP, new Vector3(...s.normal)),
          new Vector3(s.diameter, s.diameter, s.diameter)
        )
      ),
    [layout]
  );

  const { bounds } = layout;
  const extent = hasHead
    ? {
        minY: bounds.minY,
        maxY: bounds.maxY,
        radius: Math.max(bounds.maxX, bounds.maxZ),
      }
    : {
        minY: -layout.outerRadius,
        maxY: layout.outerRadius,
        radius: layout.outerRadius,
      };

  return (
    <Normalized enabled={normalize} {...extent}>
      {/* Lathe axis y -> finger axis z. */}
      <mesh
        geometry={band}
        material={material}
        rotation={[Math.PI / 2, 0, 0]}
      />
      {hasHead ? (
        <>
          {claws.map((g, i) => (
            <mesh key={i} geometry={g} material={material} />
          ))}
          {layout.prongs.map((p, i) => (
            <mesh
              key={`b${i}`}
              geometry={bead}
              material={material}
              position={p.tip}
              scale={p.radius * 1.12}
            />
          ))}
          <mesh
            geometry={wire}
            material={material}
            position={[0, layout.gallery.y, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          <Gem
            gem={stone}
            diameter={stoneDiameter}
            position={[0, layout.girdleY, 0]}
          />
          {layout.halo && halo ? (
            <>
              <mesh
                geometry={haloWire}
                material={material}
                position={[0, layout.halo.y, 0]}
                rotation={[Math.PI / 2, 0, 0]}
              />
              <GemInstances gem={halo} matrices={haloMatrices} />
            </>
          ) : null}
        </>
      ) : null}
      <GemInstances gem="diamond" matrices={shoulderMatrices} />
    </Normalized>
  );
}
