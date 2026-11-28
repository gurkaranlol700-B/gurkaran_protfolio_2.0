/**
 * The project pages' live 3D models: what each one shows and how it is framed.
 *
 * Plain data, no three.js and no React, so a Server Component or the content
 * wiring can read it without pulling the WebGL bundle into the page.
 *
 * The files live in public/models/<slug>/ (GLB + poster.webp). How each GLB was
 * made is in scripts/export-robot.py (the robot) and in the Task 18 report (the
 * gltf-transform commands for the others).
 */

export type ModelStageSource =
  /**
   * A self-hosted GLB (meshopt-compressed). `animation` names a clip to loop.
   * `finish: "clay"` replaces the file's materials with a studio clay, for raw
   * scans and AI meshes that come without any.
   */
  | { kind: "glb"; src: string; animation?: string; finish?: "clay" }
  /** The procedural V4 solitaire ring (no file: built from maths). */
  | { kind: "ring" };

export type ModelStageView = {
  /** Resting turn about the vertical axis, rad. 0: the model's +z faces the camera. */
  yaw: number;
  /** Camera height above the model's centre, degrees. */
  elevation: number;
  /** Scale on the automatic fit; 1 is the default framing. */
  fill: number;
};

export type ModelStagePoster = {
  src: string;
  width: number;
  height: number;
};

export type ModelStagePreset = {
  /** The project's slug; its files live in public/models/<slug>/. */
  slug: string;
  model: ModelStageSource;
  /** Rendered from the real scene by e2e/model-stage.spec.ts (CAPTURE_POSTERS=1). */
  poster: ModelStagePoster;
  /** What the model is, for the accessible label: "the Blender MCP robot". */
  subject: string;
  view: ModelStageView;
  /** Self-hosted HDR for the studio backdrop (the ring only; 512 px, about 0.4 MB). */
  hdr?: string;
};

/** Every poster is captured at this size (800x600 CSS px at 2x): a 4:3 stage. */
export const MODEL_STAGE_POSTER_SIZE = { width: 1600, height: 1200 } as const;

const poster = (slug: string): ModelStagePoster => ({
  src: `/models/${slug}/poster.webp`,
  ...MODEL_STAGE_POSTER_SIZE,
});

export const MODEL_STAGE_SLUGS = [
  "blender-mcp-robot",
  "journey-of-words",
  "ai-3d-lab",
  "vaid-jewellers",
] as const;

export type ModelStageSlug = (typeof MODEL_STAGE_SLUGS)[number];

export const MODEL_STAGES: Record<ModelStageSlug, ModelStagePreset> = {
  "blender-mcp-robot": {
    slug: "blender-mcp-robot",
    model: {
      kind: "glb",
      src: "/models/blender-mcp-robot/robot.glb",
      animation: "Idle",
    },
    poster: poster("blender-mcp-robot"),
    subject: "the rigged Blender robot",
    // The robot faces -z in the file: turn it round, then a little to its left.
    view: { yaw: Math.PI - 0.4, elevation: 4, fill: 1.3 },
  },
  "journey-of-words": {
    slug: "journey-of-words",
    model: { kind: "glb", src: "/models/journey-of-words/typewriter.glb" },
    poster: poster("journey-of-words"),
    subject: "the exhibition's typewriter",
    view: { yaw: -0.5, elevation: 20, fill: 1 },
  },
  "ai-3d-lab": {
    slug: "ai-3d-lab",
    model: {
      kind: "glb",
      src: "/models/ai-3d-lab/treasure-chest.glb",
      finish: "clay",
    },
    poster: poster("ai-3d-lab"),
    subject: "a treasure chest generated from a text prompt",
    view: { yaw: -0.55, elevation: 16, fill: 0.98 },
  },
  "vaid-jewellers": {
    slug: "vaid-jewellers",
    model: { kind: "ring" },
    poster: poster("vaid-jewellers"),
    subject: "the solitaire ring",
    view: { yaw: 0.55, elevation: 5, fill: 1.06 },
    hdr: "/three/hdri/studio_small_03_512.hdr",
  },
};

/** The model stage for a project, or null when it has none. */
export function modelStageFor(slug: string): ModelStagePreset | null {
  return (MODEL_STAGE_SLUGS as readonly string[]).includes(slug)
    ? MODEL_STAGES[slug as ModelStageSlug]
    : null;
}

/** The `model` frontmatter field of a project (src/lib/schema.ts). */
export type ProjectModelContent = {
  glb: string;
  poster: string;
  animation?: string;
};

/** The framing for a GLB project that has no art direction of its own above. */
const DEFAULT_VIEW: ModelStageView = { yaw: 0, elevation: 10, fill: 1 };

/**
 * What a project page shows, decided from the project's content.
 *
 * - `model` set in the frontmatter: that GLB, its poster and its clip. The
 *   framing (resting turn, camera height, fill, clay finish, the accessible
 *   name) is art direction, kept above by slug; a project without any gets a
 *   neutral three-quarter view and its title as the subject. Posters are
 *   captured at MODEL_STAGE_POSTER_SIZE, so that is the stage's aspect.
 * - no `model`, but a procedural preset (the Vaid ring has no file, so no
 *   frontmatter to hold): that preset.
 * - otherwise null: the page has no 3D.
 */
export function stageForProject(project: {
  slug: string;
  title: string;
  model?: ProjectModelContent;
}): ModelStagePreset | null {
  const art = modelStageFor(project.slug);
  const { model } = project;
  if (!model) return art?.model.kind === "ring" ? art : null;
  const finish = art?.model.kind === "glb" ? art.model.finish : undefined;
  return {
    slug: project.slug,
    model: {
      kind: "glb",
      src: model.glb,
      ...(model.animation ? { animation: model.animation } : {}),
      ...(finish ? { finish } : {}),
    },
    poster: { src: model.poster, ...MODEL_STAGE_POSTER_SIZE },
    subject: art?.subject ?? project.title,
    view: art?.view ?? DEFAULT_VIEW,
  };
}
