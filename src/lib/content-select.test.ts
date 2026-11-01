// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { lastSynced } from "./content-select";

afterEach(() => {
  vi.doUnmock("gray-matter");
  vi.doUnmock("marked");
  vi.doUnmock("zod");
  vi.resetModules();
});

describe("content-select", () => {
  it("loads without the parser stack (gray-matter, marked, zod), so a client island can import it", async () => {
    vi.resetModules();
    for (const dep of ["gray-matter", "marked", "zod"]) {
      vi.doMock(dep, () => {
        throw new Error(`content-select pulled in ${dep}`);
      });
    }
    const select = await import("./content-select");
    expect(Object.keys(select).sort()).toEqual([
      "byCode",
      "featured",
      "flagships",
      "lastSynced",
      "monthLabel",
      "recentlyShipped",
      "sortProjects",
      "timeline",
    ]);
  });

  it("content-core still re-exports every selector (public API unchanged)", async () => {
    const select = await import("./content-select");
    const core = await import("./content-core");
    for (const [name, fn] of Object.entries(select)) {
      expect(core[name as keyof typeof core], name).toBe(fn);
    }
  });
});

describe("lastSynced", () => {
  it("is null when nothing carries a date", () => {
    expect(lastSynced([], [])).toBeNull();
    expect(lastSynced([{}, { updated: undefined }], [])).toBeNull();
  });

  it("is the latest project `updated` day", () => {
    expect(
      lastSynced([{ updated: "2026-09-30" }, {}, { updated: "2026-10-02" }], [])
    ).toBe("2026-10-02");
  });

  it("is the latest GitHub push, cut to the UTC day", () => {
    expect(
      lastSynced(
        [],
        [
          { pushedAt: "2026-10-30T08:00:00Z" },
          // 23:30 in India on the 31st is 18:00 UTC on the 31st
          { pushedAt: "2026-10-31T23:30:00+05:30" },
          // 01:00 in India on 1 Nov is still 31 Oct in UTC
          { pushedAt: "2026-11-01T01:00:00+05:30" },
        ]
      )
    ).toBe("2026-10-31");
  });

  it("takes the max across both sources", () => {
    expect(
      lastSynced(
        [{ updated: "2026-11-01" }],
        [{ pushedAt: "2026-10-31T12:00:00Z" }]
      )
    ).toBe("2026-11-01");
    expect(
      lastSynced(
        [{ updated: "2026-10-01" }],
        [{ pushedAt: "2026-10-31T12:00:00Z" }]
      )
    ).toBe("2026-10-31");
  });
});
