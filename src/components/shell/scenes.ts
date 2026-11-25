// The home page's scenes, in page order. Plain data (no "use client"), so the
// Server Component page and the client SceneRail read the same list.

export type SceneTone = "light" | "dark";

export type HomeScene = {
  id: string;
  scene: SceneTone;
  /** The scene's dot on the rail (its accessible name); none: not on the rail. */
  rail?: string;
};

export const HOME_SCENES: readonly HomeScene[] = [
  { id: "top", scene: "light", rail: "Intro" },
  { id: "about", scene: "dark", rail: "About" },
  { id: "timeline", scene: "dark", rail: "Timeline" },
  { id: "work", scene: "light", rail: "Selected work" },
  { id: "works", scene: "light", rail: "Works '26" },
  { id: "studio", scene: "light", rail: "Studio" },
  { id: "ticker", scene: "light" },
  { id: "contact", scene: "dark", rail: "Contact" },
];

/** One rail item per scene that has a dot. */
export const RAIL_ITEMS: readonly { id: string; label: string }[] =
  HOME_SCENES.flatMap((s) => (s.rail ? [{ id: s.id, label: s.rail }] : []));

/**
 * The rail index for the scene with this id: its own dot, or for a scene
 * without one (the ticker) the dot of the last scene before it. -1 when the id
 * is not a home scene.
 */
export function railIndexFor(id: string | null | undefined): number {
  const at = HOME_SCENES.findIndex((s) => s.id === id);
  if (at < 0) return -1;
  for (let i = at; i >= 0; i--) {
    const index = RAIL_ITEMS.findIndex((r) => r.id === HOME_SCENES[i].id);
    if (index >= 0) return index;
  }
  return -1;
}

/** The scene with this id. Throws for an unknown id (a typo in the page). */
export function sceneOf(id: string): SceneTone {
  const scene = HOME_SCENES.find((s) => s.id === id);
  if (!scene) throw new Error(`"${id}" is not a home scene`);
  return scene.scene;
}

/**
 * Does the scene with this id begin a new tone (light after dark, or dark
 * after light)? Those slide over the one before as a stacked panel.
 */
export function slidesOver(id: string): boolean {
  const at = HOME_SCENES.findIndex((s) => s.id === id);
  if (at < 0) throw new Error(`"${id}" is not a home scene`);
  return at > 0 && HOME_SCENES[at - 1].scene !== HOME_SCENES[at].scene;
}

/**
 * A ScrollTrigger `refreshPriority` for the scene with this id, following
 * page order: earlier scenes get higher numbers, so they are refreshed first
 * and their pin spacing is in place before the scenes below them measure.
 * Every pinned scene uses this one scale. Throws for an unknown id.
 */
export function refreshPriorityFor(id: string): number {
  const at = HOME_SCENES.findIndex((s) => s.id === id);
  if (at < 0) throw new Error(`"${id}" is not a home scene`);
  return HOME_SCENES.length - at;
}
