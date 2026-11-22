import { describe, expect, it } from "vitest";

import { coverImage, ogImage } from "./cover";

const conventional = {
  slug: "seawall",
  cover: {
    src: "/media/seawall/cover.webp",
    alt: "A flooded corridor",
    w: 1600,
    h: 1000,
  },
};

describe("coverImage", () => {
  it("offers the AVIF twins as a source and WebP as the fallback", () => {
    expect(coverImage(conventional, [640, 960])).toEqual({
      src: "/media/seawall/cover-640.webp",
      srcSet:
        "/media/seawall/cover-640.webp 640w, /media/seawall/cover-960.webp 960w",
      avifSrcSet:
        "/media/seawall/cover-640.avif 640w, /media/seawall/cover-960.avif 960w",
      w: 1600,
      h: 1000,
    });
  });

  it("uses the full-size file for 1600", () => {
    const image = coverImage(conventional, [960, 1600]);
    expect(image.src).toBe("/media/seawall/cover-960.webp");
    expect(image.srcSet).toBe(
      "/media/seawall/cover-960.webp 960w, /media/seawall/cover.webp 1600w"
    );
    expect(image.avifSrcSet).toBe(
      "/media/seawall/cover-960.avif 960w, /media/seawall/cover.avif 1600w"
    );
  });

  it("serves any other cover as it is (no renditions are assumed)", () => {
    const github = {
      slug: "some-repo",
      cover: { src: "/media/gh/o-some-repo.png", alt: "x", w: 1200, h: 630 },
    };
    expect(coverImage(github, [640, 960])).toEqual({
      src: "/media/gh/o-some-repo.png",
      w: 1200,
      h: 630,
    });
    // a cover in another project's folder is not this project's set
    const borrowed = {
      slug: "other",
      cover: { ...conventional.cover },
    };
    expect(coverImage(borrowed, [640])).toEqual({
      src: "/media/seawall/cover.webp",
      w: 1600,
      h: 1000,
    });
  });
});

describe("ogImage", () => {
  it("is og.png for a conventional cover", () => {
    expect(ogImage(conventional)).toEqual({
      url: "/media/seawall/og.png",
      width: 1200,
      height: 630,
      alt: "A flooded corridor",
    });
  });

  it("falls back to a local raster cover, and to nothing for SVG or remote", () => {
    expect(
      ogImage({
        slug: "r",
        cover: { src: "/media/gh/o-r.png", alt: "r cover", w: 1200, h: 630 },
      })
    ).toEqual({
      url: "/media/gh/o-r.png",
      width: 1200,
      height: 630,
      alt: "r cover",
    });
    expect(
      ogImage({
        slug: "r",
        cover: { src: "/media/_placeholder/cover.svg", alt: "p", w: 1, h: 1 },
      })
    ).toBeUndefined();
    expect(
      ogImage({
        slug: "r",
        cover: { src: "https://example.com/x.png", alt: "p", w: 1, h: 1 },
      })
    ).toBeUndefined();
  });
});
