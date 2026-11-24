/**
 * Three layers of a faint starfield, each ONE tiny SVG image (a circle per
 * star at a percentage position) used as a CSS background: one image draw
 * per layer, where a radial-gradient per star cost WebKit a full-screen
 * gradient fill each, every frame. Nothing to load (data: URIs, allowed by
 * img-src). Fixed pseudo-random positions, so the server and client agree.
 */
export function starLayers(perLayer = 22): [string, string, string] {
  let seed = 0x2f6b9a1d;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const layer = (alpha: number) => {
    const circles = Array.from({ length: perLayer }, () => {
      const x = (next() * 100).toFixed(2);
      const y = (next() * 100).toFixed(2);
      const r = (0.6 + next() * 0.9).toFixed(2);
      const a = (alpha * (0.5 + next() * 0.5)).toFixed(2);
      return `<circle cx='${x}%' cy='${y}%' r='${r}' fill='#f2f3f6' fill-opacity='${a}'/>`;
    }).join("");
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='100%' height='100%'>${circles}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  };
  return [layer(0.85), layer(0.7), layer(0.6)];
}
