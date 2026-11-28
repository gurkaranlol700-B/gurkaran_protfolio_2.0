import {
  LinearFilter,
  LinearMipmapLinearFilter,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  type IUniform,
} from "three";

import { CORNER_PX, PAPER_LINEAR } from "./ribbon-math";

/*
 * The ribbon's card material (master plan section 12, "Ribbon WebGL"):
 *
 *   bend    the vertex shader wraps each vertex's world x onto a cylinder:
 *           a = wx / R, x = R sin a, z += R (cos a - 1)
 *   RGB     the fragment shader samples the cover three times, red and blue
 *           offset sideways by uVel (clamped by the scene); a sample that
 *           falls outside UV 0..1 is masked to the paper behind the card
 *   colour  covers are SRGBColorSpace textures (decoded to linear on
 *           sampling) and the shader ends with <colorspace_fragment>, so a
 *           still card draws the cover's own pixels; no tone mapping
 *   corners the DOM cards' 16px radius, as an anti-aliased mask
 */

export const CARD_VERTEX = /* glsl */ `
uniform float uRadius;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  float a = world.x / uRadius;
  world.x = uRadius * sin(a);
  world.z += uRadius * (cos(a) - 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const CARD_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform float uVel;
uniform vec3 uBg;
uniform vec2 uSize;
uniform float uCorner;
varying vec2 vUv;

float inside(vec2 uv) {
  return step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
}

void main() {
  vec2 shift = vec2(uVel, 0.0);
  vec2 uvR = vUv + shift;
  vec2 uvB = vUv - shift;
  float r = mix(uBg.r, texture2D(uMap, uvR).r, inside(uvR));
  float g = texture2D(uMap, vUv).g;
  float b = mix(uBg.b, texture2D(uMap, uvB).b, inside(uvB));

  // rounded corners: a signed distance to the card's edge, in px
  vec2 p = (vUv - 0.5) * uSize;
  vec2 q = abs(p) - (uSize * 0.5 - uCorner);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCorner;
  float alpha = clamp(0.5 - d, 0.0, 1.0);

  gl_FragColor = vec4(r, g, b, alpha);
  #include <colorspace_fragment>
}
`;

/** Uniforms every card shares (one write updates them all). */
export type SharedUniforms = {
  uVel: IUniform<number>;
  uRadius: IUniform<number>;
  uBg: IUniform<Vector3>;
  uSize: IUniform<Vector2>;
  uCorner: IUniform<number>;
};

export function createSharedUniforms(): SharedUniforms {
  return {
    uVel: { value: 0 },
    uRadius: { value: 1000 },
    uBg: { value: new Vector3(...PAPER_LINEAR) },
    uSize: { value: new Vector2(1, 1) },
    uCorner: { value: CORNER_PX },
  };
}

/** One card's material: its cover, the shared uniforms. */
export function createCardMaterial(
  map: Texture,
  shared: SharedUniforms
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...shared, uMap: { value: map } },
    vertexShader: CARD_VERTEX,
    fragmentShader: CARD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

/**
 * A cover texture: sRGB, mipmapped, at the renderer's best anisotropy. The
 * source is already at most 1280px a side (ribbon-textures.ts).
 */
export function createCoverTexture(
  source: TexImageSource,
  anisotropy: number
): Texture {
  const texture = new Texture(source as HTMLImageElement);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = Math.max(1, anisotropy);
  texture.needsUpdate = true;
  return texture;
}
