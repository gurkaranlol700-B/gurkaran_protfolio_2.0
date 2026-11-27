import { describe, expect, it } from "vitest";

import {
  FADE_POWER,
  FLICK_MIN,
  LARGE_WINDOW,
  MAX_CARRY,
  RING_TILT,
  clamp,
  composePose,
  containerTransform,
  createWheelStepper,
  dragRotation,
  drumContainerPose,
  drumFacePose,
  drumLayout,
  faceAngle,
  faceOpacity,
  faceTransform,
  foldedContainerPose,
  foldedFacePose,
  indexAt,
  isFacing,
  lerp,
  lerpPose,
  limitRotation,
  mod,
  normaliseAngle,
  phaseSeconds,
  planTransition,
  releaseVelocity,
  renderedIndices,
  ringContainerPose,
  ringDepthFor,
  ringFacePose,
  ringRadiusFor,
  rotationFor,
  slotFor,
  snapRotation,
  stepTarget,
  wheelPixels,
  type FoldGeometry,
} from "./drum-math";

const H = 300;
const GAP = 24;
const close = (value: number, expected: number, digits = 4) =>
  expect(value).toBeCloseTo(expected, digits);

describe("drumLayout", () => {
  it("six cards: N' = 6, 60 deg a card, R = ((h + gap) / 2) / tan(pi / 6)", () => {
    const layout = drumLayout(6, H, GAP);
    expect(layout.slots).toBe(6);
    expect(layout.theta).toBe(60);
    close(layout.radius, (H + GAP) / 2 / Math.tan(Math.PI / 6));
    expect(layout.wrap).toBe(true);
    expect(layout.window).toBeNull();
  });

  it("fewer than six: N' stays 6 (60 deg), and the drum clamps", () => {
    for (const n of [1, 2, 3, 5]) {
      const layout = drumLayout(n, H, GAP);
      expect(layout.slots).toBe(6);
      expect(layout.theta).toBe(60);
      close(layout.radius, (H + GAP) / 2 / Math.tan(Math.PI / 6));
      expect(layout.wrap).toBe(false);
    }
  });

  it("6..12 cards: N' = N, theta = 360 / N, and it wraps", () => {
    for (const n of [7, 9, 12]) {
      const layout = drumLayout(n, H, GAP);
      expect(layout.slots).toBe(n);
      close(layout.theta, 360 / n);
      close(layout.radius, (H + GAP) / 2 / Math.tan(Math.PI / n));
      expect(layout.wrap).toBe(true);
      expect(layout.window).toBeNull();
    }
  });

  it("more than 12: a fixed 30 deg step, +-3 neighbours, wrapping", () => {
    for (const n of [13, 17, 40]) {
      const layout = drumLayout(n, H, GAP);
      expect(layout.theta).toBe(30);
      expect(layout.slots).toBe(12);
      close(layout.radius, (H + GAP) / 2 / Math.tan(Math.PI / 12));
      expect(layout.window).toBe(LARGE_WINDOW);
      expect(layout.wrap).toBe(true);
    }
  });

  it("neighbouring faces sit exactly h + gap apart, edge to edge", () => {
    // the chord between two slot centres is 2 R sin(theta / 2) = h + gap
    for (const n of [3, 6, 8, 12, 17]) {
      const layout = drumLayout(n, H, GAP);
      const a = drumFacePose(layout, 0);
      const b = drumFacePose(layout, 1);
      const chord = Math.hypot(b.y - a.y, b.z - a.z);
      const apothem = layout.radius;
      // centre-to-centre at the faces' own (tangent) planes
      close(2 * apothem * Math.tan((layout.theta * Math.PI) / 360), H + GAP);
      expect(chord).toBeLessThan(H + GAP + 1e-6);
    }
  });

  it("rejects nonsense", () => {
    expect(() => drumLayout(-1, H, GAP)).toThrow(RangeError);
    expect(() => drumLayout(2.5, H, GAP)).toThrow(RangeError);
    expect(() => drumLayout(6, 0, GAP)).toThrow(RangeError);
    expect(() => drumLayout(6, H, -1)).toThrow(RangeError);
  });

  it("an empty drum is legal (nothing to render)", () => {
    const layout = drumLayout(0, H, GAP);
    expect(renderedIndices(layout, 0)).toEqual([]);
    expect(indexAt(layout, 3)).toBe(0);
  });
});

