// Shared by the inline head script (server), the Intro island (client) and
// the shell (Task 5: the motion engine and the footer's REPLAY pill). Plain
// values, no "use client": safe to import anywhere.

/** sessionStorage key: set when the intro has played this session. */
export const INTRO_SEEN_KEY = "intro-seen";

/**
 * Window events. `start` and `end` are dispatched by the intro (the engine
 * stops and restarts scrolling on them); `replay` is dispatched by the
 * footer's REPLAY pill and replays the intro without a reload.
 * `end` carries `detail.reason`: "complete" | "skip".
 */
export const INTRO_EVENTS = {
  start: "intro:start",
  end: "intro:end",
  replay: "intro:replay",
} as const;

/**
 * Paths whose first load in a session plays the intro: home only.
 * TEMPORARY: "/qa-intro/" is the Task 6 QA stand-in; drop it with that route.
 */
export const INTRO_PATHS: readonly string[] = ["/", "/qa-intro/"];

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
