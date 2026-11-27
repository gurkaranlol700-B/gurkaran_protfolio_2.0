import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildContent } from "@/lib/content-core";

import {
  MODEL_STAGE_POSTER_SIZE,
  MODEL_STAGE_SLUGS,
  MODEL_STAGES,
  modelStageFor,
  stageForProject,
} from "./ModelStagePresets";

const PUBLIC = path.join(process.cwd(), "public");
const file = (url: string) => path.join(PUBLIC, ...url.split("/"));

/** WebP canvas size from the VP8X header (posters carry alpha, so VP8X). */
function webpSize(buffer: Buffer): { width: number; height: number } {
  expect(buffer.toString("ascii", 0, 4)).toBe("RIFF");
  expect(buffer.toString("ascii", 8, 12)).toBe("WEBP");
  expect(buffer.toString("ascii", 12, 16)).toBe("VP8X");
  return {
    width: 1 + buffer.readUIntLE(24, 3),
    height: 1 + buffer.readUIntLE(27, 3),
  };
}

describe("model stage presets", () => {
  it("cover the four 3D projects, each keyed by its own slug", () => {
    expect([...MODEL_STAGE_SLUGS]).toEqual([
      "blender-mcp-robot",
      "journey-of-words",
      "ai-3d-lab",
      "vaid-jewellers",
    ]);
    for (const slug of MODEL_STAGE_SLUGS)
      expect(MODEL_STAGES[slug].slug).toBe(slug);
  });

  it("point at files that exist under public/models/<slug>/", () => {
    for (const slug of MODEL_STAGE_SLUGS) {
      const { model, poster } = MODEL_STAGES[slug];
      expect(poster.src).toBe(`/models/${slug}/poster.webp`);
      expect(existsSync(file(poster.src)), poster.src).toBe(true);
      if (model.kind === "glb") {
        expect(model.src.startsWith(`/models/${slug}/`)).toBe(true);
        expect(existsSync(file(model.src)), model.src).toBe(true);
      }
    }
  });

  it("declare the posters' real size (4:3, alpha WebP)", () => {
    for (const slug of MODEL_STAGE_SLUGS) {
      const { poster } = MODEL_STAGES[slug];
      expect({ width: poster.width, height: poster.height }).toEqual(
        MODEL_STAGE_POSTER_SIZE
      );
      expect(webpSize(readFileSync(file(poster.src)))).toEqual(
        MODEL_STAGE_POSTER_SIZE
      );
    }
    expect(MODEL_STAGE_POSTER_SIZE.width / MODEL_STAGE_POSTER_SIZE.height).toBe(
      4 / 3
    );
  });

  it("keep every GLB within budget, meshopt-compressed, Draco-free", () => {
    for (const slug of MODEL_STAGE_SLUGS) {
      const { model } = MODEL_STAGES[slug];
      if (model.kind !== "glb") continue;
      const glb = readFileSync(file(model.src));
      expect(glb.length, model.src).toBeLessThanOrEqual(1.5 * 1024 * 1024);
      const json = glb.toString("utf8", 20, 20 + glb.readUInt32LE(12));
      const { extensionsRequired = [], asset } = JSON.parse(json) as {
        extensionsRequired?: string[];
        asset: { extras?: unknown };
      };
      expect(extensionsRequired).toContain("EXT_meshopt_compression");
      expect(extensionsRequired).not.toContain("KHR_draco_mesh_compression");
      // no generator leftovers (the chest once carried its ComfyUI workflow)
      expect(asset.extras, model.src).toBeUndefined();
    }
  });

  it("loads the 512 px studio HDR for the ring only", () => {
    const withHdr = MODEL_STAGE_SLUGS.filter((s) => MODEL_STAGES[s].hdr);
    expect(withHdr).toEqual(["vaid-jewellers"]);
    const hdr = file(MODEL_STAGES["vaid-jewellers"].hdr!);
    expect(existsSync(hdr)).toBe(true);
    const bytes = readFileSync(hdr);
    // Radiance header: the resolution line is the last text line before the pixels
    const head = bytes.toString("latin1", 0, 128);
    expect(head.startsWith("#?RADIANCE")).toBe(true);
    expect(head).toContain("-Y 256 +X 512");
    expect(bytes.length).toBeLessThan(600 * 1024);
    // the old 1k file (1.6 MB) is gone: nothing should fetch it
    expect(existsSync(file("/three/hdri/studio_small_03_1k.hdr"))).toBe(false);
  });

  it("names the robot clip it loops", () => {
    const robot = MODEL_STAGES["blender-mcp-robot"].model;
    expect(robot).toMatchObject({ kind: "glb", animation: "Idle" });
    const glb = readFileSync(file((robot as { src: string }).src));
    const json = JSON.parse(
      glb.toString("utf8", 20, 20 + glb.readUInt32LE(12))
    );
    expect(json.animations.map((a: { name: string }) => a.name)).toEqual([
      "Attack",
      "Idle",
      "Jump",
      "Walk",
      "Walk_Travel",
    ]);
  });

  it("finds a stage by project slug, or none", () => {
    expect(modelStageFor("ai-3d-lab")).toBe(MODEL_STAGES["ai-3d-lab"]);
    expect(modelStageFor("skybound")).toBeNull();
    expect(modelStageFor("toString")).toBeNull();
  });
});

