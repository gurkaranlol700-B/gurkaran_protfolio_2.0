import { describe, expect, it } from "vitest";

import { codeNumbers } from "@/components/project/project-meta";
import { recentlyShipped, timeline } from "@/lib/content-select";
import type { PublicProject } from "@/lib/schema";

import {
  NOW_COUNT,
  buildTimeline,
  monthName,
  projectCount,
  rangeLabel,
} from "./timeline-data";

function project(
  slug: string,
  date: string,
  extra: Partial<PublicProject> = {}
): PublicProject {
  return {
    slug,
    title: slug.toUpperCase(),
    summary: `What ${slug} is.`,
    date,
    code: "web",
    kind: "personal",
    status: "shipped",
    visibility: "public",
    stack: ["TypeScript"],
    links: { repo: "https://github.com/o/r", live: "https://example.com/" },
    cover: { src: "/media/x/cover.webp", alt: "x", w: 1600, h: 1000 },
    facts: [{ label: "Facts", value: "1", source: "notes" }],
    bodyHtml: "<p>Body</p>",
    source: "manual",
    ...extra,
  };
}

const LIST: PublicProject[] = [
  project("alpha", "2026-07", { code: "ai" }),
  project("bravo", "2026-07", { code: "game", status: "in-progress" }),
  project("charlie", "2026-08", { code: "game", end: "2026-10" }),
  project("delta", "2026-10", { code: "web", status: "paused" }),
  project("echo", "2026-10", { code: "web", status: "live" }),
];

function build(list = LIST, n = NOW_COUNT) {
  return buildTimeline({
    groups: timeline(list),
    recent: recentlyShipped(list, n),
    tags: codeNumbers(list),
  });
}

describe("monthName / projectCount / rangeLabel", () => {
  it("names the month", () => {
    expect(monthName("2026-07")).toBe("July");
    expect(monthName("2026-12")).toBe("December");
    expect(monthName("2026-01")).toBe("January");
  });

  it("counts projects, singular and plural", () => {
    expect(projectCount(1)).toBe("1 project");
    expect(projectCount(7)).toBe("7 projects");
    expect(projectCount(0)).toBe("0 projects");
  });

  it("labels the months covered", () => {
    expect(rangeLabel("2026-07", "2026-10")).toBe("JUL–OCT 2026");
    expect(rangeLabel("2025-12", "2026-01")).toBe("DEC 2025–JAN 2026");
    expect(rangeLabel("2026-07", "2026-07")).toBe("JUL 2026");
  });
});

describe("buildTimeline", () => {
  it("makes one slide per month with work, oldest first, then NOW", () => {
    const { slides } = build();
    expect(slides.map((s) => s.key)).toEqual([
      "2026-07",
      "2026-08",
      "2026-10",
      "now",
    ]);
    expect(slides.map((s) => s.id)).toEqual([
      "timeline-2026-07",
      "timeline-2026-08",
      "timeline-2026-10",
      "timeline-now",
    ]);
  });

  it("labels each month: big word, heading, ghost word, pill and meta", () => {
    const [july] = build().slides;
    expect(july).toMatchObject({
      word: "July",
      heading: "July 2026",
      ghost: "JUL",
      pill: "Jul",
      pillDetail: "2026",
      meta: ["2026", "2 projects"],
    });
  });

  it("lists a month's projects with the site's CODE//NN and their page", () => {
    const [july] = build().slides;
    expect(july.items).toEqual([
      {
        slug: "alpha",
        tag: "AI//01",
        title: "ALPHA",
        summary: "What alpha is.",
        href: "/projects/alpha/",
      },
      {
        slug: "bravo",
        tag: "GAME//01",
        title: "BRAVO",
        summary: "What bravo is.",
        href: "/projects/bravo/",
        statusLabel: "In progress",
      },
    ]);
  });

  it("uses the same numbers as the archive (counted per code, oldest first)", () => {
    const tags = codeNumbers(LIST);
    for (const slide of build().slides) {
      for (const item of slide.items) {
        expect(item.tag).toBe(tags.get(item.slug));
      }
    }
    expect(tags.get("charlie")).toBe("GAME//02");
  });

  it("puts a project with an end date in its start month only", () => {
    const { slides } = build();
    const where = slides
      .filter((s) => s.key !== "now")
      .filter((s) => s.items.some((i) => i.slug === "charlie"))
      .map((s) => s.key);
    expect(where).toEqual(["2026-08"]);
  });

  it("marks only unfinished work with a status", () => {
    const items = build().slides.flatMap((s) => s.items);
    const byslug = new Map(items.map((i) => [i.slug, i.statusLabel]));
    expect(byslug.get("delta")).toBe("Paused");
    expect(byslug.get("echo")).toBeUndefined();
    expect(byslug.get("alpha")).toBeUndefined();
  });

  it("fills NOW from the recently shipped list, newest first", () => {
    const now = build().slides.at(-1)!;
    expect(now).toMatchObject({
      key: "now",
      word: "Now",
      heading: "Now",
      ghost: "NOW",
      pill: "Now",
      meta: ["Latest shipped", "OCT 2026"],
    });
    expect(now.pillDetail).toBeUndefined();
    // charlie ended in October; echo is live in October; paused and
    // in-progress work is not "shipped"
    expect(now.items.map((i) => i.slug)).toEqual(["charlie", "echo", "alpha"]);
  });

  it("leaves NOW out when nothing has shipped", () => {
    const unfinished = [project("one", "2026-07", { status: "in-progress" })];
    const { slides } = build(unfinished);
    expect(slides.map((s) => s.key)).toEqual(["2026-07"]);
  });

  it("gives the scene's kicker the months covered and the count", () => {
    expect(build().meta).toEqual(["JUL–OCT 2026", "5 projects"]);
  });

  it("handles an empty archive", () => {
    expect(build([])).toEqual({ meta: [], slides: [] });
  });

  it("hands on nothing but what a slide shows", () => {
    const item = build().slides[0].items[0];
    expect(Object.keys(item).sort()).toEqual(
      ["href", "slug", "summary", "tag", "title"].sort()
    );
    const text = JSON.stringify(build());
    expect(text).not.toContain("github.com");
    expect(text).not.toContain("example.com");
    expect(text).not.toContain("Body");
    expect(text).not.toContain("public");
  });

  it("refuses a project without a number", () => {
    expect(() =>
      buildTimeline({
        groups: timeline(LIST),
        recent: [],
        tags: new Map(),
      })
    ).toThrow(/No CODE\/\/NN number for "alpha"/);
  });
});
