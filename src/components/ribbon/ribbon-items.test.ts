import { describe, expect, it } from "vitest";

import { ribbonItems } from "./ribbon-items";

const project = (slug: string, src = `/media/${slug}/cover.webp`) => ({
  slug,
  title: `Title ${slug}`,
  summary: `Summary ${slug}`,
  cover: { src, alt: `Alt ${slug}`, w: 1600, h: 1000 },
  // anything else a project carries must not reach the card
  bodyHtml: "<p>body</p>",
  links: { repo: "https://example.com/repo" },
});

describe("ribbonItems", () => {
  it("keeps the order and only the card's fields", () => {
    const items = ribbonItems([project("b"), project("a")]);
    expect(items.map((i) => i.slug)).toEqual(["b", "a"]);
    expect(Object.keys(items[0]).sort()).toEqual(
      ["cover", "href", "slug", "summary", "texture", "title"].sort()
    );
    expect(items[0]).toMatchObject({
      href: "/projects/b/",
      title: "Title b",
      summary: "Summary b",
    });
  });

  it("offers the 640 and 960 renditions and textures from the 960 WebP", () => {
    const [item] = ribbonItems([project("seawall")]);
    expect(item.cover.src).toBe("/media/seawall/cover-640.webp");
    expect(item.cover.srcSet).toBe(
      "/media/seawall/cover-640.webp 640w, /media/seawall/cover-960.webp 960w"
    );
    expect(item.cover.avifSrcSet).toBe(
      "/media/seawall/cover-640.avif 640w, /media/seawall/cover-960.avif 960w"
    );
    expect(item.cover).toMatchObject({ w: 1600, h: 1000 });
    expect(item.texture).toBe("/media/seawall/cover-960.webp");
  });

  it("serves an unconventional cover as it is", () => {
    const [item] = ribbonItems([
      project("x", "/media/_placeholder/cover.webp"),
    ]);
    expect(item.cover.srcSet).toBeUndefined();
    expect(item.cover.src).toBe("/media/_placeholder/cover.webp");
    expect(item.texture).toBe("/media/_placeholder/cover.webp");
  });
});
