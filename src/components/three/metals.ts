// Ported from vaid-jewellers src/components/three/metals.ts (V4). Changes: no V4 swatch order (SWATCH_METALS); QualityTier comes from the kit's stage-context; the re-tint default is the material's own, not a V4 page token.

import type { QualityTier } from "./stage-context";

/**
 * Physically based material presets for the procedural jewellery (the Vaid
 * ring).
 *
 * Pure data and maths only: no three.js values, so UI code can read the labels
 * without pulling the WebGL bundle into its page.
 *
 * Colours are LINEAR RGB reflectance (the "F0" a metal reflects head-on). The
 * values and roughness come from the V4 art direction (design/v4-direction.md
 * §8.2), which was written against `THREE.NeutralToneMapping`, the tone mapper the
 * kit's Stage uses.
 */

/** Linear-space RGB, each channel 0..1. */
export type Linear = readonly [number, number, number];

export type MetalId = "gold22" | "gold18" | "rose18" | "white18" | "silver925";

/** The numbers a material actually needs. Lerp-able. */
export type MetalParams = {
  color: Linear;
  metalness: number;
  roughness: number;
  /** A thin lacquer-like layer. Used on rhodium-plated white gold for a crisper highlight. */
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
};

export type MetalPreset = MetalParams & { id: MetalId; label: string };

export const METALS: Record<MetalId, MetalPreset> = {
  gold22: {
    id: "gold22",
    label: "22K yellow gold",
    color: [1, 0.66, 0.24],
    metalness: 1,
    roughness: 0.14,
    clearcoat: 0,
    clearcoatRoughness: 0,
    envMapIntensity: 1.15,
  },
  gold18: {
    id: "gold18",
    label: "18K yellow gold",
    color: [0.98, 0.74, 0.4],
    metalness: 1,
    roughness: 0.12,
    clearcoat: 0,
    clearcoatRoughness: 0,
    envMapIntensity: 1.15,
  },
  rose18: {
    id: "rose18",
    label: "18K rose gold",
    color: [0.96, 0.6, 0.48],
    metalness: 1,
    roughness: 0.15,
    clearcoat: 0,
    clearcoatRoughness: 0,
    envMapIntensity: 1.1,
  },
  white18: {
    id: "white18",
    label: "18K white gold",
    color: [0.8, 0.81, 0.83],
    metalness: 1,
    roughness: 0.06,
    clearcoat: 0.35,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.3,
  },
  silver925: {
    id: "silver925",
    label: "92.5 silver",
    color: [0.96, 0.95, 0.92],
    metalness: 1,
    roughness: 0.2,
    clearcoat: 0,
    clearcoatRoughness: 0,
    envMapIntensity: 1.2,
  },
};

export const METAL_IDS = Object.keys(METALS) as MetalId[];

/** Default duration of a metal re-tint (useMetalMaterial), ms. */
export const METAL_TRANSITION_MS = 600;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Interpolate two metals. Colour mixes in linear space, which is what light does. */
export function lerpMetal(
  a: MetalParams,
  b: MetalParams,
  t: number
): MetalParams {
  const k = clamp01(t);
  if (k === 0) return pickParams(a);
  if (k === 1) return pickParams(b);
  return {
    color: [
      mix(a.color[0], b.color[0], k),
      mix(a.color[1], b.color[1], k),
      mix(a.color[2], b.color[2], k),
    ],
    metalness: mix(a.metalness, b.metalness, k),
    roughness: mix(a.roughness, b.roughness, k),
    clearcoat: mix(a.clearcoat, b.clearcoat, k),
    clearcoatRoughness: mix(a.clearcoatRoughness, b.clearcoatRoughness, k),
    envMapIntensity: mix(a.envMapIntensity, b.envMapIntensity, k),
  };
}

function pickParams(p: MetalParams): MetalParams {
  return {
    color: [p.color[0], p.color[1], p.color[2]],
    metalness: p.metalness,
    roughness: p.roughness,
    clearcoat: p.clearcoat,
    clearcoatRoughness: p.clearcoatRoughness,
    envMapIntensity: p.envMapIntensity,
  };
}

// --------------------------------------------------------------------------- colour

function srgbChannelToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearChannelToSrgb(c: number): number {
  const v = clamp01(c);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

const HEX = /^#([0-9a-f]{6})$/i;

/** "#ffd486" -> linear RGB. */
export function hexToLinear(hex: string): Linear {
  const match = HEX.exec(hex);
  if (!match) throw new Error(`"${hex}" is not a #rrggbb colour`);
  const n = parseInt(match[1], 16);
  return [
    srgbChannelToLinear(((n >> 16) & 255) / 255),
    srgbChannelToLinear(((n >> 8) & 255) / 255),
    srgbChannelToLinear((n & 255) / 255),
  ];
}

/** Linear RGB -> "#rrggbb" (sRGB). */
export function linearToHex(color: Linear): string {
  return `#${color
    .map((c) =>
      Math.round(linearChannelToSrgb(c) * 255)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
}

// ---------------------------------------------------------------------------- gems

export type GemId = "diamond" | "ruby" | "emerald" | "sapphire";

/** Settings for drei's MeshRefractionMaterial. */
export type GemPreset = {
  id: GemId;
  label: string;
  color: Linear;
  /** Index of refraction: diamond 2.42, corundum (ruby, sapphire) 1.77, beryl (emerald) 1.58. */
  ior: number;
  /** Internal reflections traced per pixel. More = more fire, more GPU. */
  bounces: number;
  /** Chromatic dispersion. Subtle, or it reads as a rainbow toy. */
  aberrationStrength: number;
  /** Edge whitening at grazing angles. */
  fresnel: number;
  /**
   * Brightness multiplier on what the stone refracts. Above 1 pushes the bright
   * facets to clipped white against the dark ones: the "sparkle" contrast a
   * photographed diamond has, instead of a grey glass look.
   */
  exposure: number;
};

export const GEMS: Record<GemId, GemPreset> = {
  diamond: {
    id: "diamond",
    label: "Diamond",
    color: [1, 1, 1],
    ior: 2.42,
    bounces: 3,
    aberrationStrength: 0.01,
    fresnel: 1,
    exposure: 1.7,
  },
  ruby: {
    id: "ruby",
    label: "Ruby",
    color: hexToLinear("#d4204a"),
    ior: 1.77,
    bounces: 2,
    aberrationStrength: 0,
    fresnel: 0.6,
    exposure: 1.35,
  },
  emerald: {
    id: "emerald",
    label: "Emerald",
    color: hexToLinear("#27a36c"),
    ior: 1.58,
    bounces: 2,
    aberrationStrength: 0,
    fresnel: 0.6,
    exposure: 1.35,
  },
  sapphire: {
    id: "sapphire",
    label: "Blue sapphire",
    color: hexToLinear("#2a52be"),
    ior: 1.77,
    bounces: 2,
    aberrationStrength: 0,
    fresnel: 0.6,
    exposure: 1.35,
  },
};

/** Cheaper gem settings for weak GPUs (PerformanceMonitor decline, mobile). */
export function gemForTier(gem: GemPreset, tier: QualityTier): GemPreset {
  if (tier === "high") return gem;
  return { ...gem, bounces: Math.min(gem.bounces, 2), aberrationStrength: 0 };
}
