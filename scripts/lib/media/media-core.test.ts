import { describe, expect, it } from "vitest";
import {
  COVER,
  backgroundRgb,
  containLayout,
  oklchToRgb,
  parseCropSpec,
  COVER_BUDGET_BYTES,
  assertBudget,
  assertProcessable,
  checkBudget,
  cropRect,
  galleryFile,
  galleryVariants,
  parseGalleryManifest,
  hashInputs,
  parseCrop,
  variantHeight,
  variantName,
} from "./media-core";
import { MEDIA_SLUGS, codeTagFor } from "./project-meta";

const ASPECT = COVER.w / COVER.h;

describe("cropRect", () => {
  it("centre-crops a wide image to 16:10 by trimming the sides", () => {
    // 1920x1080 is 16:9; 16:10 at full height is 1728 wide
    expect(cropRect(1920, 1080, ASPECT)).toEqual({
      left: 96,
      top: 0,
      width: 1728,
      height: 1080,
    });
  });

  it("centre-crops a tall image by trimming top and bottom", () => {
    expect(cropRect(1000, 1000, ASPECT)).toEqual({
      left: 0,
      top: 187,
      width: 1000,
      height: 625,
    });
  });

  it("keeps an exact 16:10 image whole", () => {
    expect(cropRect(2880, 1800, ASPECT)).toEqual({
      left: 0,
      top: 0,
      width: 2880,
      height: 1800,
    });
  });

  it("uses an explicit crop as given when it is already 16:10", () => {
    expect(
      cropRect(2880, 1800, ASPECT, { x: 943, y: 367, w: 1584, h: 990 })
    ).toEqual({ left: 943, top: 367, width: 1584, height: 990 });
  });

  it("trims an off-ratio crop about its own centre and never leaves it", () => {
    const r = cropRect(1000, 1000, ASPECT, { x: 100, y: 100, w: 800, h: 800 });
    expect(r).toEqual({ left: 100, top: 250, width: 800, height: 500 });
    expect(r.top).toBeGreaterThanOrEqual(100);
    expect(r.top + r.height).toBeLessThanOrEqual(900);
  });

  it("rejects a crop that falls outside the source", () => {
    expect(() =>
      cropRect(1000, 700, ASPECT, { x: 900, y: 0, w: 200, h: 125 })
    ).toThrow(/outside/);
    expect(() =>
      cropRect(1000, 700, ASPECT, { x: 0, y: 650, w: 160, h: 100 })
    ).toThrow(/outside/);
  });

  it("rejects nonsense sizes", () => {
    expect(() => cropRect(0, 100, ASPECT)).toThrow(RangeError);
    expect(() => cropRect(100, 100, 0)).toThrow(RangeError);
  });
});

describe("parseCrop", () => {
  it("accepts {x,y,w,h} integers", () => {
    expect(parseCrop({ x: 0, y: 5, w: 10, h: 6 })).toEqual({
      x: 0,
      y: 5,
      w: 10,
      h: 6,
    });
  });
  it.each([
    null,
    {},
    { x: -1, y: 0, w: 10, h: 10 },
    { x: 0, y: 0, w: 0, h: 10 },
    { x: 0.5, y: 0, w: 10, h: 10 },
    { x: 0, y: 0, w: "10", h: 10 },
  ])("rejects %j", (bad) => {
    expect(() => parseCrop(bad)).toThrow(/crop\.json/);
  });
});

describe("size budget", () => {
  it("passes at and under the limit, fails over it", () => {
    expect(checkBudget(COVER_BUDGET_BYTES).ok).toBe(true);
    expect(checkBudget(COVER_BUDGET_BYTES + 1).ok).toBe(false);
    expect(checkBudget(10, 20)).toEqual({ ok: true, bytes: 10, limit: 20 });
  });
  it("assertBudget names the file and the numbers", () => {
    expect(() => assertBudget("x/cover.webp", 200 * 1024)).toThrow(
      /x\/cover\.webp is 200\.0 KB, over the 180 KB budget/
    );
    expect(() => assertBudget("x/cover.webp", 100 * 1024)).not.toThrow();
  });
  it("180 KB is the documented limit", () => {
    expect(COVER_BUDGET_BYTES).toBe(184320);
  });
});

