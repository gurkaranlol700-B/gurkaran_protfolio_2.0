import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { site } from "../../../content/site";
import { Hero, META_SEPARATOR } from "./Hero";
import { ROBOT_KEYS_HINT, ROBOT_LABEL, ROBOT_POSTER } from "./RobotStage";

/** The hero as the server sends it (it is a server component). */
function serverHero() {
  const html = renderToString(<Hero />);
  return new DOMParser().parseFromString(html, "text/html");
}

describe("hero copy (content/site.ts)", () => {
  it("is headline option B, the AI//00 tag and a meta line built from bio", () => {
    const { hero, bio } = site;
    expect(hero).toEqual({
      line1: "Code, games,",
      line2: "agents, 3D",
      tag: "AI//00",
      meta: hero?.meta,
    });
    expect(hero?.meta.split(META_SEPARATOR)).toEqual([
      bio.class,
      `${bio.school}, ${bio.town}`,
      `${bio.region}, ${bio.country}`,
    ]);
    expect(hero?.meta.toUpperCase()).toBe(
      "CLASS 12 · CAMBRIDGE INTERNATIONAL SCHOOL, DASUYA · PUNJAB, INDIA"
    );
  });
});

describe("Hero", () => {
  it("server-renders the h1 as plain text: two lines and the coral dot", () => {
    const doc = serverHero();
    const h1 = doc.querySelector("h1")!;
    expect(h1.textContent).toBe("Code, games, agents, 3D");
    expect(Array.from(h1.children).map((line) => line.textContent)).toEqual([
      "Code, games,",
      "agents, 3D",
    ]);
    expect(h1.querySelector("[data-dot]")).not.toBeNull();
    // nothing in the server HTML hides or animates it
    expect(h1.closest("[style*='opacity'], [hidden]")).toBeNull();
  });

  it("puts the HUD row, the robot stage, the hint and the meta line in their slots", () => {
    const doc = serverHero();
    const hero = doc.querySelector("[data-hero]")!;
    expect(hero.textContent).toMatch(/^AI\/\/00Active/);
    expect(
      Array.from(
        doc.querySelectorAll("[data-hero-meta] [data-meta-item]"),
        (item) => item.textContent
      )
    ).toEqual([
      "Class 12",
      "· Cambridge International School, Dasuya",
      "· Punjab, India",
    ]);

    const figure = doc.querySelector("[data-hero-figure]")!;
    const stage = figure.querySelector("[data-robot-stage]")!;
    expect(stage.getAttribute("role")).toBe("img");
    expect(stage.getAttribute("aria-label")).toBe(ROBOT_LABEL);
    const callout = figure.querySelector("[data-hero-callout]")!;
    expect(callout.textContent).toBe("Drag to inspect");
    expect(callout.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("serves the poster first (fetched as the LCP image), and no canvas", () => {
    const doc = serverHero();
    const stage = doc.querySelector("[data-robot-stage]")!;
    const poster = stage.querySelector("img")!;
    expect(poster.getAttribute("src")).toBe(ROBOT_POSTER.src);
    expect([
      poster.getAttribute("width"),
      poster.getAttribute("height"),
    ]).toEqual(["1200", "1500"]);
    expect(poster.getAttribute("fetchpriority")).toBe("high");
    expect(poster.getAttribute("loading")).toBeNull();
    expect(stage.querySelector("canvas")).toBeNull();
    expect(stage.getAttribute("data-status")).toBe("idle");
  });

  it("is not focusable until the 3D is live, and mirrors a resting robot", () => {
    const doc = serverHero();
    const stage = doc.querySelector("[data-robot-stage]")!;
    expect(stage.hasAttribute("tabindex")).toBe(false);
    expect(stage.hasAttribute("aria-describedby")).toBe(false);
    expect(stage.getAttribute("data-yaw")).toBe("0.00");
    expect(stage.getAttribute("data-rendering")).toBe("paused");
    // the keyboard hint is in the page, hidden, ready to be the description
    const hint = Array.from(doc.querySelectorAll("[hidden]")).find(
      (el) => el.textContent === ROBOT_KEYS_HINT
    );
    expect(hint?.id).toBeTruthy();
  });
});
