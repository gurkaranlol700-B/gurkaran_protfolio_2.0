/**
 * Three layers of a faint starfield as CSS backgrounds (one tiny radial
 * gradient per star): no images, no DOM per star, nothing to load. Fixed
 * pseudo-random positions, so the server and the client agree.
 */
export function starLayers(perLayer = 22): [string, string, string] {
  let seed = 0x2f6b9a1d;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const layer = (alpha: number) =>
    Array.from({ length: perLayer }, () => {
      const x = (next() * 100).toFixed(2);
      const y = (next() * 100).toFixed(2);
      const r = (0.6 + next() * 0.9).toFixed(2);
      const a = (alpha * (0.5 + next() * 0.5)).toFixed(2);
      return `radial-gradient(${r}px ${r}px at ${x}% ${y}%, oklch(96.5% 0.004 260 / ${a}), transparent)`;
    }).join(", ");
  return [layer(0.85), layer(0.7), layer(0.6)];
}