describe("the drum's poses", () => {
  it("slot k sits at { y: -R sin(k theta), z: R cos(k theta), rotationX: k theta }", () => {
    const layout = drumLayout(6, H, GAP);
    const R = layout.radius;
    expect(drumFacePose(layout, 0)).toEqual({
      x: 0,
      y: 0,
      z: close6(R),
      rotationX: 0,
    });
    const one = drumFacePose(layout, 1);
    close(one.y, -R * Math.sin(Math.PI / 3));
    close(one.z, R * Math.cos(Math.PI / 3));
    expect(one.rotationX).toBe(60);
  });

  it("the container is translateZ(-R) rotateX(-rotation * theta): -60 deg a step", () => {
    const layout = drumLayout(6, H, GAP);
    expect(drumContainerPose(layout, 0)).toEqual({
      z: close6(-layout.radius),
      rotationX: 0,
    });
    expect(drumContainerPose(layout, 1).rotationX).toBe(-60);
    expect(drumContainerPose(layout, 2).rotationX).toBe(-120);
  });

  it("the front card lands at z = 0, flat, centred, for any N and rotation", () => {
    for (const n of [2, 6, 7, 12, 17]) {
      const layout = drumLayout(n, H, GAP);
      for (const rotation of [0, 1, 3, n - 1, n + 2, -4]) {
        const r = limitRotation(layout, rotation);
        const index = indexAt(layout, r);
        const slot = slotFor(layout, index, r);
        const world = composePose(
          drumContainerPose(layout, r),
          drumFacePose(layout, slot)
        );
        expect(world.y).toBeCloseTo(0, 4);
        expect(world.z).toBeCloseTo(0, 4);
        expect(normaliseAngle(world.rotationX)).toBeCloseTo(0, 6);
      }
    }
  });

  it("every other card sits behind the front one (z < 0)", () => {
    const layout = drumLayout(6, H, GAP);
    for (let i = 1; i < 6; i++) {
      const world = composePose(
        drumContainerPose(layout, 0),
        drumFacePose(layout, slotFor(layout, i, 0))
      );
      expect(world.z).toBeLessThan(0);
    }
  });

  it("the next card waits above the front one and rolls down to it", () => {
    const layout = drumLayout(6, H, GAP);
    const next = composePose(
      drumContainerPose(layout, 0),
      drumFacePose(layout, 1)
    );
    expect(next.y).toBeLessThan(0); // y is down in CSS: above
    const previous = composePose(
      drumContainerPose(layout, 0),
      drumFacePose(layout, slotFor(layout, 5, 0))
    );
    expect(previous.y).toBeGreaterThan(0);
  });

  it("writes plain CSS transforms", () => {
    expect(faceTransform({ x: 1, y: -2.5, z: 3, rotationX: 60 })).toBe(
      "translate3d(1px, -2.5px, 3px) rotateX(60deg)"
    );
    expect(containerTransform({ z: -280.5, rotationX: -60 })).toBe(
      "translateZ(-280.5px) rotateX(-60deg)"
    );
    // float noise never reaches the string
    expect(faceTransform({ x: 1e-12, y: -0, z: 0, rotationX: 0 })).toBe(
      "translate3d(0px, 0px, 0px) rotateX(0deg)"
    );
  });
});

