import { describe, expect, it } from "vitest";

import {
  HOME_SCENES,
  RAIL_ITEMS,
  railIndexFor,
  sceneOf,
  slidesOver,
} from "./scenes";

describe("home scenes", () => {
  it("are the brief's scenes, in page order, light/dark as specified", () => {
    expect(HOME_SCENES.map((s) => `${s.id}:${s.scene}`)).toEqual([
      "top:light",
      "about:dark",
      "timeline:dark",
      "work:light",
      "works:light",
      "studio:light",
      "ticker:light",
      "contact:dark",
    ]);
  });

  it("give the rail one labelled dot per scene except the ticker", () => {
    expect(RAIL_ITEMS).toEqual([
      { id: "top", label: "Intro" },
      { id: "about", label: "About" },
      { id: "timeline", label: "Timeline" },
      { id: "work", label: "Selected work" },
      { id: "works", label: "Works '26" },
      { id: "studio", label: "Studio" },
      { id: "contact", label: "Contact" },
    ]);
  });
});

describe("railIndexFor", () => {
  it("is the scene's own dot", () => {
    expect(railIndexFor("top")).toBe(0);
    expect(railIndexFor("works")).toBe(4);
    expect(railIndexFor("contact")).toBe(6);
  });

  it("keeps the last dot before a scene that has none (the ticker -> Studio)", () => {
    expect(railIndexFor("ticker")).toBe(railIndexFor("studio"));
  });

  it("is -1 for anything else", () => {
    expect(railIndexFor("main")).toBe(-1);
    expect(railIndexFor(null)).toBe(-1);
    expect(railIndexFor(undefined)).toBe(-1);
  });
});

describe("sceneOf / slidesOver", () => {
  it("knows each scene's tone and rejects a typo", () => {
    expect(sceneOf("about")).toBe("dark");
    expect(sceneOf("studio")).toBe("light");
    expect(() => sceneOf("abuot")).toThrow(/not a home scene/);
    expect(() => slidesOver("abuot")).toThrow(/not a home scene/);
  });

  it("slides a panel over the last only where the tone changes", () => {
    const sliding = HOME_SCENES.filter((s) => slidesOver(s.id)).map(
      (s) => s.id
    );
    expect(sliding).toEqual(["about", "work", "contact"]);
  });
});
