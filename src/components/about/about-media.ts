/**
 * The About scene's two images: where they are served from, their sizes, and
 * the recipe make-about-media.ts follows to make them. Plain data, shared by
 * the page (AboutPicture) and the script, so the srcset and the files agree.
 */

export const ABOUT_MEDIA = "/media/about";

/** The base rendition (`<name>.webp`), and the size the img declares. */
export const ABOUT_IMAGE = { w: 1600, h: 900 } as const;

/** Every rendition's width; 1920 is the renders' native size. 16:9 throughout. */
export const ABOUT_WIDTHS = [640, 960, 1600, 1920] as const;

export type AboutImageName = "backdrop" | "robot";

/** `robot`, 960 -> `robot-960`; the base width has no suffix. */
export function aboutFile(name: AboutImageName, width: number): string {
  return width === ABOUT_IMAGE.w ? name : `${name}-${width}`;
}

/** `robot`, "webp" -> `/media/about/robot-640.webp 640w, …, robot-1920.webp 1920w`. */
export function aboutSrcSet(
  name: AboutImageName,
  ext: "avif" | "webp"
): string {
  return ABOUT_WIDTHS.map(
    (w) => `${ABOUT_MEDIA}/${aboutFile(name, w)}.${ext} ${w}w`
  ).join(", ");
}

/**
 * The recipe. Sources are the robot film's 1920x1080 renders from
 * blender-mcp/, copied into the git-ignored media-src/about/. Each is
 * flattened onto #000 (they carry an alpha channel) and cover-resized
 * (lanczos3) to each width at 16:9; the backdrop is first made black and
 * white with sharp's grayscale() then linear(1.12, -8), a little more
 * contrast so the grid survives the night shade. Encoding is scripts/media.ts's: WebP q80
 * (stepping down until the base rendition is <= 180 KB; that quality is then
 * used for every width), effort 6, smartSubsample; AVIF q55, effort 6.
 */
export const ABOUT_RECIPE = {
  backdrop: {
    source: "media-src/about/backdrop.png", // blender-mcp/shot_cine1.png
    grayscale: true,
    linear: [1.12, -8] as const,
  },
  robot: {
    source: "media-src/about/robot.png", // blender-mcp/robot_hero.png
    grayscale: false,
    linear: null,
  },
} as const satisfies Record<
  AboutImageName,
  {
    source: string;
    grayscale: boolean;
    linear: readonly [number, number] | null;
  }
>;

export const ABOUT_WEBP_QUALITY_STEPS = [80, 75, 70, 65, 60] as const;
export const ABOUT_WEBP_BUDGET_BYTES = 180 * 1024;
export const ABOUT_AVIF_QUALITY = 55;