describe("clamp vs wrap", () => {
  it("wrapping drums fold any whole rotation back to a card", () => {
    const layout = drumLayout(6, H, GAP);
    expect(indexAt(layout, 6)).toBe(0);
    expect(indexAt(layout, -1)).toBe(5);
    expect(indexAt(layout, 13)).toBe(1);
    expect(stepTarget(layout, 5, 1)).toBe(6);
    expect(indexAt(layout, stepTarget(layout, 5, 1))).toBe(0);
    expect(stepTarget(layout, 0, -1)).toBe(-1);
    expect(indexAt(layout, -1)).toBe(5);
  });

  it("clamped drums stop at the first and last card", () => {
    const layout = drumLayout(4, H, GAP);
    expect(stepTarget(layout, 3, 1)).toBe(3);
    expect(stepTarget(layout, 0, -1)).toBe(0);
    expect(indexAt(layout, 9)).toBe(3);
    expect(indexAt(layout, -2)).toBe(0);
    expect(limitRotation(layout, 7.5)).toBe(3);
  });

  it("a wrapping card takes the slot nearest the front (the short way round)", () => {
    const layout = drumLayout(6, H, GAP);
    expect(slotFor(layout, 5, 0)).toBe(-1);
    expect(slotFor(layout, 1, 0)).toBe(1);
    expect(slotFor(layout, 0, 5)).toBe(6);
    expect(slotFor(layout, 2, 13)).toBe(14);
    // clamped drums never move a card's slot
    const short = drumLayout(3, H, GAP);
    expect(slotFor(short, 2, 0)).toBe(2);
  });

  it("rotationFor goes to a card the short way", () => {
    const big = drumLayout(17, H, GAP);
    expect(rotationFor(big, 0, 16)).toBe(17);
    expect(rotationFor(big, 16, 0)).toBe(-1);
    expect(rotationFor(big, 8, 0)).toBe(8);
    expect(rotationFor(drumLayout(4, H, GAP), 3, 0)).toBe(3);
  });
});

describe("rendering only +-3 neighbours above 12 cards", () => {
  it("renders every card up to 12", () => {
    expect(renderedIndices(drumLayout(12, H, GAP), 4)).toHaveLength(12);
    expect(renderedIndices(drumLayout(5, H, GAP), 0)).toEqual([0, 1, 2, 3, 4]);
  });

  it("renders the front card and three each side, wrapping", () => {
    const layout = drumLayout(17, H, GAP);
    expect(renderedIndices(layout, 0)).toEqual([0, 1, 2, 3, 14, 15, 16]);
    expect(renderedIndices(layout, 8)).toEqual([5, 6, 7, 8, 9, 10, 11]);
    expect(renderedIndices(layout, 16.4)).toEqual([0, 1, 2, 13, 14, 15, 16]);
    expect(renderedIndices(layout, -1)).toEqual([0, 1, 2, 13, 14, 15, 16]);
  });

  it("covers every face that is turned less than 90 deg, mid-drag too", () => {
    const layout = drumLayout(17, H, GAP);
    const geometry: FoldGeometry = { layout, ringRadius: 0, ringDepth: 0 };
    for (const r of [0, 0.4, 0.5, 0.6, 7.49, 16.5, -2.3]) {
      const rendered = new Set(renderedIndices(layout, r));
      for (let i = 0; i < 17; i++) {
        if (isFacing(faceAngle(geometry, i, r, 1))) {
          expect(rendered.has(i), `card ${i} at rotation ${r}`).toBe(true);
        }
      }
    }
  });
});

