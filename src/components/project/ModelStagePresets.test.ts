import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  MODEL_STAGE_POSTER_SIZE,
  MODEL_STAGE_SLUGS,
  MODEL_STAGES,
  modelStageFor,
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
      const { extensionsRequired = [] } = JSON.parse(json) as {
        extensionsRequired?: string[];
      };
      expect(extensionsRequired).toContain("EXT_meshopt_compression");
      expect(extensionsRequired).not.toContain("KHR_draco_mesh_compression");
    }
  });

  it("loads the 1.6 MB studio HDR for the ring only", () => {
    const withHdr = MODEL_STAGE_SLUGS.filter((s) => MODEL_STAGES[s].hdr);
    expect(withHdr).toEqual(["vaid-jewellers"]);
    expect(existsSync(file(MODEL_STAGES["vaid-jewellers"].hdr!))).toBe(true);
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
