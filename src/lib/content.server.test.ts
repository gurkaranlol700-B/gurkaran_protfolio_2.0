// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

// `server-only` throws outside a React Server Components build; neutralise it
// so the real loader can be exercised against the real content/ folder.
vi.mock("server-only", () => ({}));

import {
  getByCode,
  getFeatured,
  getFlagships,
  getLastSynced,
  getProject,
  getPublicProjects,
  getRecentlyShipped,
  getTimeline,
} from "./content.server";

describe("content.server (real content/)", () => {
  it("never exposes the hidden stub", () => {
    expect(getProject("wukong-ngplus-research")).toBeUndefined();
    expect(getPublicProjects().map((p) => p.slug)).not.toContain(
      "wukong-ngplus-research"
    );
    expect(JSON.stringify(getPublicProjects())).not.toMatch(
      /wukong|NG\+ save research/i
    );
    expect(
      getTimeline()
        .flatMap((g) => g.projects)
        .map((p) => p.slug)
    ).not.toContain("wukong-ngplus-research");
  });

  it("strips links from the no-link stub and the repo key from everyone", () => {
    const journey = getProject("journey-of-words");
    expect(journey?.visibility).toBe("no-link");
    expect(journey && "links" in journey).toBe(false);
    expect(JSON.stringify(getPublicProjects())).not.toContain(
      "journey-of-words.vercel.app"
    );
    for (const p of getPublicProjects()) expect("repo" in p).toBe(false);
  });

  it("keeps links on public stubs", () => {
    expect(getProject("skybound")?.links?.repo).toBe(
      "https://github.com/gurkaranlol800-oss/skybound-endless-runner"
    );
  });

  it("serves the selectors from the same public set", () => {
    expect(getPublicProjects().map((p) => p.slug)).toEqual([
      "journey-of-words",
      "skybound",
      "voice-typer",
    ]);
    expect(getFlagships().map((p) => p.slug)).toEqual(["voice-typer"]);
    expect(getFeatured()).toEqual([]);
    expect(getByCode("web").map((p) => p.slug)).toEqual(["journey-of-words"]);
    expect(getByCode("3d").map((p) => p.slug)).toEqual(["journey-of-words"]); // via tags
    expect(getRecentlyShipped(1).map((p) => p.slug)).toEqual([
      "journey-of-words",
    ]);
    expect(getTimeline().map((g) => g.label)).toEqual(["JUL 2026", "OCT 2026"]);
  });

  it("has no last-synced day yet (no project sets `updated`, no repos synced)", () => {
    expect(getLastSynced()).toBeNull();
  });

  it("memoises", () => {
    expect(getPublicProjects()).toBe(getPublicProjects());
  });
});
