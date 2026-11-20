// Ported from vaid-jewellers src/components/three/geometry/profiles.ts (V4). Changes: the kada-only domeCap is not ported.

import { Float32BufferAttribute, LatheGeometry, Vector2 } from "three";

/**
 * Cross-section profiles for lathe-turned pieces (here: the ring band).
 *
 * A profile is drawn in the (radius, height) plane and spun around the y axis by
 * THREE.LatheGeometry. Ours is a closed loop made of two superellipse halves:
 *
 * - the OUTER half is a dome (exponent ~2.3, close to a half ellipse), and
 * - the INNER half is a flatter curve (exponent ~5), the slightly convex
 *   "comfort fit" face that sits on the finger or wrist.
 *
 * Together they make the classic D / court section of a mirror-finish band.
 */

export type BandProfileOptions = {
  /** Distance from the axis to the inner face, i.e. half the inside diameter. */
  innerRadius: number;
  /** Size along the axis (band width). */
  width: number;
  /** Radial thickness of the metal. */
  thickness: number;
  /** Superellipse exponent of the outer dome. 2 = half ellipse; higher = squarer shoulders. */
  outerExponent?: number;
  /** Superellipse exponent of the inner face. Higher = flatter. */
  innerExponent?: number;
  /** Points around the whole loop. Rounded up to a multiple of 4. */
  segments?: number;
};

export type BandProfile = {
  points: Vector2[];
  /** v (0..1 along the profile) where the outer face begins and ends: the engravable band. */
  outerStart: number;
  outerEnd: number;
};

/** sign(v) * |v|^p, the superellipse building block. */
const signedPow = (v: number, p: number) =>
  Math.sign(v) * Math.pow(Math.abs(v), p);

export function bandProfile({
  innerRadius,
  width,
  thickness,
  outerExponent = 2.3,
  innerExponent = 5,
  segments = 96,
}: BandProfileOptions): BandProfile {
  if (!(innerRadius > 0)) throw new RangeError("innerRadius must be positive");
  if (!(width > 0)) throw new RangeError("width must be positive");
  if (!(thickness > 0)) throw new RangeError("thickness must be positive");

  const count = Math.max(8, Math.ceil(segments / 4) * 4);
  const halfT = thickness / 2;
  const halfW = width / 2;
  const centre = innerRadius + halfT;
  const points: Vector2[] = [];

  // phi runs from pi (middle of the inner face) through the bottom edge, the outer
  // dome and the top edge, back to the inner face. That winding gives a lathe
  // outward-facing normals.
  for (let i = 0; i <= count; i += 1) {
    const phi = Math.PI + (i / count) * Math.PI * 2;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const exponent = cos >= 0 ? outerExponent : innerExponent;
    points.push(
      new Vector2(
        centre + halfT * signedPow(cos, 2 / exponent),
        halfW * signedPow(sin, 2 / exponent)
      )
    );
  }
  // Close the loop exactly (floating point leaves a 1e-16 gap otherwise).
  points[count].copy(points[0]);

  return { points, outerStart: 0.25, outerEnd: 0.75 };
}

/**
 * Spin a closed profile into a solid of revolution around the y axis.
 *
 * LatheGeometry treats a profile as an open path, so the first and last points of
 * a closed loop get one-sided (and, for the last point, un-normalised) normals,
 * which shows as a dark seam. We keep its positions, uvs and indices but replace
 * the normals with ones taken from the closed loop itself.
 */
export function latheFromProfile(
  profile: BandProfile,
  segments: number,
  phiStart = 0,
  phiLength = Math.PI * 2
): LatheGeometry {
  const { points } = profile;
  const geometry = new LatheGeometry(points, segments, phiStart, phiLength);

  // Loop normals by central difference. The closing point duplicates the first.
  const unique = points.length - 1;
  const normals2d = points.map((_, j) => {
    const k = j % unique;
    const next = points[(k + 1) % unique];
    const prev = points[(k - 1 + unique) % unique];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    return [dy / len, -dx / len] as const;
  });

  const normals = new Float32Array(geometry.getAttribute("position").count * 3);
  let offset = 0;
  for (let i = 0; i <= segments; i += 1) {
    const phi = phiStart + (i / segments) * phiLength;
    const sin = Math.sin(phi);
    const cos = Math.cos(phi);
    for (const [nr, ny] of normals2d) {
      normals[offset] = nr * sin;
      normals[offset + 1] = ny;
      normals[offset + 2] = nr * cos;
      offset += 3;
    }
  }
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return geometry;
}
