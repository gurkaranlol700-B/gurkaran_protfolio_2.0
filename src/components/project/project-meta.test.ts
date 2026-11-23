import { describe, expect, it } from "vitest";

import type { Code } from "@/lib/codes";

import {
  STATUS_LABEL,
  codeNumbers,
  nextInOrder,
  yearLabel,
} from "./project-meta";

const p = (slug: string, code: Code, date: string, title = slug) => ({
  slug,
  code,
  date,
  title,
});

describe("codeNumbers", () => {
  it("numbers each code from 01, oldest first", () => {
    const tags = codeNumbers([
      p("new-game", "game", "2026-10"),
      p("web-one", "web", "2026-08"),
      p("old-game", "game", "2026-07"),
      p("mid-game", "game", "2026-09"),
    ]);
    expect(Object.fromEntries(tags)).toEqual({
      "old-game": "GAME//01",
      "mid-game": "GAME//02",
      "new-game": "GAME//03",
      "web-one": "WEB//01",
    });
  });

  it("breaks a same-month tie by title, then slug", () => {
    const tags = codeNumbers([
      p("zeta", "ai", "2026-07", "Voice Typer"),
      p("alpha", "ai", "2026-07", "Custom Claude skills"),
      p("b", "ai", "2026-07", "Same"),
      p("a", "ai", "2026-07", "Same"),
    ]);
    expect(tags.get("alpha")).toBe("AI//01");
    expect(tags.get("a")).toBe("AI//02");
    expect(tags.get("b")).toBe("AI//03");
    expect(tags.get("zeta")).toBe("AI//04");
  });

  it("counts the primary code only (tags never take a number)", () => {
    const tags = codeNumbers([
      { ...p("lab", "3d", "2026-08"), tags: ["ai"] as Code[] },
      p("agent", "ai", "2026-09"),
    ]);
    expect(tags.get("lab")).toBe("3D//01");
    expect(tags.get("agent")).toBe("AI//01");
  });

  it("does not depend on the input order", () => {
    const list = [
      p("c", "web", "2026-09"),
      p("a", "web", "2026-07"),
      p("b", "web", "2026-08"),
    ];
    expect(codeNumbers(list)).toEqual(codeNumbers([...list].reverse()));
  });

  it("numbers only what it is given, so a missing project leaves no gap", () => {
    // The pages pass the public list: a hidden project never takes a number,
    // so the sequence never reveals that one exists.
    const tags = codeNumbers([
      p("first", "game", "2026-07"),
      p("third", "game", "2026-10"),
    ]);
    expect([...tags.values()].sort()).toEqual(["GAME//01", "GAME//02"]);
  });
});

describe("nextInOrder", () => {
  const list = [{ slug: "a" }, { slug: "b" }, { slug: "c" }];

  it("returns the following item and wraps at the end", () => {
    expect(nextInOrder(list, "a")?.slug).toBe("b");
    expect(nextInOrder(list, "b")?.slug).toBe("c");
    expect(nextInOrder(list, "c")?.slug).toBe("a");
  });

  it("returns undefined for an unknown slug or a list of one", () => {
    expect(nextInOrder(list, "zz")).toBeUndefined();
    expect(nextInOrder([{ slug: "a" }], "a")).toBeUndefined();
    expect(nextInOrder([], "a")).toBeUndefined();
  });
});

describe("yearLabel", () => {
  it("shows the start year, and a range only when the end year differs", () => {
    expect(yearLabel("2026-07")).toBe("2026");
    expect(yearLabel("2026-07", "2026-10")).toBe("2026");
    expect(yearLabel("2025-11", "2026-02")).toBe("2025–2026");
  });
});

describe("STATUS_LABEL", () => {
  it("has plain words for every status", () => {
    expect(STATUS_LABEL).toEqual({
      live: "Live",
      shipped: "Shipped",
      "in-progress": "In progress",
      paused: "Paused",
    });
  });
});
