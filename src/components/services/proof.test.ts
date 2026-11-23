import { describe, expect, it } from "vitest";

import type { ServiceId } from "@/lib/schema";

import { enquiryHref } from "./enquiry";
import { proofChips, proofHref } from "./proof";

type Source = {
  slug: string;
  title: string;
  date: string;
  visibility: string;
  proofFor?: ServiceId[];
};

const projects: Source[] = [
  {
    slug: "old-site",
    title: "Old site",
    date: "2025-03",
    visibility: "public",
    proofFor: ["websites"],
  },
  {
    slug: "new-site",
    title: "New site",
    date: "2026-05",
    visibility: "public",
    proofFor: ["websites", "webapps"],
  },
  {
    slug: "quiet",
    title: "Quiet one",
    date: "2026-01",
    visibility: "no-link",
    proofFor: ["websites"],
  },
  {
    slug: "secret",
    title: "Secret",
    date: "2026-06",
    visibility: "hidden",
    proofFor: ["websites"],
  },
  {
    slug: "game",
    title: "A game",
    date: "2026-01",
    visibility: "public",
    proofFor: ["games"],
  },
  {
    slug: "unproven",
    title: "No proof",
    date: "2026-01",
    visibility: "public",
  },
];

describe("proofChips", () => {
  it("picks only projects whose proofFor lists the service, newest first", () => {
    expect(proofChips(projects, "websites").map((c) => c.slug)).toEqual([
      "new-site",
      "quiet",
      "old-site",
    ]);
    expect(proofChips(projects, "webapps").map((c) => c.slug)).toEqual([
      "new-site",
    ]);
  });

  it("includes no-link projects but never hidden ones", () => {
    const slugs = proofChips(projects, "websites").map((c) => c.slug);
    expect(slugs).toContain("quiet");
    expect(slugs).not.toContain("secret");
  });

  it("links each chip to /projects/<slug>/", () => {
    expect(proofChips(projects, "games")).toEqual([
      { slug: "game", title: "A game", href: "/projects/game/" },
    ]);
    expect(proofHref("x-y")).toBe("/projects/x-y/");
  });

  it("is empty when nothing proves the service", () => {
    expect(proofChips(projects, "3d")).toEqual([]);
  });
});

describe("enquiryHref", () => {
  it("builds a mailto with the service in the subject", () => {
    expect(
      enquiryHref({ user: "me", domain: "example.com" }, "Games & interactive")
    ).toBe(
      "mailto:me@example.com?subject=Enquiry%3A%20Games%20%26%20interactive"
    );
  });
});
