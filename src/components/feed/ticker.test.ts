import { describe, expect, it } from "vitest";

import { tickerItems } from "./ticker";

describe("tickerItems", () => {
  it("shows when it shipped (end month, else start), the code and a page link", () => {
    const items = tickerItems([
      {
        slug: "a",
        title: "Alpha",
        date: "2026-01",
        end: "2026-03",
        code: "web",
        visibility: "public",
      },
      {
        slug: "b",
        title: "Beta",
        date: "2025-12",
        code: "3d",
        visibility: "no-link",
      },
    ]);
    expect(items).toEqual([
      {
        slug: "a",
        title: "Alpha",
        when: "MAR 2026",
        code: "WEB",
        href: "/projects/a/",
      },
      {
        slug: "b",
        title: "Beta",
        when: "DEC 2025",
        code: "3D",
        href: "/projects/b/",
      },
    ]);
  });

  it("drops a hidden entry if one slips in", () => {
    expect(
      tickerItems([
        {
          slug: "h",
          title: "H",
          date: "2026-01",
          code: "ai",
          visibility: "hidden",
        },
      ])
    ).toEqual([]);
  });
});
