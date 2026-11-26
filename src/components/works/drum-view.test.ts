import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DrumView,
  attachDrag,
  focusFace,
  isDrumFocusing,
  isSettledFront,
} from "./drum-view";

function buildDrum(count: number) {
  const viewport = document.createElement("div");
  const assembly = document.createElement("div");
  viewport.append(assembly);
  for (let i = 0; i < count; i++) {
    const face = document.createElement("a");
    face.href = `#${i}`;
    face.dataset.faceIndex = String(i);
    assembly.append(face);
  }
  document.body.append(viewport);
  return { viewport, assembly };
}

const faceOf = (assembly: HTMLElement, i: number) =>
  assembly.querySelector<HTMLElement>(`[data-face-index="${i}"]`)!;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("DrumView", () => {
  it("writes the container and every face transform, and marks itself placed", () => {
    const { viewport, assembly } = buildDrum(6);
    const view = new DrumView(viewport, assembly, { count: 6, ring: false });
    view.measure();
    view.render({ fold: 1, rotation: 0 });
    expect(assembly.style.transform).toMatch(
      /^translateZ\(-[\d.]+px\) rotateX\(0deg\)$/
    );
    expect(faceOf(assembly, 1).style.transform).toMatch(/rotateX\(60deg\)$/);
    expect(faceOf(assembly, 5).style.transform).toMatch(/rotateX\(-60deg\)$/);
    expect(assembly.dataset.placed).toBe("");
    expect(viewport.style.perspective).toMatch(/px$/);
  });

  it("hides AND inerts faces turned past 90 deg; shows the rest", () => {
    const { viewport, assembly } = buildDrum(6);
    const view = new DrumView(viewport, assembly, { count: 6, ring: false });
    view.measure();
    view.render({ fold: 1, rotation: 0 });
    for (const i of [2, 3, 4]) {
      expect(faceOf(assembly, i).style.visibility).toBe("hidden");
      expect(faceOf(assembly, i).inert).toBe(true);
      expect(faceOf(assembly, i).style.opacity).toBe("0");
    }
    for (const i of [0, 1, 5]) {
      expect(faceOf(assembly, i).style.visibility).toBe("");
      expect(faceOf(assembly, i).inert).toBe(false);
    }
    // turning one card brings face 2 round and sends face 5 away
    view.render({ fold: 1, rotation: 1 });
    expect(faceOf(assembly, 2).inert).toBe(false);
    expect(faceOf(assembly, 5).inert).toBe(true);
  });

  it("marks only the settled front card", () => {
    const { viewport, assembly } = buildDrum(6);
    const view = new DrumView(viewport, assembly, { count: 6, ring: false });
    view.measure();
    view.render({ fold: 1, rotation: 2 });
    expect(isSettledFront(faceOf(assembly, 2))).toBe(true);
    expect(isSettledFront(faceOf(assembly, 1))).toBe(false);
    view.render({ fold: 1, rotation: 2.4 }); // mid-turn: nobody
    expect(isSettledFront(faceOf(assembly, 2))).toBe(false);
  });

  it("the ring (fold 0) shows every face", () => {
    const { viewport, assembly } = buildDrum(6);
    const view = new DrumView(viewport, assembly, { count: 6, ring: true });
    view.measure();
    view.render({ fold: 0, rotation: 0 });
    for (let i = 0; i < 6; i++) expect(faceOf(assembly, i).inert).toBe(false);
    expect(assembly.style.transform).toMatch(/rotateX\(14deg\)$/);
  });

  it("noWrap bounds a drum that could wrap", () => {
    const { viewport, assembly } = buildDrum(6);
    const view = new DrumView(viewport, assembly, {
      count: 6,
      ring: true,
      noWrap: true,
    });
    view.measure();
    expect(view.layout.wrap).toBe(false);
  });

  it("hands focus to the front card when the focused card turns away", () => {
    const { viewport, assembly } = buildDrum(6);
    const view = new DrumView(viewport, assembly, { count: 6, ring: false });
    view.measure();
    view.render({ fold: 1, rotation: 0 });
    faceOf(assembly, 1).focus();
    expect(document.activeElement).toBe(faceOf(assembly, 1));
    // turning back two cards sends face 1 to 180 deg
    view.render({ fold: 1, rotation: -2 });
    expect(faceOf(assembly, 1).inert).toBe(true);
    expect(document.activeElement).toBe(faceOf(assembly, 4));
  });
});

