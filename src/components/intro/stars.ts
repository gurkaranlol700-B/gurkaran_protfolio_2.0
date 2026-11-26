export type Star = {
  /** Position, % of the screen. */
  x: number;
  y: number;
  /** Diameter, px. */
  size: number;
  opacity: number;
  /** 0 holds still; 1 and 2 twinkle at different rates. */
  layer: 0 | 1 | 2;
};

/**
 * A faint starfield as tiny DOM dots. Not images: a star layer drawn as one
 * SVG background became a Largest Contentful Paint candidate on small
 * screens, and one radial-gradient per star cost WebKit a full-screen
 * gradient fill each, every frame. Fixed pseudo-random positions, so the
 * server and the client agree.
 */
export function starfield(perLayer = 16): Star[] {
  let seed = 0x2f6b9a1d;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const alphas = [0.85, 0.7, 0.6] as const;
  return ([0, 1, 2] as const).flatMap((layer) =>
    Array.from({ length: perLayer }, () => ({
      x: Math.round(next() * 10000) / 100,
      y: Math.round(next() * 10000) / 100,
      size: Math.round((1.2 + next() * 1.8) * 10) / 10,
      opacity: Math.round(alphas[layer] * (0.5 + next() * 0.5) * 100) / 100,
      layer,
    }))
  );
}
