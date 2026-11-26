import type { Code } from "@/lib/codes";

/** One encoded file of a reel shot, as written by scripts/intro-shots.ts. */
export type IntroShotFile = {
  /** Public URL, e.g. "/media/intro/shot-1-1920.avif". */
  src: string;
  width: number;
  height: number;
  bytes: number;
};

/** One framing of a shot in both formats, each list ascending by width. */
export type IntroShotSet = {
  avif: readonly IntroShotFile[];
  webp: readonly IntroShotFile[];
};

/**
 * A full-bleed shot of the intro's work reel. `wide` (16:9) fills landscape
 * screens; `tall` (9:16) is the same subject framed for portrait phones.
 * The caption reads `CODE//NN`, the VERB, then the line: about the work,
 * never a name (project titles stay in scripts/intro-shots.ts).
 */
export type IntroShot = {
  /** 1-based position in the reel; the NN of the caption. */
  n: number;
  code: Code;
  verb: string;
  line: string;
  wide: IntroShotSet;
  tall: IntroShotSet;
};