describe("focusFace", () => {
  it("focuses a facing card, flagging the focus as the drum's own", () => {
    const { assembly } = buildDrum(3);
    let flagged = false;
    faceOf(assembly, 2).addEventListener("focus", () => {
      flagged = isDrumFocusing();
    });
    focusFace(assembly, 2);
    expect(document.activeElement).toBe(faceOf(assembly, 2));
    expect(flagged).toBe(true);
    expect(isDrumFocusing()).toBe(false);
  });

  it("waits for an inert card to turn round, and a newer request wins", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame"] });
    try {
      const { assembly } = buildDrum(3);
      faceOf(assembly, 1).inert = true;
      focusFace(assembly, 1);
      expect(document.activeElement).not.toBe(faceOf(assembly, 1));
      faceOf(assembly, 1).inert = false;
      vi.advanceTimersToNextFrame();
      expect(document.activeElement).toBe(faceOf(assembly, 1));

      faceOf(assembly, 2).inert = true;
      focusFace(assembly, 2); // waits...
      focusFace(assembly, 0); // ...but is replaced
      faceOf(assembly, 2).inert = false;
      vi.advanceTimersToNextFrame();
      expect(document.activeElement).toBe(faceOf(assembly, 0));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("attachDrag", () => {
  const pointer = (
    type: string,
    clientY: number,
    timeStamp = 0,
    pointerType = "mouse"
  ) => {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientY,
      button: 0,
    }) as MouseEvent & { pointerId: number; pointerType: string };
    Object.defineProperty(event, "pointerId", { value: 1 });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
    return event;
  };

  it("reports travel past the slop and swallows the click after a drag", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const onStart = vi.fn();
    const onMove = vi.fn();
    const onEnd = vi.fn();
    const detach = attachDrag(element, { onStart, onMove, onEnd });

    element.dispatchEvent(pointer("pointerdown", 100, 0));
    element.dispatchEvent(pointer("pointermove", 103, 10)); // inside the slop
    expect(onStart).not.toHaveBeenCalled();
    element.dispatchEvent(pointer("pointermove", 160, 50));
    expect(onStart).toHaveBeenCalledOnce();
    expect(onMove).toHaveBeenLastCalledWith(60);
    expect(element.dataset.dragging).toBe("");
    element.dispatchEvent(pointer("pointerup", 160, 60));
    expect(onEnd).toHaveBeenCalledOnce();
    expect(onEnd.mock.calls[0][0]).toBe(60);
    expect(onEnd.mock.calls[0][1]).toBeGreaterThan(0); // moving down
    expect(element.dataset.dragging).toBeUndefined();

    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    element.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    detach();
  });

  it("nativeTouch leaves a finger (or pen) to the browser's scroll, and keeps the mouse", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const onStart = vi.fn();
    const onMove = vi.fn();
    const onEnd = vi.fn();
    const detach = attachDrag(
      element,
      { onStart, onMove, onEnd },
      { nativeTouch: true }
    );

    for (const kind of ["touch", "pen"]) {
      element.dispatchEvent(pointer("pointerdown", 100, 0, kind));
      const move = pointer("pointermove", 200, 40, kind);
      element.dispatchEvent(move);
      element.dispatchEvent(pointer("pointerup", 200, 50, kind));
      expect(move.defaultPrevented).toBe(false);
    }
    expect(onStart).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    expect(element.dataset.dragging).toBeUndefined();

    element.dispatchEvent(pointer("pointerdown", 100, 100, "mouse"));
    element.dispatchEvent(pointer("pointermove", 160, 140, "mouse"));
    element.dispatchEvent(pointer("pointerup", 160, 150, "mouse"));
    expect(onStart).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce();
    detach();
  });

  it("without nativeTouch a finger drags like a mouse (the /work drum)", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const onStart = vi.fn();
    const detach = attachDrag(element, {
      onStart,
      onMove: vi.fn(),
      onEnd: vi.fn(),
    });
    element.dispatchEvent(pointer("pointerdown", 100, 0, "touch"));
    element.dispatchEvent(pointer("pointermove", 160, 40, "touch"));
    expect(onStart).toHaveBeenCalledOnce();
    detach();
  });

  it("a press without travel is a plain click", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const onEnd = vi.fn();
    const detach = attachDrag(element, {
      onStart: vi.fn(),
      onMove: vi.fn(),
      onEnd,
    });
    element.dispatchEvent(pointer("pointerdown", 100));
    element.dispatchEvent(pointer("pointerup", 102));
    expect(onEnd).not.toHaveBeenCalled();
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    element.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    detach();
  });
});
