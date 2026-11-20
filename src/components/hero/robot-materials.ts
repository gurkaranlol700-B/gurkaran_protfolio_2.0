import {
  MeshPhysicalMaterial,
  type Material,
  type MeshStandardMaterial,
} from "three";

/**
 * AI01's look for the hero: glossy black with coral light. The GLB keeps its
 * own material names; `createRobotMaterials` returns a replacement for the
 * ones we restyle, keyed by those names. Brushed titanium, joint metal and
 * the void visor keep the model's own metals.
 *
 * Colours are linear sRGB (three's working space). The page is paper, so the
 * shell is ink-tinted black (ink oklch(16% 0.01 260) is linear ≈ 0.0033,
 * 0.0040, 0.0060): the robot reads as the same black as the type it stands
 * in front of, and the clearcoat gives the studio's softboxes long, crisp
 * highlights over it.
 */

/** Coral, oklch(68% 0.2 33), as linear sRGB: the site's accent. */
export const CORAL_LINEAR = [0.9634, 0.1063, 0.0462] as const;

/**
 * The coral parts' emissive strength. Kept at or under 1.0: above it the
 * tone mapper rolls coral off towards peach.
 */
export const EMISSIVE_INTENSITY = 1;

/** Base colour under the coral light: a warm near-black, so unlit edges stay dark. */
const EMISSIVE_BASE = [0.02, 0.004, 0.002] as const;

/** The GLB's material names that are restyled. */
export const RESTYLED = {
  shell: "blackened-gunmetal",
  underSuit: "graphite-under-suit",
  strips: "crimson-emissive",
  core: "reactor-core",
} as const;

export type RobotMaterials = {
  /** Replacement material per GLB material name. */
  byName: ReadonlyMap<string, Material>;
  /** The reactor core: its emissive intensity breathes. */
  core: MeshStandardMaterial;
  all: readonly Material[];
};

export function createRobotMaterials(): RobotMaterials {
  // Outer armour: lacquered black, a thin clearcoat over a slightly metallic base.
  const shell = new MeshPhysicalMaterial({
    name: RESTYLED.shell,
    metalness: 0.35,
    roughness: 0.3,
    clearcoat: 0.6,
    clearcoatRoughness: 0.06,
  });
  shell.color.setRGB(0.006, 0.0068, 0.0085);

  // Under-suit: the same black, satin, so the plates separate from it.
  const underSuit = new MeshPhysicalMaterial({
    name: RESTYLED.underSuit,
    metalness: 0.5,
    roughness: 0.46,
    clearcoat: 0.25,
    clearcoatRoughness: 0.3,
  });
  underSuit.color.setRGB(0.0035, 0.0042, 0.0055);

  const coralLight = (name: string, extra = {}) => {
    const material = new MeshPhysicalMaterial({
      name,
      metalness: 0,
      roughness: 0.32,
      emissiveIntensity: EMISSIVE_INTENSITY,
      ...extra,
    });
    material.color.setRGB(...EMISSIVE_BASE);
    material.emissive.setRGB(...CORAL_LINEAR);
    return material;
  };

  // Strips, eyes and vents.
  const strips = coralLight(RESTYLED.strips);
  // The reactor: a glassy dome over the light.
  const core = coralLight(RESTYLED.core, {
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });

  const all = [shell, underSuit, strips, core];
  return {
    byName: new Map(all.map((m) => [m.name, m])),
    core,
    all,
  };
}
