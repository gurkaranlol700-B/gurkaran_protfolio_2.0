// Ported from vaid-jewellers src/components/three/sizes.ts (V4). Changes: only the ring maths (no bangle sizes, no size-guide coupling); lives with the ring geometry.

/**
 * Real-world ring dimensions in millimetres. Pure maths, no three.js.
 *
 * The ring-size chart is the common Indian one (V4's size guide used it):
 * each size adds 1 mm of inside circumference.
 */

const RING_SIZE_BASE_CIRCUMFERENCE_MM = 40.4;

/** Inside diameter of an Indian ring size 1-30, e.g. size 14 -> 17.32 mm. */
export function ringInnerDiameterMm(size: number): number {
  if (!Number.isInteger(size) || size < 1 || size > 30)
    throw new RangeError(
      `Indian ring size must be a whole number 1-30, got ${size}`
    );
  return (RING_SIZE_BASE_CIRCUMFERENCE_MM + size) / Math.PI;
}

/** Round-brilliant girdle diameter by carat (the V4 carat chips). */
const CARAT_TABLE: ReadonlyArray<readonly [number, number]> = [
  [0.1, 3.0],
  [0.25, 4.1],
  [0.3, 4.3],
  [0.5, 5.2],
  [0.75, 5.8],
  [1, 6.5],
];

/**
 * Girdle diameter of a round brilliant of `carat` weight. Interpolates the
 * chart; outside it, uses the cube-root law (weight grows with volume).
 */
export function caratToDiameterMm(carat: number): number {
  if (!(carat > 0))
    throw new RangeError(`Carat must be positive, got ${carat}`);
  const [firstCt, firstMm] = CARAT_TABLE[0];
  const [lastCt, lastMm] = CARAT_TABLE[CARAT_TABLE.length - 1];
  if (carat <= firstCt) return firstMm * Math.cbrt(carat / firstCt);
  if (carat >= lastCt) return lastMm * Math.cbrt(carat / lastCt);
  for (let i = 1; i < CARAT_TABLE.length; i += 1) {
    const [ct, mm] = CARAT_TABLE[i];
    if (carat <= ct) {
      const [prevCt, prevMm] = CARAT_TABLE[i - 1];
      return prevMm + ((carat - prevCt) / (ct - prevCt)) * (mm - prevMm);
    }
  }
  return lastMm;
}
