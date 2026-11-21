/** A box in viewport pixels (a DOMRect is one). */
export type Box = { left: number; top: number; width: number; height: number };

/**
 * The transform that carries `from` onto `to` (FLIP): a translate between
 * the two centres and a uniform scale, both in the moving element's own
 * coordinate space. `ancestorScale` is how much the element's ancestors
 * already scale it (rendered width / layout width): a translate inside a
 * scaled parent moves `ancestorScale` times as far on screen.
 */
export function flipDelta(
  from: Box,
  to: Box,
  ancestorScale = 1
): { x: number; y: number; scale: number } {
  const s = ancestorScale > 0 ? ancestorScale : 1;
  return {
    x: (to.left + to.width / 2 - (from.left + from.width / 2)) / s,
    y: (to.top + to.height / 2 - (from.top + from.height / 2)) / s,
    scale: from.width > 0 ? to.width / from.width : 1,
  };
}

/** True when some of `box` is inside a viewport of `width` x `height`. */
export function isOnScreen(box: Box, width: number, height: number): boolean {
  return (
    box.width > 0 &&
    box.height > 0 &&
    box.left < width &&
    box.top < height &&
    box.left + box.width > 0 &&
    box.top + box.height > 0
  );
}

/**
 * The nav logo's coral dot: the element marked `data-logo-dot`, or the Dot
 * (`data-dot`) inside it when the marker sits on a wrapper.
 */
export function findLogoDot(root: ParentNode): HTMLElement | null {
  const host = root.querySelector<HTMLElement>("[data-logo-dot]");
  if (!host) return null;
  if (host.matches("[data-dot]")) return host;
  return host.querySelector<HTMLElement>("[data-dot]") ?? host;
}
