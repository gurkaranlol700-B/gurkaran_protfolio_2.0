/**
 * The fixed list of projects the media pipeline knows about, in the order the
 * §10 content table gives them. Slugs are shared with Task 8 (the content
 * entries); a slug that is not listed here is never processed, which is what
 * keeps hidden projects (e.g. `wukong-ngplus-research`) out of public/media.
 *
 * `kind: "type"` marks a typographic cover: there is no usable screenshot
 * yet, so the cover is drawn from the site's own fonts and tokens. Swap in a
 * real capture later (drop media-src/<slug>/cover.png, flip `kind`, rerun
 * `npx tsx scripts/media.ts`).
 */
import { CODE_LABEL, CODE_NAME, type Code } from "../../../src/lib/codes";

export type CoverKind = "photo" | "type";

export type MediaProject = {
  slug: string;
  code: Code;
  kind: CoverKind;
  /** Display title for typographic covers. */
  title: string;
  /** One mono line under the title (typographic covers only). */
  stack?: string;
  /** Typographic covers: which scene the card is drawn on. */
  scene?: "paper" | "night";
};

export const MEDIA_PROJECTS: readonly MediaProject[] = [
  {
    slug: "vaid-jewellers",
    code: "web",
    kind: "photo",
    title: "Vaid Jewellers",
  },
  { slug: "seawall", code: "game", kind: "photo", title: "SEAWALL" },
  {
    slug: "skybound",
    code: "game",
    kind: "type",
    title: "Skybound",
    stack: "C++17 / Win32 / Direct3D 11 / HLSL",
    scene: "night",
  },
  {
    slug: "classic-snake",
    code: "game",
    kind: "type",
    title: "Classic Snake",
    stack: "HTML5 Canvas / CSS / JavaScript",
    scene: "paper",
  },
  {
    slug: "voice-typer",
    code: "ai",
    kind: "type",
    title: "Voice Typer",
    stack: "Python / Whisper / CUDA / offline",
    scene: "night",
  },
  {
    slug: "ai-email-agent",
    code: "auto",
    kind: "type",
    title: "AI Email Agent",
    stack: "Python / FastAPI / Gemini / Render",
    scene: "paper",
  },
  { slug: "reread", code: "web", kind: "photo", title: "ReRead" },
  {
    slug: "cambrian-quill",
    code: "design",
    kind: "photo",
    title: "Cambrian Quill",
  },
  {
    slug: "blender-mcp-robot",
    code: "auto",
    kind: "photo",
    title: "Blender MCP + robot film",
  },
  { slug: "ai-3d-lab", code: "3d", kind: "photo", title: "AI image to 3D lab" },
  {
    slug: "claude-skills",
    code: "ai",
    kind: "type",
    title: "Custom Claude Skills",
    stack: "Claude Code skills / evals",
    scene: "paper",
  },
  {
    slug: "journey-of-words",
    code: "web",
    kind: "photo",
    title: "Journey of Words",
  },
  { slug: "indigo-deck", code: "design", kind: "photo", title: "Indigo deck" },
  {
    // Slide 1 carries a film still, so no slide crop is used: drawn instead.
    slug: "bst-deck",
    code: "design",
    kind: "type",
    title: "BST Marketing deck",
    stack: "Class 12 / NCERT Ch 10 / 13 slides",
    scene: "paper",
  },
  {
    slug: "boost-beats-bot",
    code: "auto",
    kind: "type",
    title: "Boost Beats Bot",
    stack: "Python / Discord bot",
    scene: "night",
  },
  {
    slug: "beacon",
    code: "auto",
    kind: "type",
    title: "Beacon",
    stack: "Wake-on-WiFi / phone to PC",
    scene: "paper",
  },
  {
    slug: "wukong-exp-dial",
    code: "game",
    kind: "type",
    title: "Wukong EXP Dial",
    stack: "C# mod / hotkey multiplier",
    scene: "night",
  },
];

export const MEDIA_SLUGS: readonly string[] = MEDIA_PROJECTS.map((p) => p.slug);

export function projectBySlug(slug: string): MediaProject | undefined {
  return MEDIA_PROJECTS.find((p) => p.slug === slug);
}

/**
 * The code tag baked into cover and OG pixels: the code and its slashes only
 * (`GAME//`). No number: the site numbers projects itself and a number in an
 * image could disagree with it.
 */
export function codeTagFor(slug: string): string {
  const p = projectBySlug(slug);
  if (!p) throw new Error(`unknown media slug "${slug}"`);
  return `${CODE_LABEL[p.code]}//`;
}

export function codeNameFor(slug: string): string {
  const p = projectBySlug(slug);
  if (!p) throw new Error(`unknown media slug "${slug}"`);
  return CODE_NAME[p.code];
}
