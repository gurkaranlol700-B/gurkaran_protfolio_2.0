import { textureSize } from "./ribbon-math";

/*
 * Cover images for the WebGL ribbon. Each is decoded off the main thread
 * (img.decode) before it becomes a texture, and capped at 1280px a side
 * (the DOM row only offers the 640 and 960 renditions, so this is a guard
 * for unconventional covers). The DOM card's own image is reused when it
 * already picked a source (the same URL: a cache hit, no second download).
 */

/** Decode an image without blocking the main thread. */
export async function decodeImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode();
  return img;
}

/** The image itself when small enough, else a copy at most 1280px a side. */
export function fitToTexture(
  img: HTMLImageElement
): HTMLImageElement | HTMLCanvasElement {
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  const fit = textureSize(width, height);
  if (fit.width === width && fit.height === height) return img;
  const canvas = document.createElement("canvas");
  canvas.width = fit.width;
  canvas.height = fit.height;
  canvas.getContext("2d")?.drawImage(img, 0, 0, fit.width, fit.height);
  return canvas;
}

/**
 * Where card i's texture comes from: the DOM card's chosen image (its
 * currentSrc) when it has one, else the item's own texture source.
 */
export function textureSources(
  stage: ParentNode,
  fallbacks: readonly string[]
): string[] {
  const imgs = Array.from(
    stage.querySelectorAll<HTMLImageElement>("[data-ribbon-card] img")
  );
  return fallbacks.map((fallback, i) => imgs[i]?.currentSrc || fallback);
}

/**
 * Decode every source, then (only if the caller is still alive) turn each
 * into whatever `make` builds. Null when the caller went away meanwhile:
 * nothing is built after a teardown. A failed decode rejects.
 */
export async function loadAll<T>(
  sources: readonly string[],
  make: (source: HTMLImageElement | HTMLCanvasElement) => T,
  isDisposed: () => boolean,
  decode: (src: string) => Promise<HTMLImageElement> = decodeImage
): Promise<T[] | null> {
  const images = await Promise.all(sources.map((src) => decode(src)));
  if (isDisposed()) return null;
  return images.map((img) => make(fitToTexture(img)));
}
