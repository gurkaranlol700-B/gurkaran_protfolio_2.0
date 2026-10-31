// Ported from vaid-jewellers src/components/three/easing.ts (V4). Changes: EASE_INOUT retuned to the portfolio in-out token (.76,0,.24,1).

/**
 * CSS-style cubic-bezier easing for animations driven from useFrame, so 3D motion
 * can use the same curves as the page's CSS tokens.
 */

export type Easing = (t: number) => number;

/** Equivalent of CSS `cubic-bezier(x1, y1, x2, y2)`. */
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): Easing {
  const bez = (t: number, a: number, b: number) =>
    3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
  const slope = (t: number, a: number, b: number) =>
    3 * a * (1 - t) * (1 - t) + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t;

  return (progress: number) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    // Solve x(t) = progress: Newton steps, then bisection if the slope is flat.
    let t = progress;
    for (let i = 0; i < 6; i += 1) {
      const dx = slope(t, x1, x2);
      if (Math.abs(dx) < 1e-6) break;
      t -= (bez(t, x1, x2) - progress) / dx;
    }
    if (!(t >= 0 && t <= 1) || Math.abs(bez(t, x1, x2) - progress) > 1e-5) {
      let lo = 0;
      let hi = 1;
      t = progress;
      for (let i = 0; i < 30; i += 1) {
        if (bez(t, x1, x2) < progress) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
    }
    return bez(t, y1, y2);
  };
}

/** The portfolio in-out ease, `cubic-bezier(.76,0,.24,1)`: lerps between states. */
export const EASE_INOUT = cubicBezier(0.76, 0, 0.24, 1);
/** The portfolio out ease, `cubic-bezier(.22,1,.36,1)`: settles. */
export const EASE_OUT = cubicBezier(0.22, 1, 0.36, 1);