describe("assertProcessable (hidden refusal)", () => {
  it("refuses a hidden entry", () => {
    expect(() => assertProcessable("skybound", "hidden", MEDIA_SLUGS)).toThrow(
      /hidden/
    );
  });
  it("refuses a slug that is not a known media project", () => {
    expect(() =>
      assertProcessable("wukong-ngplus-research", undefined, MEDIA_SLUGS)
    ).toThrow(/not one of the known/);
    expect(() =>
      assertProcessable("wukong-ngplus-research", "hidden", MEDIA_SLUGS)
    ).toThrow(/refusing/);
  });
  it("allows public and no-link entries, and a known slug with no entry yet", () => {
    expect(() =>
      assertProcessable("skybound", "public", MEDIA_SLUGS)
    ).not.toThrow();
    expect(() =>
      assertProcessable("journey-of-words", "no-link", MEDIA_SLUGS)
    ).not.toThrow();
    expect(() =>
      assertProcessable("beacon", undefined, MEDIA_SLUGS)
    ).not.toThrow();
  });
});

describe("hashInputs", () => {
  const a = { name: "cover", data: Buffer.from("abc") };
  const b = { name: "crop", data: '{"x":0}' };
  it("is stable and order independent", () => {
    expect(hashInputs([a, b])).toBe(hashInputs([b, a]));
    expect(hashInputs([a, b])).toMatch(/^[0-9a-f]{64}$/);
  });
  it("changes when any input changes", () => {
    const base = hashInputs([a, b]);
    expect(hashInputs([{ ...a, data: Buffer.from("abd") }, b])).not.toBe(base);
    expect(hashInputs([a, { ...b, data: '{"x":1}' }])).not.toBe(base);
    expect(hashInputs([a])).not.toBe(base);
  });
  it("does not confuse a renamed input with changed data", () => {
    expect(hashInputs([{ name: "a", data: "bc" }])).not.toBe(
      hashInputs([{ name: "ab", data: "c" }])
    );
  });
});

describe("variants and tags", () => {
  it("names renditions and keeps 16:10", () => {
    expect(variantName(1600)).toBe("cover");
    expect(variantName(960)).toBe("cover-960");
    expect(variantHeight(960)).toBe(600);
    expect(variantHeight(640)).toBe(400);
  });
  it("code tags are the code and slashes only, never a number", () => {
    expect(codeTagFor("seawall")).toBe("GAME//");
    expect(codeTagFor("skybound")).toBe("GAME//");
    expect(codeTagFor("beacon")).toBe("AUTO//");
    expect(codeTagFor("ai-3d-lab")).toBe("3D//");
    for (const s of MEDIA_SLUGS)
      expect(codeTagFor(s)).toMatch(/^[A-Z0-9]+\/\/$/);
  });
  it("never lists the hidden research project", () => {
    expect(MEDIA_SLUGS).not.toContain("wukong-ngplus-research");
    expect(MEDIA_SLUGS).toHaveLength(17);
  });
});

describe("parseCropSpec", () => {
  it("treats a bare rect as cover mode", () => {
    expect(parseCropSpec({ x: 1, y: 2, w: 30, h: 20 })).toEqual({
      rect: { x: 1, y: 2, w: 30, h: 20 },
      mode: "cover",
      background: "night",
      padding: 0,
      maxScale: Infinity,
    });
  });
  it("reads a contain spec with and without a rect", () => {
    expect(
      parseCropSpec({ mode: "contain", background: "paper", padding: 60 })
    ).toMatchObject({ mode: "contain", background: "paper", padding: 60 });
    expect(
      parseCropSpec({
        mode: "contain",
        x: 0,
        y: 28,
        w: 1904,
        h: 1024,
        maxScale: 1,
      })
    ).toMatchObject({ rect: { x: 0, y: 28, w: 1904, h: 1024 }, maxScale: 1 });
  });
  it.each([
    [{ mode: "cover" }, /needs/],
    [{ mode: "stretch", x: 0, y: 0, w: 1, h: 1 }, /mode/],
    [{ mode: "contain", background: "red" }, /background/],
    [{ mode: "contain", padding: -1 }, /padding/],
    [{ mode: "contain", maxScale: 0 }, /maxScale/],
    [{ mode: "contain", pad: 5 }, /unknown key/],
    [{ mode: "contain", x: 0, y: 0 }, /crop\.json must be/],
  ])("rejects %j", (bad, re) => {
    expect(() => parseCropSpec(bad)).toThrow(re);
  });
});

describe("containLayout", () => {
  it("fits the whole slide inside the padding, centred", () => {
    // 1904x1024 slide on 1600x1000 with 80 px padding: width-limited
    expect(containLayout(1904, 1024, 1600, 1000, 80)).toMatchObject({
      width: 1440,
      height: 774,
      left: 80,
      top: 113,
    });
  });
  it("never upscales past maxScale", () => {
    const l = containLayout(1000, 700, 1600, 1000, 60, 1);
    expect(l).toEqual({
      width: 1000,
      height: 700,
      left: 300,
      top: 150,
      scale: 1,
    });
  });
  it("is height-limited for a tall source", () => {
    const l = containLayout(500, 1000, 1600, 1000, 0);
    expect(l).toMatchObject({ width: 500, height: 1000, left: 550, top: 0 });
  });
  it("rejects padding that leaves no room", () => {
    expect(() => containLayout(10, 10, 100, 100, 50)).toThrow(RangeError);
  });
});