describe("facing, Safari hiding and the angle fade", () => {
  it("hides faces at or past +-90 deg", () => {
    expect(isFacing(0)).toBe(true);
    expect(isFacing(60)).toBe(true);
    expect(isFacing(-89)).toBe(true);
    expect(isFacing(90)).toBe(false);
    expect(isFacing(-120)).toBe(false);
    expect(isFacing(180)).toBe(false);
    expect(isFacing(360)).toBe(true);
    expect(isFacing(-300)).toBe(true);
  });

  it("on a six-card drum the front card and one each side face the viewer", () => {
    const layout = drumLayout(6, H, GAP);
    const geometry: FoldGeometry = { layout, ringRadius: 0, ringDepth: 0 };
    const facing = [0, 1, 2, 3, 4, 5].filter((i) =>
      isFacing(faceAngle(geometry, i, 2, 1))
    );
    expect(facing).toEqual([1, 2, 3]);
  });

  it("normalises angles to -180 < a <= 180", () => {
    expect(normaliseAngle(190)).toBe(-170);
    expect(normaliseAngle(-190)).toBe(170);
    expect(normaliseAngle(-180)).toBe(180);
    expect(normaliseAngle(720)).toBe(0);
  });

  it("fades with the angle, cos^0.6: 1 at the front, 0 by 90 deg", () => {
    expect(faceOpacity(0)).toBe(1);
    expect(faceOpacity(60)).toBeCloseTo(Math.pow(0.5, FADE_POWER), 6);
    expect(faceOpacity(-60)).toBe(faceOpacity(60));
    // continuous into the hide: nothing visible pops out at 90 deg
    expect(faceOpacity(89.9)).toBeLessThan(0.05);
    expect(faceOpacity(90)).toBe(0);
    expect(faceOpacity(120)).toBe(0);
    expect(faceOpacity(180)).toBe(0);
    // it only ever falls as a face turns away
    for (let a = 0; a < 90; a += 5) {
      expect(faceOpacity(a + 5)).toBeLessThanOrEqual(faceOpacity(a));
    }
  });
});

describe("the ring and the fold", () => {
  const layout = drumLayout(6, H, GAP);
  const geometry: FoldGeometry = { layout, ringRadius: 600, ringDepth: 900 };

  it("ring faces stand upright on a hexagon, face 0 at 12 o'clock", () => {
    expect(ringFacePose(0, 6, 600)).toEqual({
      x: 0,
      y: -600,
      z: 0,
      rotationX: 0,
    });
    const two = ringFacePose(1, 6, 600);
    close(two.x, 600 * Math.sin(Math.PI / 3));
    close(two.y, -600 * Math.cos(Math.PI / 3));
    expect(ringFacePose(3, 6, 600)).toEqual({
      x: 0,
      y: 600,
      z: 0,
      rotationX: 0,
    });
    // spin turns the ring: spinning 60 deg brings face 1 to 12 o'clock
    const spun = ringFacePose(1, 6, 600, 60);
    close(spun.x, 0);
    close(spun.y, -600);
  });

  it("the ring container is pushed back to fit and tilted 14 deg", () => {
    expect(ringContainerPose(900)).toEqual({ z: -900, rotationX: RING_TILT });
    expect(RING_TILT).toBe(14);
  });

  it("fold 0 is exactly the ring and fold 1 exactly the drum", () => {
    for (let i = 0; i < 6; i++) {
      expect(foldedFacePose(geometry, i, 0, 0)).toEqual(
        ringFacePose(i, 6, 600)
      );
      expect(foldedFacePose(geometry, i, 0, 1)).toEqual(
        drumFacePose(layout, slotFor(layout, i, 0))
      );
    }
    expect(foldedContainerPose(geometry, 0, 0)).toEqual(ringContainerPose(900));
    expect(foldedContainerPose(geometry, 0, 1)).toEqual(
      drumContainerPose(layout, 0)
    );
  });

  it("in between, every number is the straight lerp of the two poses", () => {
    for (const t of [0.25, 0.5, 0.8]) {
      const ring = ringFacePose(1, 6, 600);
      const drum = drumFacePose(layout, 1);
      const pose = foldedFacePose(geometry, 1, 0, t);
      close(pose.x, lerp(ring.x, drum.x, t));
      close(pose.y, lerp(ring.y, drum.y, t));
      close(pose.z, lerp(ring.z, drum.z, t));
      close(pose.rotationX, lerp(0, 60, t));
      const container = foldedContainerPose(geometry, 0, t);
      close(container.z, lerp(-900, -layout.radius, t));
      close(container.rotationX, lerp(RING_TILT, 0, t));
    }
    expect(
      lerpPose(ringFacePose(0, 6, 1), drumFacePose(layout, 0), 0.5).x
    ).toBe(0);
  });

  it("the last face swings the short way into the drum (to -60, not 300)", () => {
    const pose = foldedFacePose(geometry, 5, 0, 0.5);
    expect(pose.rotationX).toBe(-30);
  });

  it("clamps fold outside 0..1", () => {
    expect(foldedFacePose(geometry, 2, 0, -1)).toEqual(ringFacePose(2, 6, 600));
    expect(foldedFacePose(geometry, 2, 0, 3)).toEqual(drumFacePose(layout, 2));
  });

  it("every ring face faces the viewer (tilted 14 deg); the drum hides its back", () => {
    for (let i = 0; i < 6; i++) {
      expect(faceAngle(geometry, i, 0, 0)).toBe(14);
      expect(isFacing(faceAngle(geometry, i, 0, 0))).toBe(true);
    }
    expect(isFacing(faceAngle(geometry, 3, 0, 1))).toBe(false);
  });

  it("sizes the ring so its faces never overlap and it fits the stage", () => {
    const r = ringRadiusFor(480, 24);
    // neighbours on a hexagon are R sin 60 apart sideways
    expect(r * Math.sin(Math.PI / 3)).toBeCloseTo(504, 6);
    expect(ringDepthFor(1400, 600, 800)).toBe(0);
    const depth = ringDepthFor(1400, 1600, 800);
    // perspective scale p / (p + depth) brings 1600 down to 800
    expect((1600 * 1400) / (1400 + depth)).toBeCloseTo(800, 6);
    expect(ringDepthFor(1400, 1600, 0)).toBe(0);
  });
});

