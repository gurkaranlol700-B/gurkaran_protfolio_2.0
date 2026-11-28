import {
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";

import { RibbonDriver } from "./ribbon-driver";
import { MAX_TEXTURE_PX, PAPER_LINEAR } from "./ribbon-math";
import {
  CARD_FRAGMENT,
  CARD_VERTEX,
  createCardMaterial,
  createCoverTexture,
  createSharedUniforms,
} from "./ribbon-shader";
import { fitToTexture, loadAll, textureSources } from "./ribbon-textures";

describe("the card shader (section 12)", () => {
  it("wraps world x onto the cylinder in the vertex shader", () => {
    expect(CARD_VERTEX).toContain("float a = world.x / uRadius;");
    expect(CARD_VERTEX).toContain("world.x = uRadius * sin(a);");
    expect(CARD_VERTEX).toContain("world.z += uRadius * (cos(a) - 1.0);");
  });

  it("samples the cover three times, shifted by uVel, masked outside UV 0..1", () => {
    const taps = CARD_FRAGMENT.match(/texture2D\(uMap/g) ?? [];
    expect(taps).toHaveLength(3);
    expect(CARD_FRAGMENT).toContain("vec2 shift = vec2(uVel, 0.0);");
    expect(CARD_FRAGMENT).toMatch(
      /mix\(uBg\.r, texture2D\(uMap, uvR\)\.r, inside\(uvR\)\)/
    );
    expect(CARD_FRAGMENT).toMatch(
      /mix\(uBg\.b, texture2D\(uMap, uvB\)\.b, inside\(uvB\)\)/
    );
  });

  it("ends in <colorspace_fragment>, with tone mapping off", () => {
    expect(CARD_FRAGMENT.trim().split("\n").at(-2)?.trim()).toBe(
      "#include <colorspace_fragment>"
    );
    expect(CARD_FRAGMENT).not.toContain("tonemapping_fragment");
    const material = createCardMaterial(new Texture(), createSharedUniforms());
    expect(material.toneMapped).toBe(false);
    expect(material.transparent).toBe(true);
    material.dispose();
  });

  it("shares one set of uniforms across every card", () => {
    const shared = createSharedUniforms();
    const a = createCardMaterial(new Texture(), shared);
    const b = createCardMaterial(new Texture(), shared);
    expect(a.uniforms.uVel).toBe(b.uniforms.uVel);
    expect(a.uniforms.uRadius).toBe(shared.uRadius);
    expect(a.uniforms.uMap).not.toBe(b.uniforms.uMap);
    shared.uVel.value = 0.01;
    expect(b.uniforms.uVel.value).toBe(0.01);
    // the mask colour is the paper token, in linear light
    expect(shared.uBg.value).toEqual(new Vector3(...PAPER_LINEAR));
    a.dispose();
    b.dispose();
  });
});

describe("cover textures", () => {
  it("are sRGB, mipmapped, at the renderer's anisotropy", () => {
    const img = document.createElement("img");
    const texture = createCoverTexture(img, 16);
    expect(texture.colorSpace).toBe(SRGBColorSpace);
    expect(texture.generateMipmaps).toBe(true);
    expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
    expect(texture.anisotropy).toBe(16);
    expect(createCoverTexture(img, 0).anisotropy).toBe(1);
    texture.dispose();
  });

  const fakeImage = (width: number, height: number) => {
    const img = document.createElement("img");
    Object.defineProperty(img, "naturalWidth", { value: width });
    Object.defineProperty(img, "naturalHeight", { value: height });
    return img;
  };

  it("keep a 960 cover as it is, and cap anything larger at 1280px", () => {
    const small = fakeImage(960, 600);
    expect(fitToTexture(small)).toBe(small);
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(null);
    const big = fitToTexture(fakeImage(1600, 1000)) as HTMLCanvasElement;
    expect(big).toBeInstanceOf(HTMLCanvasElement);
    expect([big.width, big.height]).toEqual([MAX_TEXTURE_PX, 800]);
    getContext.mockRestore();
  });

  it("come from the DOM card's chosen image, else the item's own source", () => {
    const stage = document.createElement("div");
    stage.innerHTML =
      '<a data-ribbon-card=""><img></a><a data-ribbon-card=""><img></a>';
    const [first] = Array.from(stage.querySelectorAll("img"));
    Object.defineProperty(first, "currentSrc", {
      value: "http://localhost/media/a/cover-960.avif",
    });
    expect(textureSources(stage, ["/a.webp", "/b.webp"])).toEqual([
      "http://localhost/media/a/cover-960.avif",
      "/b.webp",
    ]);
  });

  it("build nothing when the scene went away during the decode", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let disposed = false;
    const make = vi.fn(() => "texture");
    const decode = vi.fn(async () => {
      await gate;
      return fakeImage(960, 600);
    });
    const loading = loadAll(["/a", "/b"], make, () => disposed, decode);
    disposed = true;
    release();
    expect(await loading).toBeNull();
    expect(make).not.toHaveBeenCalled();
  });

  it("build one per source when still wanted, and reject on a failed decode", async () => {
    const decode = vi.fn(async () => fakeImage(960, 600));
    const made = await loadAll(
      ["/a", "/b"],
      () => "t",
      () => false,
      decode
    );
    expect(made).toEqual(["t", "t"]);
    await expect(
      loadAll(
        ["/a"],
        () => "t",
        () => false,
        () => Promise.reject(new Error("decode failed"))
      )
    ).rejects.toThrow("decode failed");
  });
});

describe("RibbonDriver", () => {
  it("tells listeners and the WebGL waker about offset, pin and layout changes", () => {
    const driver = new RibbonDriver();
    const heard = vi.fn();
    const wake = vi.fn();
    const unsubscribe = driver.subscribe(heard);
    const detach = driver.attach(wake);
    driver.setOffset(2);
    driver.setOffset(2); // no change, no news
    driver.setPinned(true);
    driver.setLayout(null);
    expect(heard).toHaveBeenCalledTimes(3);
    expect(wake).toHaveBeenCalledTimes(3);
    driver.setOffset(Number.NaN);
    expect(driver.offset).toBe(2);

    detach();
    driver.setOffset(3);
    expect(wake).toHaveBeenCalledTimes(3);
    unsubscribe();
    driver.setOffset(4);
    expect(heard).toHaveBeenCalledTimes(4);
  });

  it("a stale detach leaves a newer waker alone", () => {
    const driver = new RibbonDriver();
    const first = vi.fn();
    const second = vi.fn();
    const detachFirst = driver.attach(first);
    driver.attach(second);
    detachFirst();
    driver.setOffset(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it("counts frames for an observer, and resets to the start", () => {
    const driver = new RibbonDriver();
    const seen: number[] = [];
    driver.observeFrames((n) => seen.push(n));
    driver.frameDrawn();
    driver.frameDrawn();
    driver.observeFrames(null);
    driver.frameDrawn();
    expect(seen).toEqual([0, 1, 2]);
    driver.setOffset(5);
    driver.setPinned(true);
    driver.reset();
    expect(driver).toMatchObject({ offset: 0, pinned: false, layout: null });
  });

  it("hands the observer each frame's RGB shift, and the last one on attach", () => {
    const driver = new RibbonDriver();
    const seen: [number, number][] = [];
    driver.frameDrawn(0.012);
    driver.observeFrames((n, shift) => seen.push([n, shift]));
    driver.frameDrawn(-0.004);
    driver.frameDrawn();
    expect(seen).toEqual([
      [1, 0.012],
      [2, -0.004],
      [3, 0],
    ]);
    expect(driver.shift).toBe(0);
  });
});