describe("token colours", () => {
  it("matches what Chromium paints for paper and night", () => {
    // sampled from the rendered typographic covers (classic-snake, skybound)
    expect(backgroundRgb("paper")).toEqual({ r: 242, g: 243, b: 246 });
    expect(backgroundRgb("night")).toEqual({ r: 4, g: 6, b: 10 });
  });
  it("converts white and black", () => {
    expect(oklchToRgb(1, 0, 0)).toEqual({ r: 255, g: 255, b: 255 });
    expect(oklchToRgb(0, 0, 0)).toEqual({ r: 0, g: 0, b: 0 });
  });
});

describe("galleryVariants", () => {
  const sizes = (w: number, h: number) =>
    galleryVariants(w, h).map((v) => [v.suffix, v.width, v.height]);

  it("keeps a phone capture's shape: 739x1600 plus 640, no 960 (too tall)", () => {
    expect(sizes(1170, 2532)).toEqual([
      ["", 739, 1600],
      ["-640", 640, 1386],
    ]);
  });
  it("a 16:10 desktop capture gives 1600, 960 and 640 wide", () => {
    expect(sizes(2880, 1800)).toEqual([
      ["", 1600, 1000],
      ["-960", 960, 600],
      ["-640", 640, 400],
    ]);
  });
  it("caps the long side and keeps the aspect", () => {
    for (const [w, h] of [
      [2880, 1670],
      [1170, 2532],
      [5000, 800],
      [900, 4000],
    ]) {
      const [full] = galleryVariants(w, h);
      expect(Math.max(full.width, full.height)).toBeLessThanOrEqual(1600);
      expect(full.width / full.height).toBeCloseTo(w / h, 1);
      for (const v of galleryVariants(w, h)) {
        expect(v.height).toBeLessThanOrEqual(1600);
        expect(v.width / v.height).toBeCloseTo(w / h, 1);
      }
    }
  });
  it("never upscales: a small source stays as it is, with only narrower variants", () => {
    expect(sizes(800, 500)).toEqual([
      ["", 800, 500],
      ["-640", 640, 400],
    ]);
    expect(sizes(600, 400)).toEqual([["", 600, 400]]);
    expect(sizes(640, 400)).toEqual([["", 640, 400]]);
  });
  it("names files gallery-<name>[-width]", () => {
    const [full, narrow] = galleryVariants(2880, 1800);
    expect(galleryFile("v4-hero", full)).toBe("gallery-v4-hero");
    expect(galleryFile("v4-hero", narrow)).toBe("gallery-v4-hero-960");
  });
  it("rejects a bad size", () => {
    expect(() => galleryVariants(0, 100)).toThrow(RangeError);
  });
});

describe("parseGalleryManifest", () => {
  it("accepts names, files and optional crops", () => {
    expect(
      parseGalleryManifest({
        images: [
          { name: "v1-mobile", file: "gallery/v1-mobile.png" },
          {
            name: "v2-hero",
            file: "gallery/v2.png",
            x: 0,
            y: 130,
            w: 2880,
            h: 1670,
          },
        ],
      })
    ).toEqual([
      { name: "v1-mobile", file: "gallery/v1-mobile.png", rect: undefined },
      {
        name: "v2-hero",
        file: "gallery/v2.png",
        rect: { x: 0, y: 130, w: 2880, h: 1670 },
      },
    ]);
  });
  it("refuses empty lists, bad or duplicate names, and paths that leave the folder", () => {
    const bad = (images: unknown[]) =>
      expect(() => parseGalleryManifest({ images })).toThrow();
    bad([]);
    bad([{ name: "V1", file: "a.png" }]);
    bad([
      { name: "a", file: "a.png" },
      { name: "a", file: "b.png" },
    ]);
    bad([{ name: "a", file: "../a.png" }]);
    bad([{ name: "a", file: "C:\a.png" }]);
    bad([{ name: "a", file: "/a.png" }]);
    bad([{ name: "a", file: "a.png", y: 5 }]); // a partial crop
    bad([{ name: "a", file: "a.png", extra: 1 }]);
    expect(() => parseGalleryManifest({})).toThrow();
  });
});
