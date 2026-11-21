import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";

import { SceneRail } from "./SceneRail";
import { HOME_SCENES } from "./scenes";
import { installIntersectionObserver } from "./testing/intersection";

let io: ReturnType<typeof installIntersectionObserver>;
let media: ReturnType<typeof installMatchMedia>;
const scrolled: string[] = [];

function Page() {
  return (
    <>
      {HOME_SCENES.map((s) => (
        <section key={s.id} id={s.id} data-panel="" data-scene={s.scene} />
      ))}
      <SceneRail />
    </>
  );
}

beforeEach(() => {
  io = installIntersectionObserver();
  media = installMatchMedia();
  scrolled.length = 0;
  // jsdom has no scrollIntoView: record where the rail sends the page
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id);
  };
});

afterEach(() => {
  media.restore();
  delete (Element.prototype as Partial<Element>).scrollIntoView;
  vi.unstubAllGlobals();
});

const current = () =>
  screen
    .getAllByRole("button")
    .find((b) => b.getAttribute("aria-current") === "step")
    ?.getAttribute("aria-label");

describe("SceneRail", () => {
  it("has one labelled dot per scene, Intro active and light at first", () => {
    const { container } = render(<Page />);
    expect(
      screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))
    ).toEqual([
      "Intro",
      "About",
      "Timeline",
      "Selected work",
      "Works '26",
      "Studio",
      "Contact",
    ]);
    expect(current()).toBe("Intro");
    expect(container.querySelector("[data-scene-rail]")).toHaveAttribute(
      "data-scene-colors",
      "light"
    );
  });

  it("follows the scene at the viewport centre: dot and colours", () => {
    const { container } = render(<Page />);
    const holder = container.querySelector("[data-scene-rail]");

    act(() => io.cross(["timeline"]));
    expect(current()).toBe("Timeline");
    expect(holder).toHaveAttribute("data-scene-colors", "dark");

    act(() => io.cross(["works"]));
    expect(current()).toBe("Works '26");
    expect(holder).toHaveAttribute("data-scene-colors", "light");

    // the ticker has no dot: Studio stays lit
    act(() => io.cross(["ticker"]));
    expect(current()).toBe("Studio");

    act(() => io.cross(["ticker", "contact"]));
    expect(current()).toBe("Contact");
    expect(holder).toHaveAttribute("data-scene-colors", "dark");
  });

  it("scrolls to a scene when its dot is chosen", async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole("button", { name: "Studio" }));
    expect(scrolled).toEqual(["studio"]);
  });
});
