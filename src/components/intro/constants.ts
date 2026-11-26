// Shared by the inline head script (server) and the Intro island (client).
// Plain values, no "use client": safe to import anywhere. The window event
// names live in motion/engine.ts (controller.ts imports them). The storage key
// has a twin in shell/ReplayIntroPill.tsx, a client module the server-side
// head script may not import; intro-pure.test.ts pins the two equal.

/** sessionStorage key: set when the intro has played this session. */
export const INTRO_SEEN_KEY = "intro-seen";

/** Paths whose first load in a session plays the intro: home only. */
export const INTRO_PATHS: readonly string[] = ["/"];

/** Announced (role="status") while the intro plays. */
export const INTRO_LIVE_TEXT = "Intro playing — press any key to skip";

/** Portrait screens get the 9:16 framing of every shot. */
export const TALL_MEDIA = "(max-aspect-ratio: 3/4)";

/**
 * The shots are drawn full-bleed (object-fit: cover) and start at 116% scale,
 * so the width a shot needs is the larger of the screen's width and the
 * width its height asks for, times 1.16.
 */
export const WIDE_SIZES =
  "(max-aspect-ratio: 16/9) calc(116vh * 16 / 9), 116vw";
export const TALL_SIZES =
  "(max-aspect-ratio: 9/16) calc(116vh * 9 / 16), 116vw";

/** `srcset` for a list of files (ascending widths). */
export function toSrcset(
  files: readonly { src: string; width: number }[]
): string {
  return files.map((f) => `${f.src} ${f.width}w`).join(", ");
}
