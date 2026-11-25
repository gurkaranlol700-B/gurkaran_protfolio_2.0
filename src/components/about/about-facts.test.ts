import { describe, expect, it } from "vitest";

import type { Code } from "@/lib/codes";

import {
  aboutFacts,
  anyMultiCoded,
  clientWork,
  codeCounts,
} from "./about-facts";

type P = {
  slug: string;
  title: string;
  summary: string;
  date: string;
  code: Code;
  tags?: Code[];
  kind: string;
};

const p = (slug: string, code: Code, extra: Partial<P> = {}): P => ({
  slug,
  title: slug,
  summary: `${slug} summary`,
  date: "2026-07",
  code,
  kind: "personal",
  ...extra,
});

describe("codeCounts", () => {
  it("counts primary codes and tags, the way /work/[code] filters", () => {
    const counts = codeCounts([
      p("a", "ai"),
      p("b", "auto", { tags: ["ai"] }),
      p("c", "3d"),
      p("d", "web", { tags: ["3d"] }),
    ]);
    expect(counts).toEqual([
      { code: "ai", name: "AI & Agents", count: 2 },
      { code: "auto", name: "Automation", count: 1 },
      { code: "web", name: "Web & SaaS", count: 1 },
      { code: "3d", name: "3D / CGI", count: 2 },
    ]);
  });

  it("keeps the display order and drops empty codes", () => {
    expect(codeCounts([p("x", "3d"), p("y", "ai")]).map((c) => c.code)).toEqual(
      ["ai", "3d"]
    );
    expect(codeCounts([])).toEqual([]);
  });
});

describe("clientWork", () => {
  it("lists only client projects, newest first, as plain props", () => {
    const list = clientWork([
      p("old", "web", { kind: "client", date: "2026-07" }),
      p("mine", "web"),
      p("new", "web", { kind: "client", date: "2026-10" }),
    ]);
    expect(list).toEqual([
      { slug: "new", title: "new", summary: "new summary" },
      { slug: "old", title: "old", summary: "old summary" },
    ]);
  });
});

describe("aboutFacts", () => {
  it("bundles the total, the counts and the clients", () => {
    const projects = [p("a", "ai"), p("v", "web", { kind: "client" })];
    expect(aboutFacts(projects)).toEqual({
      total: 2,
      counts: [
        { code: "ai", name: "AI & Agents", count: 1 },
        { code: "web", name: "Web & SaaS", count: 1 },
      ],
      multiCoded: false,
      clients: [{ slug: "v", title: "v", summary: "v summary" }],
    });
  });
});

describe("anyMultiCoded", () => {
  it("is true only when a project counts under a second code", () => {
    expect(anyMultiCoded([p("a", "ai"), p("b", "web")])).toBe(false);
    expect(anyMultiCoded([p("a", "ai", { tags: ["ai"] })])).toBe(false);
    expect(
      anyMultiCoded([p("a", "ai"), p("b", "auto", { tags: ["ai"] })])
    ).toBe(true);
  });
});