describe("stageForProject (the page decides from the content)", () => {
  const dir = path.join(process.cwd(), "content", "projects");
  const content = buildContent({
    projectFiles: readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .map((filename) => ({
        filename,
        raw: readFileSync(path.join(dir, filename), "utf8"),
      })),
    githubJson: JSON.parse(
      readFileSync(
        path.join(process.cwd(), "content", "github.generated.json"),
        "utf8"
      )
    ),
  }).public;
  const project = (slug: string) => content.find((p) => p.slug === slug)!;

  it("builds each GLB project's stage from its frontmatter, the same as its preset", () => {
    for (const slug of [
      "blender-mcp-robot",
      "journey-of-words",
      "ai-3d-lab",
    ] as const) {
      expect(project(slug).model, slug).toBeDefined();
      expect(stageForProject(project(slug)), slug).toEqual(MODEL_STAGES[slug]);
    }
  });

  it("gives the Vaid page the procedural ring, which has no frontmatter model", () => {
    expect(project("vaid-jewellers").model).toBeUndefined();
    expect(stageForProject(project("vaid-jewellers"))).toBe(
      MODEL_STAGES["vaid-jewellers"]
    );
  });

  it("gives every other project no 3D", () => {
    const withStage = content
      .filter((p) => stageForProject(p) !== null)
      .map((p) => p.slug)
      .sort();
    expect(withStage).toEqual([...MODEL_STAGE_SLUGS].sort());
  });

  it("follows the content: a new GLB gets its own files, a neutral view and its title", () => {
    const stage = stageForProject({
      slug: "new-thing",
      title: "A new thing",
      model: {
        glb: "/models/new-thing/a.glb",
        poster: "/models/new-thing/p.webp",
      },
    });
    expect(stage).toEqual({
      slug: "new-thing",
      model: { kind: "glb", src: "/models/new-thing/a.glb" },
      poster: { src: "/models/new-thing/p.webp", ...MODEL_STAGE_POSTER_SIZE },
      subject: "A new thing",
      view: { yaw: 0, elevation: 10, fill: 1 },
    });
  });

  it("does not let a slug's preset override the content's files", () => {
    const stage = stageForProject({
      slug: "blender-mcp-robot",
      title: "x",
      model: { glb: "/models/other.glb", poster: "/models/other.webp" },
    });
    expect(stage?.model).toEqual({ kind: "glb", src: "/models/other.glb" });
    expect(stage?.poster.src).toBe("/models/other.webp");
  });
});