describe("drag, flick and snap", () => {
  const wrapping = drumLayout(17, H, GAP);
  const clamped = drumLayout(4, H, GAP);

  it("turns one card per stepPx of drag; down is next", () => {
    expect(dragRotation(wrapping, 3, 120, 120)).toBe(4);
    expect(dragRotation(wrapping, 3, -60, 120)).toBe(2.5);
    expect(dragRotation(wrapping, 0, -240, 120)).toBe(-2);
  });

  it("rubber-bands past the ends of a clamped drum", () => {
    expect(dragRotation(clamped, 0, -120, 120)).toBeCloseTo(-1 / 3, 6);
    expect(dragRotation(clamped, 3, 240, 120)).toBeCloseTo(3 + 2 / 3, 6);
    expect(dragRotation(clamped, 1, 120, 120)).toBe(2);
  });

  it("snaps to the nearest card when released slowly", () => {
    expect(snapRotation(wrapping, 3, 3.4, 0)).toBe(3);
    expect(snapRotation(wrapping, 3, 3.6, 0)).toBe(4);
  });

  it("carries a fast release on, and a flick always moves a card", () => {
    expect(snapRotation(wrapping, 3, 3.3, 10)).toBe(5);
    expect(snapRotation(wrapping, 3, 3.1, FLICK_MIN + 0.1)).toBe(4);
    expect(snapRotation(wrapping, 3, 2.9, -(FLICK_MIN + 0.1))).toBe(2);
    // a slow drift back is not a flick
    expect(snapRotation(wrapping, 3, 3.1, 0.5)).toBe(3);
  });

  it("caps how far a flick carries", () => {
    expect(snapRotation(wrapping, 3, 3, 500)).toBe(3 + MAX_CARRY);
    expect(snapRotation(wrapping, 3, 2.6, -500)).toBe(3 - MAX_CARRY);
  });

  it("never snaps past the ends of a clamped drum", () => {
    expect(snapRotation(clamped, 3, 3.5, 20)).toBe(3);
    expect(snapRotation(clamped, 0, -0.3, -20)).toBe(0);
  });

  it("measures release velocity over the last 100 ms", () => {
    expect(releaseVelocity([])).toBe(0);
    expect(releaseVelocity([{ t: 0, y: 0 }])).toBe(0);
    const samples = [
      { t: 0, y: 0 },
      { t: 500, y: 0 }, // a pause...
      { t: 550, y: 50 },
      { t: 600, y: 100 }, // ...then 100 px in 100 ms
    ];
    expect(releaseVelocity(samples)).toBe(1000);
    // samples too far apart: the last two still give a direction
    expect(
      releaseVelocity([
        { t: 0, y: 0 },
        { t: 400, y: -40 },
      ])
    ).toBe(-100);
    expect(
      releaseVelocity([
        { t: 5, y: 0 },
        { t: 5, y: 9 },
      ])
    ).toBe(0);
  });
});

