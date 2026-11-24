import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicProject } from "@/lib/schema";

const shipped = vi.hoisted(() => ({ value: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/content.server", () => ({
  getRecentlyShipped: () => shipped.value,
}));

import { ShippedTicker } from "./ShippedTicker";

function project(slug: string): PublicProject {
  return {
    slug,
    title: slug.toUpperCase(),
    date: "2026-01",
    code: "web",
    visibility: "public",
  } as PublicProject;
}

beforeEach(() => {
  shipped.value = [];
});

describe("ShippedTicker", () => {
  it("keeps the #ticker section with a quiet line when nothing has shipped", () => {
    const { container } = render(<ShippedTicker />);
    const section = container.querySelector("#ticker");
    expect(section).not.toBeNull();
    expect(section).toHaveAttribute("data-scene", "light");
    expect(
      screen.getByRole("heading", { name: "Recently shipped" })
    ).toBeInTheDocument();
    expect(screen.getByText("Nothing shipped yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("lists the entries once for readers; the loop copy is hidden", () => {
    shipped.value = [project("a"), project("b")];
    const { container } = render(<ShippedTicker />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    const copy = container.querySelector('[aria-hidden="true"]');
    expect(copy).not.toBeNull();
    expect(copy?.querySelectorAll("a")).toHaveLength(2);
    expect(copy).toHaveAttribute("inert");
  });
});
