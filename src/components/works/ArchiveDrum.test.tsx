import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ArchiveDrum } from "./ArchiveDrum";
import type { ProjectCardData } from "./ProjectCard.data";

const engine = vi.hoisted(() => ({
  startScroll: vi.fn(),
  stopScroll: vi.fn(),
}));

// Motion off: no engine, and the motion switch says "hold still" (reduced
// motion or ?qa=freeze).
vi.mock("@/components/motion/engine", () => ({
  useEngine: () => null,
  startScroll: engine.startScroll,
  stopScroll: engine.stopScroll,
}));
vi.mock("@/components/motion/use-motion-allowed", () => ({
  useMotionAllowed: () => false,
}));

const cards: ProjectCardData[] = ["Alpha", "Beta", "Gamma", "Delta"].map(
  (title, i) => ({
    slug: title.toLowerCase(),
    tag: `WEB//0${i + 1}`,
    title,
    summary: `${title} summary`,
    year: "2026",
    status: "live",
    statusLabel: "Live",
    cover: { src: `/media/${title}.webp`, alt: title, w: 1600, h: 1000 },
  })
);

function setup() {
  return render(
    <ArchiveDrum cards={cards} label="All projects">
      <ol aria-label="All projects">
        {cards.map((c) => (
          <li key={c.slug}>
            <article>{c.title}</article>
          </li>
        ))}
      </ol>
    </ArchiveDrum>
  );
}

beforeEach(() => {
  engine.startScroll.mockClear();
  engine.stopScroll.mockClear();
  window.history.replaceState(null, "", "/work/");
});

describe("ArchiveDrum with motion off (reduced motion, ?qa=freeze)", () => {
  it("offers the toggle, with the list as the default view", () => {
    const { container } = setup();
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Drum" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(container.querySelector("[data-archive-list]")).not.toHaveAttribute(
      "hidden"
    );
    expect(container.querySelector("[data-archive-stage]")).toBeNull();
  });

  it("opens the drum on request, and steps it instantly with no scroll lock", async () => {
    const user = userEvent.setup();
    const { container } = setup();
    await user.click(screen.getByRole("button", { name: "Drum" }));

    const stage = container.querySelector<HTMLElement>("[data-archive-stage]")!;
    expect(stage).toBeInTheDocument();
    expect(stage).toHaveAttribute("data-still", "");
    expect(container.querySelector("[data-archive-list]")).toHaveAttribute(
      "hidden"
    );
    // nothing holds the page's scroll
    expect(engine.stopScroll).not.toHaveBeenCalled();

    // a focused card turns the drum with the arrow keys; the new front card
    // is in place at once (no tween to wait for)
    const first = stage.querySelector<HTMLElement>('[data-face-index="0"]')!;
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Project 2 of 4: Beta"
    );
    expect(new URLSearchParams(window.location.search).get("i")).toBe("2");
    expect(
      stage.querySelector('[data-face-index="1"]')!.hasAttribute("data-front")
    ).toBe(true);

    fireEvent.keyDown(stage.querySelector('[data-face-index="1"]')!, {
      key: "End",
    });
    expect(screen.getByRole("status")).toHaveTextContent("Project 4 of 4");
  });

  it("leaves the page's keys alone when focus is outside the drum", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "Drum" }));
    const key = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.body.dispatchEvent(key);
    });
    expect(key.defaultPrevented).toBe(false);
    expect(new URLSearchParams(window.location.search).get("i")).toBeNull();
  });

  it("the wheel is the page's: nothing intercepts it", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "Drum" }));
    const wheel = new WheelEvent("wheel", {
      deltaY: 200,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      window.dispatchEvent(wheel);
    });
    expect(wheel.defaultPrevented).toBe(false);
  });

  it("the List toggle swaps back", async () => {
    const user = userEvent.setup();
    const { container } = setup();
    await user.click(screen.getByRole("button", { name: "Drum" }));
    await user.click(screen.getByRole("button", { name: "List" }));
    expect(container.querySelector("[data-archive-stage]")).toBeNull();
    expect(container.querySelector("[data-archive-list]")).not.toHaveAttribute(
      "hidden"
    );
  });
});