describe("the wheel: +-60 px a step, re-armed after 150 ms of quiet", () => {
  it("fires once the deltas add up to 60 px", () => {
    const wheel = createWheelStepper();
    expect(wheel.push(30, 0)).toBe(0);
    expect(wheel.push(30, 16)).toBe(1);
  });

  it("a mouse notch (100 px) is one step; so is one going up", () => {
    const wheel = createWheelStepper();
    expect(wheel.push(100, 0)).toBe(1);
    expect(wheel.push(-100, 1000)).toBe(-1);
  });

  it("locks while events keep coming (trackpad inertia), however long", () => {
    const wheel = createWheelStepper();
    expect(wheel.push(80, 0)).toBe(1);
    let fired = 0;
    // a second of inertia, an event every 16 ms
    for (let t = 16; t < 1000; t += 16) fired += Math.abs(wheel.push(40, t));
    expect(fired).toBe(0);
  });

  it("re-arms after 150 ms without wheel events, not before", () => {
    const wheel = createWheelStepper();
    expect(wheel.push(100, 0)).toBe(1);
    expect(wheel.push(100, 149)).toBe(0);
    // 149 ms re-started the quiet clock: 150 ms after it, it fires again
    expect(wheel.push(100, 299)).toBe(1);
  });

  it("a quiet gap also forgets a half-made step", () => {
    const wheel = createWheelStepper();
    expect(wheel.push(50, 0)).toBe(0);
    expect(wheel.push(50, 400)).toBe(0);
    expect(wheel.push(10, 410)).toBe(1);
  });

  it("reset re-arms at once", () => {
    const wheel = createWheelStepper();
    wheel.push(100, 0);
    wheel.reset();
    expect(wheel.push(100, 10)).toBe(1);
  });

  it("converts line and page deltas to px", () => {
    expect(wheelPixels(3, 0, 900)).toBe(3);
    expect(wheelPixels(3, 1, 900)).toBe(48);
    expect(wheelPixels(1, 2, 900)).toBe(900);
  });
});

describe("transitions", () => {
  it("ring -> drum folds first, then turns", () => {
    expect(
      planTransition({ fold: 0, rotation: 0 }, { fold: 1, rotation: 3 })
    ).toEqual([
      { kind: "fold", to: 1 },
      { kind: "rotate", to: 3 },
    ]);
  });

  it("drum -> ring turns back to the first card, then unfolds", () => {
    expect(
      planTransition({ fold: 1, rotation: 4 }, { fold: 0, rotation: 0 })
    ).toEqual([
      { kind: "rotate", to: 0 },
      { kind: "fold", to: 0 },
    ]);
  });

  it("drum -> drum only turns; a half fold finishes or reverses in place", () => {
    expect(
      planTransition({ fold: 1, rotation: 1 }, { fold: 1, rotation: 2 })
    ).toEqual([{ kind: "rotate", to: 2 }]);
    expect(
      planTransition({ fold: 0.4, rotation: 0 }, { fold: 0, rotation: 0 })
    ).toEqual([{ kind: "fold", to: 0 }]);
    expect(
      planTransition({ fold: 1, rotation: 2 }, { fold: 1, rotation: 2 })
    ).toEqual([]);
  });

  it("times a phase at .55 s a step, longer turns a little longer (max 1.1 s)", () => {
    expect(phaseSeconds(1)).toBe(0.55);
    expect(phaseSeconds(-1)).toBe(0.55);
    expect(phaseSeconds(0)).toBe(0.55);
    expect(phaseSeconds(3)).toBeCloseTo(0.75, 6);
    expect(phaseSeconds(40)).toBe(1.1);
  });
});

describe("small helpers", () => {
  it("mod, clamp and lerp", () => {
    expect(mod(-1, 6)).toBe(5);
    expect(mod(13, 6)).toBe(1);
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });
});

/** Round like the module does (6 decimals) for exact pose comparisons. */
function close6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
